"""Exercise both editable circuit templates from the board and check their actual wiring."""
from collections import Counter
from io import BytesIO
import json
from math import cos, radians, sin

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from connections import check_line
from long_class import INDEX, URL, save


def check_template(objects, parallel, image=None):
    parts = {o['id']: o for o in objects if o['type'] != 'wire'}
    assert all(not o['groups'] for o in objects)
    assert Counter(o['type'] for o in parts.values()) == {
        'phyCell': 1, 'phyOpenSwitch': 1, 'phyBulb': 2,
        **({'phyClosedSwitch': 2, 'ellipse': 2} if parallel else {}),
    }

    def terminal(link):
        part = parts[link['id']]
        offset = {'w': -.5, 'e': .5, 'center': 0}[link['site']] * part['w']
        angle = radians(part['angle'])
        return (part['x'] + part['w']/2 + offset*cos(angle),
                part['y'] + part['h']/2 + offset*sin(angle))

    contacts = Counter()
    onward = {uid: [] for uid in parts}
    for wire in objects:
        if wire['type'] != 'wire':
            continue
        start, end = wire['startLink'], wire['endLink']
        onward[start['id']].append(end['id'])
        for link in (start, end):
            contacts[link['id'], link['site']] += 1
        a, b = terminal(start), terminal(end)
        check_line(wire, a, b, start, end)
        if image and abs(a[1]-b[1]) > 1:
            # Check the corner itself in the PNG, not just a diagonal's endpoints.
            route = wire['wire']
            assert route['axis'] == 'x' and route['bend'] in (0, 1)
            corner = (b[0], a[1]) if route['bend'] else (a[0], b[1])
            assert image.getpixel(tuple(map(round, corner)))[3] > 75
            midpoint = tuple(round((a[i]+b[i])/2) for i in range(2))
            assert image.getpixel(midpoint)[3] == 0

    for uid, part in parts.items():
        if part.get('junction'):
            assert contacts[uid, 'center'] == 3 and part['fill'] != 'none'
        else:
            assert contacts[uid, 'w'] == contacts[uid, 'e'] == 1

    # Closing every switch should give one path with both lamps, or two
    # branches with one lamp each. Duplicating a selection must remap links.
    source, = [uid for uid, part in parts.items() if part['type'] == 'phyCell']
    paths = []

    def walk(uid, seen):
        assert uid not in seen
        for nxt in onward[uid]:
            if nxt == source:
                paths.append([parts[x]['type'] for x in seen + [uid]])
            else:
                walk(nxt, seen + [uid])

    walk(source, [])
    assert [path.count('phyBulb') for path in paths] == ([1, 1] if parallel else [2])
    assert all(path.count('phyOpenSwitch') == 1 for path in paths)


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(10000)
    page.goto(URL)
    q, key = page.locator, page.keyboard.press
    expect(q('#dock')).to_be_visible()

    def tap(action):
        q(f'[data-act="{action}"]:visible').tap()

    def objects():
        return save(page)['boards'][-1]['objects']

    for kind in ['series', 'parallel']:
        parallel = kind == 'parallel'
        if parallel:
            key('Control+t')
        tap('more')
        tap('circuit')
        tap('circuit:' + kind)
        original = objects()
        key('Control+z')
        assert not objects()
        key('Control+y')
        assert objects() == original
        key('Control+e')
        q('#alpha').check()
        with page.expect_download() as event:
            q('dialog .primary').click()
        image = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        check_template(original, parallel, image)
        source, = [o for o in original if o['type']=='phyCell']
        main, = [o for o in original if o['type']=='phyOpenSwitch']
        def pick(o, dx):
            page.mouse.click(o['x']+o['w']*dx, o['y']+o['h']/2)
        key('v')
        pick(source,.44)
        tap('circuit:flow')
        expect(q('#flowStatus')).to_have_text('断路')
        pick(main,.1)
        tap('circuit:switch')
        expect(q('#flowStatus')).to_have_text('通路')
        assert all(not o['wire'].get('direction') for o in objects() if o.get('wire'))
        key('Control+z')
        expect(q('#flowStatus')).to_have_text('断路')
        tap('circuit:close')
        expect(q('#flowStatus')).to_be_hidden()
        assert objects() == original
        key('Control+a')
        key('Control+d')
        old_ids = {o['id'] for o in original}
        check_template([o for o in objects() if o['id'] not in old_ids], parallel)
        key('Control+z')
        assert objects() == original
        print('PASS', kind, 'terminals, current paths, rendered corners, history and duplicate links')

    doc = save(page)
    q('#file').set_input_files(dict(name='电路.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert save(page) == doc
    print('PASS both circuits reopen with all editable objects and links')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
