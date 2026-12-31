"""Circuit part gestures, links and visible polarity in the bundled editor."""
from io import BytesIO
import json
from uuid import uuid4
from PIL import Image
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(5500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_be_visible()
    original = save(page)
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch' + event,
            touchPoints=[dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    def load(items):
        doc = dict(original, boards=[dict(original['boards'][0], objects=items)])
        find('#file').set_input_files({'name': 'parts.qinghui', 'mimeType': 'application/json',
                                       'buffer': json.dumps(doc).encode()})
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()
        key('v')

    def objects():
        return save(page)['boards'][0]['objects']

    def png():
        key('Control+e')
        page.check('#alpha')
        with page.expect_download() as event:
            find('dialog .primary').click()
        image = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        return image.getchannel('A')

    def part(t, x, y, w, h, angle=0, **extra):
        return dict(id=str(uuid4()), type=t, x=x, y=y, w=w, h=h, angle=angle, opacity=100,
                    fill='none', stroke='#ffffff', sw=3, dash='solid', groups=[], **extra)

    def tap(action):
        find(f'#quickBar [data-act="circuit:{action}"]').tap()

    def drag(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=9)
        mouse.up()

    switch = part('phyOpenSwitch', 180, 200, 240, 100)
    meter = part('phyAmmeter', 650, 194, 200, 112)
    slider = part('phyRheostat', 260, 400, 240, 100, slider=60)
    left = part('line', 70, 249.995, 110, .01, endLink=dict(id=switch['id'], site='w'))
    right = part('wire', 420, 249.995, 230, .01, wire=dict(axis='x', bend=.5),
                 startLink=dict(id=switch['id'], site='e'),
                 endLink=dict(id=meter['id'], site='w'))
    top = part('wire', 379.995, 315, .01, 85, wire=dict(axis='y', bend=.5),
               endLink=dict(id=slider['id'], site='n'))
    initial = [switch, meter, slider, left, right, top]
    load(initial)
    assert objects() == initial
    mouse.click(200, 250)
    tap('switch')
    closed = [dict(switch, type='phyClosedSwitch'), *initial[1:]]
    assert objects() == closed
    key('Control+z')
    assert objects() == initial
    key('Control+y')
    assert objects() == closed
    mouse.click(200, 250)
    tap('switch')
    assert objects() == initial
    print('PASS switch toggle preserves both links and position through undo and redo')

    mouse.click(750, 194)
    tap('polarity')
    assert objects()[1] == dict(meter, polarity=1)
    first = png()
    assert first.getpixel((670, 208)) and not first.getpixel((830, 208))
    tap('polarity')
    assert objects()[1] == dict(meter, polarity=-1)
    second = png()
    assert not second.getpixel((670, 208)) and second.getpixel((830, 208))
    tap('polarity')
    assert not objects()[1].get('polarity')
    assert not png().crop((655, 196, 685, 233)).getbbox()
    tap('polarity')
    print('PASS reversible and optional polarity markings in transparent PNG')

    mouse.click(310, 496)
    before = objects()
    touch('Start', (404, 444))
    touch('Move', (430, 446))
    touch('Start', (430, 446), (612, 535))
    touch('End')
    assert objects() == before
    mouse.click(310, 496)
    touch('Start', (404, 444))
    touch('Move', (155, 470))
    touch('End')
    assert objects() == [*before[:2], dict(slider, slider=15), *before[3:]]
    key('Control+z')
    assert objects() == before
    mouse.click(310, 496)
    drag((404, 444), (600, 420))
    after = objects()
    assert after == [*before[:2], dict(slider, slider=85), *before[3:]]
    load(after)
    assert objects() == after
    print('PASS touch takeover, rheostat stops, undo, stationary tap link and file round trip')

    load([dict(slider, angle=90), dict(meter, type='phyVoltmeter', angle=90, polarity=-1)])
    mouse.click(334, 380)
    drag((386, 474), (395, 620))
    assert objects()[0] == dict(slider, angle=90, slider=85)
    # A minus stays horizontal above a quarter-turned voltmeter.
    mark = png().crop((767, 157, 800, 184)).getbbox()
    assert mark and mark[2] - mark[0] > mark[3] - mark[1]
    mouse.click(694, 250)
    key('Tab')
    find('#panel [data-act="circuit:polarity"]').tap()
    assert objects()[1].get('polarity') == 0
    key('Tab')
    print('PASS local-axis slider movement and upright polarity on rotated devices')

    tap('polarity')
    current = objects()
    key('Control+d')
    duplicate = objects()[-1]
    assert duplicate['id'] != meter['id'] and duplicate['polarity'] == 1
    key('Control+z')
    assert objects() == current
    key('e')
    drag((760, 170), (800, 170))
    assert objects() == current
    find('#dock [data-act="tool:eraser"]').tap()
    find('#menu [data-act="eraseMode:object"]').tap()
    mouse.click(784, 170)
    assert objects() == current[:1]
    key('Control+z')
    assert objects() == current
    print('PASS copy, pixel-eraser protection and object erase directly on a sign')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
