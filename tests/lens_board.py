"""Verify thin-lens controls, ray construction and image styles on the bundled whiteboard."""
from io import BytesIO
import json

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

    def png(selection=False):
        key('Control+e')
        if selection:
            q('#printScope').select_option('selection')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as event:
            q('dialog .primary').click()
        img = Image.open(BytesIO(event.value.path().read_bytes())).convert('RGBA')
        event.value.delete()
        return img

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

    def preset(name):
        tab('参数')
        panel.locator(f'[data-action="{name}"]').tap()
        close()

    def display(**fields):
        tab('显示')
        for field, value in fields.items():
            button = panel.locator(f'[data-model="{field}"]')
            on = str(value).lower()
            if button.get_attribute('aria-pressed') != on:
                button.tap()
            expect(button).to_have_attribute('aria-pressed', on)
        close()

    q('#dock [data-act=more]').tap()
    q('#shapeSearch').fill('透镜成像')
    q('#shapeLibrary [data-act="tool:phyLens"]').tap()
    mouse.click(680, 380)
    initial, = objects()
    p = initial['physics']
    assert initial['type'] == 'phyLens' and p['mode'] == 'convex'
    assert (p['distance'], p['focal'], p['height']) == (30, 10, 5)
    assert p['showFoci'] and p['showDouble']
    assert not any(p[k] for k in ('showImage', 'showParallel', 'showCenter', 'showFocus', 'showExtensions',
                                 'showValues', 'showNature', 'showLabels'))
    ox, oy = initial['x'] + initial['w']/2, initial['y'] + initial['h']/2
    scale = initial['w']/68

    # Coordinates are centimetres from the optical centre, positive upwards.
    def at(x, y=0):
        return ox+x*scale, oy-y*scale

    def ink(img, x, y, r=3):
        a, b = map(round, at(x, y))
        return img.crop((a-r, b-r, a+r+1, b+r+1)).getbbox() is not None

    def shaft(img, x, sign):
        # Sample a 10 cm arrow without its tip or the principal axis.
        a, b = map(round, at(x))
        return [img.getpixel((a, b-sign*i))[3] > 20 for i in range(12, 80)]

    def drag(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=8)
        expect(q('#angleBadge')).to_be_visible()
        mouse.up()

    blank = png()
    assert ink(blank, -30, 3) and not ink(blank, 15, -2)
    assert not ink(blank, -12, 5) and not ink(blank, -12, 2)
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=[
            dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)]))

    touch('Start', at(-30))
    touch('Move', at(-15))
    expect(q('#angleBadge')).to_be_visible()
    touch('Start', at(-15), (920, 520))
    touch('End')
    assert objects() == [initial]
    drag(at(-30), at(-15))
    moved, = objects()
    assert moved['physics'] == dict(p, distance=15)
    key('Control+z')
    assert objects() == [initial]
    key('Control+y')
    assert objects() == [moved]
    key('v')
    mouse.click(*at(-15, 2.5))
    drag(at(-15, 5), at(-15, 6))
    drag(at(10), at(12))
    adjusted, = objects()
    assert adjusted['physics'] == dict(p, distance=15, height=6, focal=12)
    drag(at(0), at(2))
    shifted, = objects()
    assert shifted['physics']['distance'] == 17
    assert shifted['x'] == adjusted['x'] + 2*scale
    assert ink(png(), -15, 3)
    key('Control+z')
    assert objects() == [adjusted]
    print('PASS hidden answers, two-finger takeover, distance, height, focal and lens drags, undo/redo')

    key('v')
    mouse.click(*at(-15, 3))
    tab('参数')
    exact('focal', 10.25)
    exact('height', 5)
    preset('half')
    assert objects()[0]['physics']['distance'] == 5.125
    tab('参数')
    panel.locator('[data-number=distance]').tap()
    entry = panel.locator('[data-exact=distance]')
    assert float(entry.input_value()) == 5.125
    entry.press('Enter')
    preset('two')
    assert objects()[0]['physics']['distance'] == 20.5
    display(showDouble=False, showFoci=False, showImage=True)
    equal = png()
    assert ink(equal, 20.5, -4.8) and not ink(equal, 20.5, -6)
    tab('参数')
    exact('focal', 10)
    preset('middle')
    real = png()
    assert all(shaft(real, 30, -1)) and ink(real, 30, -9.9)
    assert not ink(real, -10, 8)
    display(showFocus=True)
    focus_ray = png()
    # A ray through the front focus exits parallel to the axis at image height.
    assert ink(focus_ray, -7, -3) and ink(focus_ray, 21, -10)
    assert not ink(focus_ray, -7, 5) and not ink(focus_ray, -7, 5*7/15)
    display(showFocus=False)
    preset('half')
    virtual = png()
    dashed = shaft(virtual, -10, 1)
    assert any(dashed) and not all(dashed) and ink(virtual, -10, 9.9)
    assert not ink(virtual, 30, -8)
    print('PASS numeric focal length, 2F equal size, solid inverted image and dashed upright image')

    display(showParallel=True, showCenter=True)
    rays = png()
    assert not ink(rays, -7.5, 8.75, 9)
    display(showExtensions=True)
    extended = png()
    assert ink(extended, -7.5, 8.75, 9)
    preset('one')
    focal = png()
    assert not ink(focal, -10, 9.9) and not ink(focal, 30, -8)
    # With the object at F, both outgoing rays have slope -5/10.
    for x in (6, 16):
        assert ink(focal, x, 5-x/2) and ink(focal, x, -x/2)
    assert not ink(focal, 16, -5.5)
    tab('参数')
    exact('distance', 10.001)
    close()
    far = png()
    assert objects()[0]['physics']['distance'] == 10.001
    assert not ink(far, 30, -8)
    assert ink(far, 16, -3) and ink(far, 16, -8)
    # The computed image is 100010 cm away. Auto-crop must bound only visible ink.
    cropped = png(selection=True)
    assert 680 <= cropped.width < 1000 and 240 <= cropped.height < 600, cropped.size
    preset('one')
    print('PASS virtual extensions, parallel output at the focal point and no stale image')

    tab('参数')
    panel.locator('[data-mode=concave]').tap()
    close()
    concave = objects()[0]['physics']
    assert concave['mode'] == 'concave' and concave['distance'] == concave['focal'] == 10
    # A diverging lens puts this image halfway from the object to O.
    diverging = png()
    assert ink(diverging, -5, 2.5) and ink(diverging, 6, 8)
    assert not ink(diverging, 6, 2)
    display(showFocus=True, showFoci=True, showDouble=True, showValues=True, showNature=True, showLabels=True)
    doc = save(page)
    model, = doc['boards'][0]['objects']
    image = png()
    assert image.tobytes() != diverging.tobytes()
    q('#file').set_input_files(dict(name='透镜成像.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert objects() == [model] and png().tobytes() == image.tobytes()
    print('PASS diverging rays, reduced virtual image and matching transparent PNG after reopen')

    q('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        return data.some((v,i) => i%4 !== 3 && v > 115)
    }""")
    key('Escape')
    key('v')
    mouse.click(*at(6, 8))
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
    mouse.click(*at(6, 8))
    assert objects() == []
    key('Control+z')
    assert objects() == [model]
    print('PASS thumbnail, copy, movement, undo and object erasure by a refracted ray')

    # After a quarter turn, sliding the lens must move only the optical
    # centre along the vertical axis. The original object stays in place.
    turned = dict(initial, angle=90, physics=dict(p, distance=15))
    doc['boards'][0]['objects'] = [turned]
    q('#file').set_input_files(dict(name='旋转透镜.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    key('v')
    mouse.click(ox+2*scale, oy-15*scale)
    drag((ox, oy), (ox+23, oy+5*scale))
    slid, = objects()
    assert slid['physics']['distance'] == 20
    assert slid['x'] == turned['x'] and slid['y'] == turned['y']+5*scale
    assert ink(png(), 3, 15)
    key('Control+z')
    assert objects() == [turned]
    print('PASS sliding a rotated lens preserves the object position')

    key('Control+a')
    key('Delete')
    page.set_viewport_size({'width': 1024, 'height': 640})
    q('#dock [data-act=more]').tap()
    q('#shapeSearch').fill('透镜成像')
    q('#shapeLibrary [data-act="tool:phyLens"]').tap()
    mouse.click(505, 295)
    display(showImage=True, showCenter=True, showParallel=True)
    tab('参数')
    panel.locator('[data-action=middle]').tap()
    menu = q('#menu').bounding_box()
    assert menu['y']+menu['height'] <= q('#dock').bounding_box()['y']
    expect(panel.locator('[data-close]')).to_be_in_viewport()
    close()
    small, = objects()
    assert menu['x'] > 505+30*small['w']/68 or menu['x']+menu['width'] < 505-small['w']/2
    print('PASS small-screen controls leave the enlarged real image visible')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1360, 'height': 820}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
