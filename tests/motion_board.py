"""Exercise the three mechanics lessons on an isolated, bundled whiteboard."""
from io import BytesIO
import json
from math import sqrt

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(7000)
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
        mouse.click(x, 400)
        expect(q('#quickBar [data-act=modelPanel]')).to_be_visible()
        item = objects()[-1]
        assert item['type'] == kind and not item['physics'].get('showValues')
        return item

    def drag(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=8)
        expect(q('#angleBadge')).to_be_visible()
        mouse.up()

    def open_tab(name):
        q('#quickBar [data-act=modelPanel]').tap()
        panel.locator(f'[data-tab="{name}"]').tap()

    def show(*names):
        for name in names:
            toggle = panel.locator(f'[data-model="{name}"]')
            expect(toggle).to_have_attribute('aria-pressed', 'false')
            toggle.tap()
            expect(toggle).to_have_attribute('aria-pressed', 'true')

    def png():
        key('Control+e')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as event:
            q('dialog .primary').click()
        image = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        return image

    ramp = insert('斜面', 'phyRampBlock', 250)
    open_tab('运动')
    show('motion')
    panel.locator('[data-number=speed]').tap()
    entry = panel.locator('[data-exact=speed]')
    entry.fill('3.5')
    entry.press('Enter')
    show('showValues')
    panel.locator('[data-close]').tap()
    params = objects()[0]['physics']
    assert params['motion'] and params['showValues'] and params['speed'] == 3.5
    assert params['position'] == ramp['physics']['position']
    print('PASS ramp opt-in, exact speed, retained block position and readings')

    circle = insert('圆周运动', 'phyCircular', 750)
    d = circle['w'] / (2 * sqrt(2))
    drag((750+d, 400-d), (750-d, 400-d))
    turned = objects()[-1]
    assert turned['physics'] == dict(circle['physics'], position=135), turned
    key('Control+z')
    assert objects()[-1] == circle
    key('Control+y')
    assert objects()[-1] == turned
    key('v')
    mouse.click(750-d, 400-d)
    open_tab('显示')
    show('showVelocity', 'showAcceleration', 'showValues')
    panel.locator('[data-close]').tap()
    print('PASS circular position snap, single undo/redo, bob selection and vector overlays')

    flight = insert('平抛运动', 'phyProjectile', 1250)

    def at(fraction):
        return flight['x'] + flight['w'] * fraction, flight['y'] + flight['h'] * fraction**2

    # A second finger takes over a live drag without changing the flight.
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=[
            dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    touch('Start', at(.5))
    touch('Move', at(.25))
    expect(q('#angleBadge')).to_be_visible()
    touch('Start', at(.25), (920, 580))
    touch('End')
    assert objects()[-1] == flight
    drag(at(.5), at(.75))
    moved = objects()[-1]
    assert moved['physics'] == dict(flight['physics'], position=75), moved
    open_tab('显示')
    show('showPoints', 'showVelocity', 'showComponents', 'showValues')
    panel.locator('[data-close]').tap()
    before = objects()
    assert before[1]['physics']['showAcceleration'] and before[2]['physics']['showComponents']
    image = png()
    # Three separate regions of the transparent export, including a point
    # between the launch and the first equal-time marker.
    targets = [(250, ramp['y'] + ramp['h']), (750-d, 400-d), at(.125)]
    for x, y in targets:
        x, y = round(x), round(y)
        assert image.crop((x-4, y-4, x+5, y+5)).getbbox(), (x, y)
    doc = save(page)
    q('#file').set_input_files(dict(name='motion.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert objects() == before
    assert png().tobytes() == image.tobytes()
    print('PASS two-finger takeover, projectile drag, decomposition, round trip and matching PNG pixels')

    q('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const ctx = c.getContext('2d'), w = Math.floor(c.width / 3)
        return [0,1,2].every(i => ctx.getImageData(i*w, 0, w, c.height)
            .data.some((v,j) => j%4 === 0 && v > 130))
    }""")
    key('Escape')

    key('v')
    key('Control+a')
    key('Control+d')
    duplicates = objects()
    assert len(duplicates) == 6 and len({v['id'] for v in duplicates}) == 6
    assert [o['physics'] for o in duplicates[3:]] == [o['physics'] for o in before]
    key('Shift+ArrowDown')
    assert objects() == duplicates[:3] + [dict(o, y=o['y']+10) for o in duplicates[3:]]
    key('Control+z')
    key('Control+z')
    assert objects() == before
    key('e')
    q('#dock [data-act="tool:eraser"]').tap()
    q('#menu [data-act="eraseMode:object"]').tap()
    for i, point in enumerate(targets, 1):
        mouse.click(*point)
        assert objects() == before[i:]
    print('PASS thumbnail, independent model copies, moving, undo and erasing by shape or trajectory')

    page.set_viewport_size({'width': 1024, 'height': 640})
    model = insert('平抛运动', 'phyProjectile', 505)
    open_tab('显示')
    show('showPoints', 'showValues')
    panel.locator('[data-row=intervals] [data-step="1"]').tap()
    expect(panel.locator('[data-close]')).to_be_in_viewport()
    menu = q('#menu').bounding_box()
    assert menu['y'] + menu['height'] <= q('#dock').bounding_box()['y']
    # Resizing recenters the viewport. The drop point is in screen pixels,
    # while the saved object's x still belongs to the original 1500px board.
    assert menu['x'] >= 505 + model['w']/2 or menu['x'] + menu['width'] <= 505 - model['w']/2
    panel.locator('[data-close]').tap()
    assert objects()[0]['physics']['intervals'] == 5
    print('PASS small-screen panel keeps trajectory, tabs and close control visible')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1500, 'height': 840}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
