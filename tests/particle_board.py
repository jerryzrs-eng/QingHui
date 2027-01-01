"""Check the charged particle models through the bundled whiteboard and its PNG exports."""
from io import BytesIO
import json
from math import sqrt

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
    expect(q('#dock')).to_be_visible()

    def objects():
        return save(page)['boards'][0]['objects']

    def insert(name, kind, x):
        q('#dock [data-act=more]').tap()
        q('#shapeSearch').fill(name)
        q(f'#shapeLibrary [data-act="tool:{kind}"]').tap()
        mouse.click(x, 360)
        item = objects()[-1]
        assert item['type'] == kind
        p = item['physics']
        assert (p['speed'], p['ratio'], p['position']) == (1, 1, 0)
        assert not any(p[k] for k in ('negative', 'showTrack', 'showForce', 'showVelocity', 'showValues'))
        return item

    def drag(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=8)
        expect(q('#angleBadge')).to_be_visible()
        mouse.up()

    def adjust(tab, **fields):
        q('#quickBar [data-act=modelPanel]').tap()
        panel.locator(f'[data-tab="{tab}"]').tap()
        for name, value in fields.items():
            if name == 'preset':
                panel.locator(f'[data-action="{value}"]').tap()
            elif name == 'mode':
                panel.locator(f'[data-mode="{value}"]').tap()
            elif isinstance(value, bool):
                button = panel.locator(f'[data-model="{name}"]')
                if button.get_attribute('aria-pressed') != str(value).lower():
                    button.tap()
                expect(button).to_have_attribute('aria-pressed', str(value).lower())
            else:
                panel.locator(f'[data-number="{name}"]').tap()
                entry = panel.locator(f'[data-exact="{name}"]')
                entry.fill(str(value))
                entry.press('Enter')
        panel.locator('[data-close]').tap()

    def png():
        key('Control+e')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as event:
            q('dialog .primary').click()
        image = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        return image

    def on_track(image, point):
        # Isolate the gold orbit from field lines, crosses and dots behind it.
        x, y = map(round, point)
        return any(r > 220 and 170 < g < 230 and b < 145 and a > 130
                   for _, (r, g, b, a) in image.crop((x-3, y-3, x+4, y+4)).getcolors())

    plate = insert('平行板偏转', 'phyDeflection', 355)
    p = plate['physics']
    assert (p['length'], p['gap'], p['voltage'], p['reverse']) == (20, 10, 1000, False)

    def at(x, y):
        # Centimetres from the entry point. Positive y is down the screen.
        unit = plate['w']/32
        return plate['x']+(6+x)*unit, plate['y']+plate['h']/2+y*unit

    lower, upper = at(16, 1.28), at(16, -1.28)
    assert not on_track(png(), lower)
    adjust('显示', showTrack=True)
    down = png()
    assert on_track(down, lower) and not on_track(down, upper)
    shown, = objects()
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=[
            dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    touch('Start', at(0, 0))
    touch('Move', at(10, .5))
    expect(q('#angleBadge')).to_be_visible()
    touch('Start', at(10, .5), (640, 555))
    touch('End')
    assert objects() == [shown]
    drag(at(0, 0), at(10, .5))
    halfway, = objects()
    assert halfway['physics'] == dict(shown['physics'], position=50)
    key('Control+z')
    assert objects() == [shown]
    key('Control+y')
    assert objects() == [halfway]
    print('PASS hidden trajectory, touch cancellation and a single undo/redo of the particle drag')

    key('v')
    mouse.click(*lower)
    adjust('参数', negative=True)
    up = png()
    assert on_track(up, upper) and not on_track(up, lower)
    adjust('极板', reverse=True)
    assert on_track(png(), lower)
    # Keep |q|/(m v²) fixed and check the unchanged parabola, then raise U
    # until the particle strikes the lower plate before reaching its end.
    adjust('参数', speed=1.5, ratio=2.25, preset='start')
    assert on_track(png(), lower)
    adjust('极板', voltage=4000)
    impact = png()
    assert on_track(impact, at(14, 3.92)) and not on_track(impact, at(18, 6.48))
    adjust('参数', preset='end')
    assert objects()[0]['physics']['position'] == 100
    adjust('极板', voltage=1000)
    adjust('参数', preset='half')
    adjust('显示', showVelocity=True, showForce=True)
    plain = png()
    adjust('显示', showValues=True)
    assert png().getbbox()[3] > plain.getbbox()[3]
    electric = objects()[0]['physics']
    assert electric == dict(shown['physics'], negative=True, reverse=True, speed=1.5, ratio=2.25,
                            position=50, showForce=True, showVelocity=True, showValues=True)
    print('PASS electric reversals, speed and charge-to-mass ratio, collision cutoff and readings')

    magnetic = insert('磁场偏转', 'phyMagnetic', 1045)
    p = magnetic['physics']
    assert (p['mode'], p['field'], p['angle']) == ('in', .5, 0)
    assert not p['showRadius'] and not p['showExit']
    x, y = magnetic['x']+.36*magnetic['w'], magnetic['y']+.5*magnetic['h']
    # The default 20 cm orbit is a semicircle, initially bending upward.
    radius = magnetic['h']*.24
    top, bottom = (x+radius, y-radius), (x+radius, y+radius)
    assert not on_track(png(), top)
    adjust('显示', showTrack=True)
    inward = png()
    assert on_track(inward, top) and not on_track(inward, bottom)
    drag((x, y), top)
    assert objects()[-1]['physics'] == dict(p, showTrack=True, position=50)
    adjust('磁场', mode='out')
    adjust('参数', preset='start')
    outward = png()
    assert on_track(outward, bottom) and not on_track(outward, top)
    adjust('参数', negative=True)
    assert on_track(png(), top)
    adjust('磁场', field=0)
    straight = png()
    assert on_track(straight, (x+radius, y)) and not on_track(straight, top)
    adjust('磁场', field=1)
    smaller = png()
    assert on_track(smaller, (x+radius/2, y-radius/2)) and not on_track(smaller, top)
    adjust('磁场', field=.5)
    adjust('参数', preset='half')
    adjust('显示', showVelocity=True, showForce=True, showRadius=True, showExit=True, showValues=True)
    doc = save(page)
    before = doc['boards'][0]['objects']
    final = before[-1]['physics']
    assert final == dict(p, mode='out', negative=True, position=50, showTrack=True, showVelocity=True,
                         showForce=True, showRadius=True, showExit=True, showValues=True)
    print('PASS circular drag, magnetic and charge reversal, zero field and half-radius orbit')

    image = png()
    q('#file').set_input_files(dict(name='电磁场.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert objects() == before and png().tobytes() == image.tobytes()
    q('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const ctx = c.getContext('2d'), w = Math.floor(c.width / 2)
        return [0,1].every(i => ctx.getImageData(i*w, 0, w, c.height)
            .data.some((v,j) => j%4 !== 3 && v > 115))
    }""")
    key('Escape')
    key('v')
    mouse.click(x+radius/sqrt(2), y-radius*(1+1/sqrt(2)))
    key('Control+d')
    copied = objects()
    assert copied[:-1] == before and copied[-1]['physics'] == final
    assert copied[-1]['id'] != before[-1]['id']
    key('Shift+ArrowRight')
    assert objects() == before + [dict(copied[-1], x=copied[-1]['x']+10)]
    key('Delete')
    assert objects() == before
    key('e')
    q('#dock [data-act="tool:eraser"]').tap()
    q('#menu [data-act="eraseMode:object"]').tap()
    mouse.click(*lower)
    assert objects() == before[1:]
    key('Control+z')
    assert objects() == before
    print('PASS project and PNG round trip, thumbnail, orbit hit, duplicate, move, delete and erase')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1400, 'height': 820}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
