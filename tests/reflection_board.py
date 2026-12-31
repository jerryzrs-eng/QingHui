"""Stage the reflection lesson on the bundled whiteboard and inspect public exports."""
from io import BytesIO
import json
from math import cos, radians, sin
from uuid import uuid4

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(7500)
    page.goto(URL)
    q, key, mouse = page.locator, page.keyboard.press, page.mouse
    panel = q('.model-panel')
    expect(q('#dock')).to_be_visible()

    def objects():
        return save(page)['boards'][0]['objects']

    def reopen(doc):
        q('#file').set_input_files(dict(name='反射光路.qinghui', mimeType='application/json',
                                        buffer=json.dumps(doc).encode()))
        q('dialog .primary').click()
        expect(q('dialog')).to_be_hidden()

    def png():
        key('Control+e')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as event:
            q('dialog .primary').click()
        img = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        return img

    def ink(img, point, radius=5):
        x, y = map(round, point)
        return img.crop((x-radius, y-radius, x+radius+1, y+radius+1)).getbbox() is not None

    def exact(field, n):
        panel.locator(f'[data-number="{field}"]').tap()
        entry = panel.locator(f'[data-exact="{field}"]')
        entry.fill(str(n))
        entry.press('Enter')

    def reveal(*fields):
        panel.locator('[data-tab="显示"]').tap()
        for field in fields:
            toggle = panel.locator(f'[data-model="{field}"]')
            expect(toggle).to_have_attribute('aria-pressed', 'false')
            toggle.tap()
            expect(toggle).to_have_attribute('aria-pressed', 'true')
        panel.locator('[data-close]').tap()

    q('#dock [data-act=more]').tap()
    q('#shapeSearch').fill('反射光路')
    q('#shapeLibrary [data-act="tool:phyReflection"]').tap()
    mouse.click(680, 380)
    initial, = objects()
    p = initial['physics']
    assert initial['type'] == 'phyReflection'
    assert p['incidence'] == 40 and not p['fromRight'] and p['tilt'] == 0 and p['position'] == 50
    assert not any(p[k] for k in ['showReflected', 'showNormal', 'showAngles', 'showValues', 'showLabels'])
    ox = initial['x'] + initial['w']/2
    oy = initial['y'] + initial['h']*.9

    def ray(degrees, fraction=1):
        length = initial['h'] * .96 * fraction
        return ox + cos(radians(degrees))*length, oy - sin(radians(degrees))*length

    before = png()
    assert ink(before, ray(130, .7))
    assert not ink(before, ray(90, .6), 14) and not ink(before, ray(50, .7))

    # Adding another finger must cancel the live preview without creating history.
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=[
            dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    touch('Start', ray(130))
    touch('Move', ray(150))
    expect(q('#angleBadge')).to_be_visible()
    touch('Start', ray(150), (920, 500))
    touch('End')
    assert objects() == [initial]
    mouse.move(*ray(130))
    mouse.down()
    mouse.move(*ray(120), steps=10)
    expect(q('#angleBadge')).to_be_visible()
    mouse.up()
    turned, = objects()
    assert turned['physics'] == dict(p, incidence=30), turned
    key('Control+z')
    assert objects() == [initial]
    key('Control+y')
    assert objects() == [turned]
    print('PASS hidden answers, two-finger takeover, incident-ray drag, single undo and redo')

    key('v')
    mouse.click(*ray(120, .7))
    q('#quickBar [data-act=modelPanel]').tap()
    exact('incidence', 32.5)
    reveal('showNormal')
    normal = png()
    assert ink(normal, ray(90, .6), 14) and not ink(normal, ray(57.5, .7))
    q('#quickBar [data-act=modelPanel]').tap()
    reveal('showReflected', 'showAngles', 'showValues', 'showLabels', 'compare')
    image = png()
    assert ink(image, ray(122.5, .7)) and ink(image, ray(57.5, .7))

    # Turning the mirror 15° keeps the incident direction fixed, moves the
    # outgoing ray 30° and leaves its previous direction as a dashed trace.
    half = initial['w']/2
    mouse.move(ox+half, oy)
    mouse.down()
    mouse.move(ox+half*cos(radians(15)), oy-half*sin(radians(15)), steps=8)
    expect(q('#angleBadge')).to_be_visible()
    mouse.up()
    doc = save(page)
    model, = doc['boards'][0]['objects']
    params = model['physics']
    assert params['tilt'] == 15 and params['incidence'] == 17.5, params
    assert params['compare'] and params['referenceTilt'] == 0
    changed = png()
    assert ink(changed, ray(122.5, .7)) and ink(changed, ray(87.5, .7))
    assert ink(changed, ray(105, .6), 10) and ink(changed, ray(57.5, .7), 10)
    reopen(doc)
    assert objects() == [model]
    assert png().tobytes() == changed.tobytes()
    print('PASS normal-only reveal, exact incidence, doubled turn, preserved trace and transparent PNG equality')

    q('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        return data.some((v, i) => i%4 !== 3 && v > 115)
    }""")
    key('Escape')
    key('v')
    mouse.click(*ray(87.5, .7))
    q('#quickBar [data-act=modelPanel]').tap()
    panel.locator('[data-tab="显示"]').tap()
    panel.locator('[data-model=compare]').tap()
    panel.locator('[data-close]').tap()
    plain = png()
    assert not ink(plain, ray(57.5, .7), 10) and ink(plain, ray(87.5, .7))
    key('Control+z')
    assert objects() == [model]
    key('Control+a')
    key('Control+d')
    original, copy = objects()
    assert original == model and copy['id'] != original['id'] and copy['physics'] == params
    key('Shift+ArrowRight')
    assert objects() == [model, dict(copy, x=copy['x']+10)]
    key('Control+z')
    key('Control+z')
    assert objects() == [model]
    key('e')
    q('#dock [data-act="tool:eraser"]').tap()
    q('#menu [data-act="eraseMode:object"]').tap()
    mouse.click(*ray(87.5, .7))
    assert objects() == []
    key('Control+z')
    assert objects() == [model]
    print('PASS thumbnail, hit on reflected ray, independent copy, movement, erasure and undo')

    # Older fixed diagrams used the frame center as a connector anchor.
    legacy = dict(model)
    del legacy['physics']
    cx, cy = legacy['x'] + legacy['w']/2, legacy['y'] + legacy['h']/2
    link = dict(id=str(uuid4()), type='line', x=cx, y=cy, w=310, h=166, angle=0, opacity=100,
                sw=2, stroke='#ffffff', fill='none', dash='solid', groups=[],
                startLink=dict(id=legacy['id'], site='center'))
    doc['boards'][0]['objects'] = [legacy, link]
    reopen(doc)
    restored, attached = objects()
    assert attached['startLink'] == link['startLink']
    assert attached['x'] == cx and attached['y'] == cy
    old = png()
    x, y, w, h = (restored[k] for k in ['x', 'y', 'w', 'h'])
    for u, v in [(.06, 0), (.94, 0), (.5, .03), (.5, .94), (.12, .94)]:
        assert ink(old, (x+u*w, y+v*h)), (u, v)
    print('PASS legacy reflection rays, normal, mirror and original center attachment')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1360, 'height': 820}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
