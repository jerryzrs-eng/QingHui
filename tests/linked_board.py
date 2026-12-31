"""Drag the constrained mechanics models through their public whiteboard controls."""
from io import BytesIO
import json
from math import cos, isclose, radians, sin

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

    def insert(name, kind, x, y):
        q('#dock [data-act=more]').tap()
        q('#shapeSearch').fill(name)
        q(f'#shapeLibrary [data-act="tool:{kind}"]').tap()
        mouse.click(x, y)
        item = objects()[-1]
        assert item['type'] == kind
        return item

    def drag(start, end, model=True):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=8)
        if model:
            expect(q('#angleBadge')).to_be_visible()
        mouse.up()

    def tab(name):
        if not panel.is_visible():
            q('#quickBar [data-act=modelPanel]').tap()
        panel.locator(f'[data-tab="{name}"]').tap()

    def close():
        panel.locator('[data-close]').tap()

    def toggle(name, on=True):
        button = panel.locator(f'[data-model="{name}"]')
        if button.get_attribute('aria-pressed') != str(on).lower():
            button.tap()
        expect(button).to_have_attribute('aria-pressed', str(on).lower())

    def exact(name, value):
        panel.locator(f'[data-number="{name}"]').tap()
        entry = panel.locator(f'[data-exact="{name}"]')
        entry.fill(str(value))
        entry.press('Enter')

    def action(name):
        panel.locator(f'[data-action="{name}"]').tap()

    def png():
        key('Control+e')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as event:
            q('dialog .primary').click()
        image = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        return image

    def ink(image, point, radius=4):
        x, y = map(round, point)
        return image.crop((x-radius, y-radius, x+radius+1, y+radius+1)).getbbox() is not None

    block = insert('滑块', 'phyBlock', 540, 360)
    spring = insert('弹簧', 'phySpring', 210, 360)
    assert not spring['physics'].get('hookeMode')
    tab('参数')
    toggle('pinA')
    tab('弹力')
    toggle('hookeMode')
    exact('stiffness', 80)
    toggle('axisLocked')
    action('compress')
    close()
    compressed = objects()[1]['physics']
    assert compressed['pinA'] and compressed['axisLocked'] and compressed['stiffness'] == 80
    assert isclose(compressed['bx']-compressed['ax'], 80)

    def end(cm):
        return spring['x']+spring['w']*cm/100, 360

    # An off-axis pointer should change only the length of the pinned spring.
    drag(end(80), (end(100)[0], 430))
    natural = objects()[1]['physics']
    assert isclose(natural['by'], natural['ay']) and isclose(natural['bx'], 100)
    tab('弹力')
    action('stretch')
    close()
    bare = png()
    tab('弹力')
    toggle('axisLocked', False)
    for name in ('showForce', 'showEnergy', 'showForceValues'):
        toggle(name)
    close()
    assert isclose(objects()[1]['physics']['bx'], 120)
    # Probe the arrow applied to the left support, away from its vertical guide.
    x = spring['x']
    y = 360 + spring['h']/2 + 23
    stretched = png()
    assert not ink(bare, (x+20, y)) and ink(stretched, (x+20, y))
    assert not ink(stretched, (x-20, y))

    # Bind the extended spring to a real slider, then push it past equilibrium.
    drag(end(120), (block['x'], 360))
    attached = objects()
    assert attached[1]['endLink'] == dict(id=block['id'], site='w')
    tab('参数')
    expect(panel.locator('[data-model=length]')).to_be_disabled()
    tab('弹力')
    expect(panel.locator('[data-action=natural]')).to_be_disabled()
    close()
    key('Escape')
    key('v')
    drag((645, 360), (495, 360), model=False)
    moved, linked = objects()
    p = linked['physics']
    assert p['hookeMode'] and p['pinA'] and p['showForceValues'] and p['showForce'] and p['showEnergy']
    assert linked['endLink'] == attached[1]['endLink']
    assert isclose(end(p['bx'])[0], moved['x'], abs_tol=.01)
    assert p['bx'] < p['rest'] < attached[1]['physics']['bx']
    compressed_png = png()
    assert ink(compressed_png, (x-20, y)) and not ink(compressed_png, (x+20, y))
    key('Control+z')
    assert objects() == attached
    print('PASS Hooke mode, pinned axial drag, displayed forces, linkage through compression and undo')

    pendulum = insert('单摆', 'phyPendulum', 825, 370)
    assert not pendulum['physics'].get('releaseMode')
    tab('运动')
    toggle('releaseMode')
    exact('amplitude', 40)
    exact('mass', 1.25)
    exact('g', 9.8)
    toggle('showMotionValues')
    action('leftEnd')
    tab('显示')
    toggle('showTension')
    close()
    p = objects()[-1]['physics']
    assert p['releaseMode'] and p['amplitude'] == 40 and p['swing'] == -40
    assert p['mass'] == 1.25 and p['g'] == 9.8 and p['showMotionValues']
    at_rest = png()
    tab('显示')
    toggle('showVelocity')
    close()
    assert png().tobytes() == at_rest.tobytes(), 'A turning point must have no velocity arrow'

    pivot = pendulum['x'] + pendulum['w']*p['pivotX'], pendulum['y'] + pendulum['h']*p['pivotY']
    length = pendulum['h']*.00945*p['scale']*p['length']

    def bob(angle):
        return pivot[0]+sin(radians(angle))*length, pivot[1]+cos(radians(angle))*length

    drag(bob(-40), bob(70))
    assert objects()[-1]['physics']['swing'] == 40
    tab('运动')
    action('bottom')
    tab('参数')
    panel.locator('[data-lock=lockAngle]').tap()
    tab('运动')
    for name in ('leftEnd', 'bottom', 'rightEnd'):
        expect(panel.locator(f'[data-action={name}]')).to_be_disabled()
    tab('参数')
    panel.locator('[data-lock=lockAngle]').tap()
    close()
    p = objects()[-1]['physics']
    assert p['swing'] == 0 and p['showVelocity'] and p['showTension']
    fast = png()
    x, y = bob(0)
    assert ink(fast, (x-46, y)) and not ink(fast, (x+46, y))
    tab('显示')
    toggle('showVelocity', False)
    close()
    assert png().tobytes() != fast.tobytes()
    key('Control+z')
    assert objects()[-1]['physics'] == p
    print('PASS release controls, amplitude stop and zero versus nonzero velocity in PNG')

    group = insert('滑轮组', 'phyPulleyGroup', 1260, 370)
    p = group['physics']
    overlays = ['showPieces', 'showTravel', 'showRope', 'showForce', 'showArrows', 'showWork']
    assert p['mode'] == 'two' and p['lift'] == 0 and not any(p[k] for k in overlays)

    def at(x, y):
        unit = group['w']/68
        return group['x']+x*unit, group['y']+y*unit

    # Confirm that the first finger really moves a live preview before takeover.
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=[
            dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    touch('Start', at(46, 22))
    touch('Move', at(46, 40))
    expect(q('#angleBadge')).to_be_visible()
    touch('Start', at(46, 40), (1100, 630))
    touch('End')
    assert objects()[-1] == group
    drag(at(46, 22), at(46, 40))
    half = objects()[-1]
    assert half['physics'] == dict(p, lift=9)
    key('Control+z')
    assert objects()[-1] == group
    key('Control+y')
    assert objects()[-1] == half
    key('v')
    mouse.click(*at(46, 34))
    tab('参数')
    panel.locator('[data-mode=three]').tap()
    exact('load', 102)
    exact('lift', 6)
    close()
    assert objects()[-1]['physics'] == dict(p, mode='three', load=102, lift=6)
    drag(at(26, 49), at(26, 43))
    assert objects()[-1]['physics']['lift'] == 12
    raised = png()
    assert ink(raised, at(46, 58)) and not ink(raised, at(46, 65))
    drag(at(26, 63), at(26, 25))
    assert objects()[-1]['physics']['lift'] == 18
    tab('参数')
    action('half')
    tab('显示')
    for name in overlays:
        toggle(name)
    close()
    print('PASS touch cancellation, two and three supporting strands, load and free-end travel limits')

    doc = save(page)
    before = doc['boards'][0]['objects']
    final = before[-1]['physics']
    assert final['lift'] == 9 and all(final[k] for k in overlays)
    image = png()
    assert ink(image, at(46, 49)) and ink(image, end(5)) and ink(image, pivot)
    q('#file').set_input_files(dict(name='联动力学.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert objects() == before
    assert png().tobytes() == image.tobytes()
    q('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const ctx = c.getContext('2d'), w = Math.floor(c.width / 3)
        return [0,1,2].every(i => ctx.getImageData(i*w, 0, w, c.height)
            .data.some((v,j) => j%4 !== 3 && v > 115))
    }""")
    key('Escape')
    key('v')
    mouse.click(*at(46, 34))
    key('Control+d')
    copied = objects()
    assert copied[:-1] == before and copied[-1]['physics'] == final
    assert copied[-1]['id'] != before[-1]['id']
    key('Shift+ArrowRight')
    assert objects() == before + [dict(copied[-1], x=copied[-1]['x']+10)]
    key('Control+z')
    key('Control+z')
    assert objects() == before
    key('e')
    q('#dock [data-act="tool:eraser"]').tap()
    q('#menu [data-act="eraseMode:object"]').tap()
    mouse.click(*at(46, 34))
    assert objects() == before[:-1]
    key('Control+z')
    assert objects() == before
    print('PASS project and transparent PNG round trip, thumbnail, copying, moving, erasing and undo')

    # Move the pendulum with a separate force tool attached. A force translates
    # with the ball, without changing its direction or length.
    x, y = bob(0)
    q('#dock [data-act=more]').tap()
    q('#menu [data-act="tool:force"]').tap()
    drag((x, y), (x+120, y+80), model=False)
    bound = objects()
    force = bound[-1]
    assert bound[:-1] == before
    assert force['startLink'] == dict(id=pendulum['id'], site='center')
    key('v')
    mouse.click(pivot[0]-30, pivot[1])
    drag((x, y), bob(30))
    after = objects()
    swung, translated = after[2], after[-1]
    assert swung['physics']['swing'] == 30
    assert translated['startLink'] == force['startLink']
    assert translated['w'] == force['w'] and translated['h'] == force['h']
    assert isclose(translated['x'], bob(30)[0], abs_tol=.02)
    assert isclose(translated['y'], bob(30)[1], abs_tol=.02)
    key('Control+z')
    assert objects() == bound
    key('v')
    mouse.click(force['x']+force['w']/2, force['y']+force['h']/2)
    key('Delete')
    assert objects() == before
    print('PASS force attachment follows swing, single undo restores both, separate force deletion')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1520, 'height': 880}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
