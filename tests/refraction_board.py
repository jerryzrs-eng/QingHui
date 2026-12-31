"""Exercise the refraction model and inspect actual rays in whiteboard exports."""
from io import BytesIO
import json
from math import asin, cos, degrees, isclose, radians, sin

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(8000)
    page.goto(URL)
    q, key, mouse = page.locator, page.keyboard.press, page.mouse
    panel = q('.model-panel')
    critical = panel.locator('[data-action=critical]')
    expect(q('#dock')).to_be_visible()

    def objects():
        return save(page)['boards'][0]['objects']

    def reopen(doc):
        q('#file').set_input_files(dict(name='折射光路.qinghui', mimeType='application/json',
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

    def ink(img, point, radius=4):
        x, y = map(round, point)
        return img.crop((x-radius, y-radius, x+radius+1, y+radius+1)).getbbox() is not None

    def tab(name):
        if not panel.is_visible():
            q('#quickBar [data-act=modelPanel]').tap()
        panel.locator(f'[data-tab="{name}"]').tap()

    def close():
        panel.locator('[data-close]').tap()

    def exact(field, value):
        panel.locator(f'[data-number="{field}"]').tap()
        entry = panel.locator(f'[data-exact="{field}"]')
        entry.fill(str(value))
        entry.press('Enter')

    def toggle(*fields):
        tab('显示')
        for field in fields:
            panel.locator(f'[data-model="{field}"]').tap()
        close()

    q('#dock [data-act=more]').tap()
    q('#shapeSearch').fill('折射光路')
    q('#shapeLibrary [data-act="tool:phyRefraction"]').tap()
    mouse.click(680, 380)
    initial, = objects()
    p = initial['physics']
    assert initial['type'] == 'phyRefraction' and p['incidence'] == 40 and p['position'] == 50
    assert p['n1'] == 1 and p['n2'] == 1.5 and p['showIndices']
    assert not any(p[k] for k in ('showResult', 'showNormal', 'showReflected', 'showAngles',
                                 'showValues', 'showCritical', 'showLabels', 'fromRight'))
    ox = initial['x'] + initial['w']/2
    oy = initial['y'] + initial['h']/2

    def ray(angle, fraction=.75):
        length = initial['h'] * .45 * fraction
        return ox + cos(radians(angle))*length, oy - sin(radians(angle))*length

    before = png()
    assert ink(before, ray(130)) and not ink(before, ray(50))
    assert not ink(before, ray(-90 + degrees(asin(sin(radians(40))/1.5))))
    assert not ink(before, ray(90), 10)
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=[
            dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    touch('Start', ray(130, 1))
    touch('Move', ray(150, 1))
    expect(q('#angleBadge')).to_be_visible()
    touch('Start', ray(150, 1), (920, 500))
    touch('End')
    assert objects() == [initial]
    mouse.move(*ray(130, 1))
    mouse.down()
    mouse.move(*ray(120, 1), steps=8)
    expect(q('#angleBadge')).to_be_visible()
    mouse.up()
    changed, = objects()
    assert changed['physics'] == dict(p, incidence=30)
    key('Control+z')
    assert objects() == [initial]
    key('Control+y')
    assert objects() == [changed]
    print('PASS hidden answers, touch takeover, incident ray drag, single undo/redo')

    key('v')
    mouse.click(*ray(120))
    tab('参数')
    expect(critical).to_be_disabled()
    tab('介质')
    exact('n2', 1.333)
    close()
    assert objects()[0]['physics']['n2'] == 1.333
    toggle('showIndices', 'showResult')
    ordinary = png()
    assert ink(ordinary, ray(-90 + degrees(asin(.5/1.333))))
    assert not ink(ordinary, ray(60))
    tab('介质')
    panel.locator('[data-action="n2玻璃"]').tap()
    expect(panel.locator('[data-number=n2]')).to_have_text('1.5')
    panel.locator('[data-action=swap]').tap()
    close()
    dense = objects()[0]['physics']
    assert dense['n1'] == 1.5 and dense['n2'] == 1 and dense['incidence'] == 30
    below = png()
    transmitted = ray(-90 + degrees(asin(.75)))
    assert ink(below, transmitted) and not ink(below, ray(60))
    assert not ink(below, ray(-90 + degrees(asin(.5/1.333))))
    print('PASS numeric index, media swap and independent Snell-law pixel checks')

    tab('参数')
    expect(critical).to_be_enabled()
    panel.locator('[data-action=below]').tap()
    c = degrees(asin(1/1.5))
    assert float(panel.locator('[data-number=incidence]').inner_text().strip('°')) < c
    panel.locator('[data-action=above]').tap()
    assert float(panel.locator('[data-number=incidence]').inner_text().strip('°')) > c
    critical.tap()
    close()
    at = save(page)
    assert isclose(at['boards'][0]['objects'][0]['physics']['incidence'], c, abs_tol=1e-10)
    grazing = png()
    assert not ink(grazing, transmitted)
    # At the critical angle the outgoing ray coincides with the existing
    # interface. Check that the overlay actually changed its outgoing side.
    strip = tuple(map(round, (ox+45, oy-6, ox+135, oy+6)))
    assert grazing.crop(strip).tobytes() != below.crop(strip).tobytes()
    reopen(at)
    assert objects() == at['boards'][0]['objects']
    assert png().tobytes() == grazing.tobytes()
    key('v')
    mouse.click(*ray(90+c))
    tab('参数')
    # Opening and closing the numeric editor must not round the precise
    # critical angle to a display value on one side of the transition.
    panel.locator('[data-number=incidence]').tap()
    entry = panel.locator('[data-exact=incidence]')
    assert isclose(float(entry.input_value()), c, abs_tol=1e-10)
    entry.press('Enter')
    exact('incidence', 52.5)
    close()
    total = png()
    assert ink(total, ray(37.5)) and not ink(total, transmitted)
    assert total.crop(strip).tobytes() == below.crop(strip).tobytes()
    assert not ink(total, ray(-37.5))
    key('Control+z')
    assert objects() == at['boards'][0]['objects']
    key('Control+y')
    assert png().tobytes() == total.tobytes()
    print('PASS exact critical angle, grazing ray, total reflection and undo across the boundary')

    key('v')
    mouse.click(*ray(37.5))
    toggle('showNormal', 'showAngles', 'showCritical', 'showValues', 'showLabels')
    doc = save(page)
    model, = doc['boards'][0]['objects']
    image = png()
    assert image.tobytes() != total.tobytes()
    reopen(doc)
    assert objects() == [model] and png().tobytes() == image.tobytes()
    q('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        return data.some((v,i) => i%4 !== 3 && v > 115)
    }""")
    key('Escape')
    key('v')
    mouse.click(*ray(37.5))
    key('Control+d')
    original, copy = objects()
    assert original == model and copy['id'] != original['id'] and copy['physics'] == model['physics']
    key('Shift+ArrowRight')
    assert objects() == [model, dict(copy, x=copy['x']+10)]
    key('Control+z')
    key('Control+z')
    key('e')
    q('#dock [data-act="tool:eraser"]').tap()
    q('#menu [data-act="eraseMode:object"]').tap()
    mouse.click(*ray(37.5))
    assert objects() == []
    key('Control+z')
    assert objects() == [model]
    print('PASS overlays, matching reopened PNG, thumbnail, copy, movement and erasure by reflected ray')

    legacy = dict(model)
    del legacy['physics']
    doc['boards'][0]['objects'] = [legacy]
    reopen(doc)
    assert objects() == [legacy]
    old = png()
    x, y, w, h = (legacy[k] for k in ['x', 'y', 'w', 'h'])
    for u, v in [(.05, 0), (.76, 1), (.5, .03), (.5, .5), (.12, .5)]:
        assert ink(old, (x+u*w, y+v*h)), (u, v)
    print('PASS legacy fixed refraction diagram retains its original rays and normal')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1360, 'height': 820}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
