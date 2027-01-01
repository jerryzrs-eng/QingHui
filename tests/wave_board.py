"""Exercise the linked wave snapshot and particle history on a real whiteboard."""
from io import BytesIO
import json

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(9000)
    page.goto(URL)
    q, key, mouse = page.locator, page.keyboard.press, page.mouse
    panel = q('.model-panel')
    expect(q('#dock')).to_be_visible()

    def objects():
        return save(page)['boards'][0]['objects']

    def adjust(tab, **fields):
        q('#quickBar [data-act=modelPanel]').tap()
        panel.locator(f'[data-tab="{tab}"]').tap()
        for name, value in fields.items():
            if name == 'action':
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

    def drag(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=8)
        expect(q('#angleBadge')).to_be_visible()
        mouse.up()

    def png():
        key('Control+e')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as event:
            q('dialog .primary').click()
        image = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        assert image.getpixel((0, 0))[3] == 0
        return image

    def ink(image, point, color):
        x, y = map(round, point)
        patch = image.crop((x-4, y-4, x+5, y+5))
        return any(rgba[3] > 128 and all(abs(a-b) <= 12 for a, b in zip(rgba, color))
                   for _, rgba in patch.getcolors())

    q('#dock [data-act=more]').tap()
    q('#shapeSearch').fill('波形与振动')
    q('#shapeLibrary [data-act="tool:phyTravelingWave"]').tap()
    mouse.click(700, 375)
    wave, = objects()
    assert wave['type'] == 'phyTravelingWave'
    p = wave['physics']
    assert (p['x'], p['time'], p['amplitude'], p['wavelength'], p['period'], p['phase']) == (2, .5, 4, 4, 2, 0)
    assert p['mode'] == 'right' and p['showSpace'] and p['showTime']
    overlays = ('showGuides', 'showDirection', 'showVelocity', 'showInitial', 'showValues')
    assert not any(p[k] for k in overlays)

    # Each graph has its own horizontal coordinate. Both use centimetres vertically.
    def space(x, y):
        return wave['x']+wave['w']*(.1+.8*x/8), wave['y']+wave['h']*(.25-.03*y)

    def history(t, y):
        return wave['x']+wave['w']*(.1+.8*t/4), wave['y']+wave['h']*(.75-.03*y)

    blue, green, gold = (98, 212, 255), (101, 226, 178), (255, 204, 99)
    initial = png()
    assert ink(initial, space(2, 4), gold) and ink(initial, history(.5, 4), gold)
    assert ink(initial, space(6, 4), blue) and ink(initial, history(1.5, -4), green)
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=[
            dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    touch('Start', space(2, 4))
    touch('Move', space(4, -4))
    expect(q('#angleBadge')).to_be_visible()
    touch('Start', space(4, -4), (1080, 565))
    touch('End')
    assert objects() == [wave]
    drag(space(2, 4), space(4, -4))
    shifted, = objects()
    assert shifted['physics'] == dict(p, x=4), shifted
    chosen = png()
    assert ink(chosen, space(4, -4), gold) and ink(chosen, history(.5, -4), gold)
    assert ink(chosen, space(6, 4), blue) and ink(chosen, history(1.5, 4), green)
    drag(history(.5, -4), history(1, 0))
    later, = objects()
    assert later['physics'] == dict(p, x=4, time=1), later
    advanced = png()
    assert ink(advanced, space(4, 0), gold) and ink(advanced, history(1, 0), gold)
    assert ink(advanced, space(3, 4), blue) and ink(advanced, history(1.5, 4), green)
    key('Control+z')
    assert objects() == [shifted]
    key('Control+z')
    assert objects() == [wave]
    key('Control+y')
    key('Control+y')
    assert objects() == [later]
    print('PASS touch takeover, independent space/time drags, matched displacements and single-step undo')

    key('v')
    mouse.click(*space(3, 4))
    adjust('参数', action='prev')
    assert objects() == [shifted]
    adjust('波源', mode='left')
    left = png()
    assert ink(left, space(4, 4), gold) and ink(left, history(.5, 4), gold)
    assert ink(left, space(6, -4), blue) and ink(left, history(1.5, -4), green)
    adjust('显示', showTime=False)
    hidden = png()
    assert ink(hidden, space(6, -4), blue) and not ink(hidden, history(1.5, -4), green)
    adjust('显示', showTime=True, showSpace=False)
    hidden = png()
    assert not ink(hidden, space(6, -4), blue) and ink(hidden, history(1.5, -4), green)
    adjust('显示', showSpace=True)
    adjust('参数', action='reset')
    assert objects()[0]['physics']['time'] == 0
    adjust('波源', amplitude=3, wavelength=3.2, period=1.6, phase=90)
    adjust('参数', x=3.2, action='next')
    params = objects()[0]['physics']
    assert params == dict(p, x=3.2, time=.4, mode='left', amplitude=3, wavelength=3.2, period=1.6, phase=90)
    changed = png()
    assert ink(changed, space(3.2, 0), gold) and ink(changed, history(.4, 0), gold)
    assert ink(changed, space(5.6, 3), blue) and ink(changed, history(1.6, 3), green)
    print('PASS direction reversal, hidden curves, quarter-period steps and exact source values')

    adjust('显示', **dict.fromkeys(overlays, True))
    doc = save(page)
    before = doc['boards'][0]['objects']
    final = before[0]['physics']
    assert final == dict(params, **dict.fromkeys(overlays, True))
    image = png()
    assert image.tobytes() != changed.tobytes()
    q('#file').set_input_files(dict(name='波动.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert objects() == before and png().tobytes() == image.tobytes()
    q('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const ctx = c.getContext('2d'), h = Math.floor(c.height / 2)
        return [0,1].every(i => ctx.getImageData(0, i*h, c.width, h)
            .data.some((v,j) => j%4 !== 3 && v > 115))
    }""")
    key('Escape')
    key('v')
    mouse.click(*space(5.6, 3))
    key('Control+d')
    copied = objects()
    assert copied[:-1] == before and copied[-1]['physics'] == final
    assert copied[-1]['id'] != before[0]['id']
    key('Shift+ArrowRight')
    assert objects() == before + [dict(copied[-1], x=copied[-1]['x']+10)]
    key('Delete')
    assert objects() == before
    key('e')
    q('#dock [data-act="tool:eraser"]').tap()
    q('#menu [data-act="eraseMode:object"]').tap()
    mouse.click(*history(1.6, 3))
    assert objects() == []
    key('Control+z')
    assert objects() == before
    print('PASS project and PNG round trip, thumbnail, selecting either graph, copy, move and erase')

    # A running demonstration previews a single edit. Pausing and leaving the
    # panel both retain the displayed instant, never a persistent running timer.
    key('v')
    mouse.click(*space(5.6, 3))
    q('#quickBar [data-act=modelPanel]').tap()
    play = panel.locator('[data-play]')
    play.tap()
    expect(play).to_have_attribute('aria-label', '暂停')
    page.wait_for_function("""() => parseFloat(document.querySelector('[data-number=time]').textContent) > .5""")
    play.tap()
    expect(play).to_have_attribute('aria-label', '播放')
    panel.locator('[data-close]').tap()
    paused, = objects()
    instant = paused['physics']['time']
    assert .5 < instant < 4 and paused['physics'] == dict(final, time=instant)
    key('Control+z')
    assert objects() == before
    key('Control+y')
    assert objects() == [paused]
    mouse.click(*history(1.6, 3))
    adjust('参数', time=3.9)
    q('#quickBar [data-act=modelPanel]').tap()
    play.tap()
    expect(play).to_have_attribute('aria-label', '重播')
    expect(panel.locator('[data-number=time]')).to_have_text('4 s')
    play.tap()
    page.wait_for_function("""() => parseFloat(document.querySelector('[data-number=time]').textContent) < 2""")
    key('Escape')
    expect(panel).to_be_hidden()
    replay, = objects()
    assert 0 <= replay['physics']['time'] < 4
    key('Control+z')
    assert objects()[0]['physics'] == dict(final, time=4)
    key('Control+z')
    assert objects()[0]['physics'] == dict(final, time=3.9)
    print('PASS play, pause, single undo, end, replay and dismissal')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1400, 'height': 820}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
