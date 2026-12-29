"""Non-destructive crop, touch editing and rendering in both layouts."""
import io
import json
from math import isclose

import pymupdf
from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(10000)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_be_visible()
    editor = find('dialog.image-modal')
    edit = find('#quickBar [data-act=imageEdit]')
    source = editor.locator('.image-source')
    image = Image.new('RGB', (480, 240), 'white')
    image.paste('#ff0000', (120, 40, 240, 120))
    image.paste('#00ffff', (240, 40, 360, 120))
    image.paste('#000000', (120, 120, 240, 200))
    image.paste('#0000ff', (240, 120, 360, 200))
    data = io.BytesIO()
    image.save(data, 'PNG')
    find('#picture').set_input_files(dict(name='problem.png', mimeType='image/png', buffer=data.getvalue()))
    expect(edit).to_be_visible()
    before = save(page)

    def obj(doc):
        photo, = doc['boards'][0]['objects']
        assert doc['assets'] == before['assets']
        return photo

    def tap(action):
        editor.locator('[data-photo=' + action + ']').tap()
        if action in ('cancel', 'apply'):
            expect(editor).to_be_hidden()

    def drag(a, b):
        mouse.move(*a)
        mouse.down()
        mouse.move(*b, steps=8)
        mouse.up()

    def point(x, y):
        rect = source.bounding_box()
        return rect['x'] + rect['width'] * x, rect['y'] + rect['height'] * y

    def preview_pixel(x, y, rgba):
        page.wait_for_function("""([x,y,rgba]) => {
            const c=document.querySelector('.image-source canvas')
            const pixel=c.getContext('2d').getImageData(c.width*x,c.height*y,1,1).data
            return pixel.every((v,i) => v===rgba[i])
        }""", arg=[x, y, rgba])

    edit.tap()
    expect(editor).to_be_visible()
    assert editor.evaluate("""el => [...el.querySelectorAll('button')].every(b =>
        b.offsetWidth>=44 && b.offsetHeight>=44 && b.getBoundingClientRect().bottom<=innerHeight)
        && el.querySelector('.image-tools').scrollHeight<=el.querySelector('.image-tools').clientHeight""")
    preview_pixel(.35, .3, [255, 0, 0, 255])
    tap('invert')
    preview_pixel(.35, .3, [0, 255, 255, 255])
    tap('invert')
    tap('white')
    preview_pixel(.05, .1, [0, 0, 0, 0])
    tap('dark')
    expect(editor.locator('[data-photo=white]')).to_have_attribute('aria-pressed', 'false')
    preview_pixel(.35, .7, [255, 255, 255, 255])
    tap('gray')
    tap('left')
    tap('flipY')
    key('Escape')
    expect(editor).to_be_hidden()
    assert save(page) == before
    print('PASS whiteboard touch targets, invert, paper removal, dark ink preview and Esc')

    edit.tap()
    drag(point(.25, 1/6), point(.75, 5/6))
    area = editor.locator('.image-frame').bounding_box()
    assert isclose(area['width']/source.bounding_box()['width'], .5, abs_tol=.005)
    page.set_viewport_size({'width': 960, 'height': 560})
    page.wait_for_function("() => document.querySelector('.image-source').clientWidth < 700")
    area = editor.locator('.image-frame').bounding_box()
    assert isclose(area['width']/source.bounding_box()['width'], .5, abs_tol=.005)
    tap('apply')
    cropped = save(page)
    o, original = obj(cropped), obj(before)
    for k, v in zip(('x', 'y', 'w', 'h'), (.25, 1/6, .5, 2/3)):
        assert isclose(o['crop'][k], v, abs_tol=.005), o
    assert isclose(o['x'], original['x'] + 120, abs_tol=1) and isclose(o['y'], original['y'] + 40, abs_tol=1)
    key('Control+z')
    assert obj(save(page)) == original
    key('Control+y')
    assert obj(save(page)) == o
    print('PASS source-pixel crop, window rescale, original position, undo and redo')

    page.set_viewport_size({'width': 1280, 'height': 720})
    key('Control+a')
    edit.tap()
    drag(point(.5, .5), point(.4, .5))
    drag(point(.65, .5), point(.8, .5))
    tap('right')
    tap('flipX')
    tap('gray')
    tap('white')
    editor.locator('input[name=brightness]').press('ArrowRight')
    editor.locator('input[name=contrast]').press('ArrowLeft')
    tap('apply')
    edited = save(page)
    photo = obj(edited)
    assert photo['angle'] == 90 and photo['flipX']
    assert photo['effects'] == dict(gray=True, white=True, brightness=1, contrast=-1)
    assert isclose(photo['crop']['x'], .15, abs_tol=.005), photo
    assert isclose(photo['crop']['w'], .65, abs_tol=.005), photo
    find('#file').set_input_files(dict(name='test.qinghui', mimeType='application/json',
                                      buffer=json.dumps(edited).encode()))
    find('dialog .primary').click()
    expect(find('dialog')).to_be_hidden()
    assert obj(save(page)) == photo
    print('PASS crop move, edge resizing, flip, rotation, effects and project round trip')

    # The rotated cyan patch is now light grey above the red one. The
    # former white margin and discarded pixels must both stay transparent.
    for fmt in ('png', 'pdf'):
        key('Control+e')
        page.select_option('#format', fmt)
        if fmt == 'png':
            page.check('#alpha')
        with page.expect_download() as event:
            find('dialog .primary').click()
        raw = event.value.path().read_bytes()
        event.value.delete()
        if fmt == 'pdf':
            with pymupdf.open(stream=raw, filetype='pdf') as pdf:
                pixels = pdf[0].get_pixmap(dpi=96)
                image = Image.frombytes('RGB', (pixels.width, pixels.height), pixels.samples)
        else:
            image = Image.open(io.BytesIO(raw)).convert('RGBA')
            assert image.getpixel((650, 500))[3] == image.getpixel((736, 300))[3] == 0
        assert image.size == (1280, 720)
        light, dark = [image.getpixel((668, y))[:3] for y in (292, 408)]
        assert min(light) > 170 and 25 < min(dark) < 90, (fmt, light, dark)
        assert max(light)-min(light) < 4 and max(dark)-min(dark) < 4
    find('#dock [data-act=pages]').tap()
    page.wait_for_function("""() => {
        const c = document.querySelector('#menu canvas.wb-thumbnail')
        if (!c?.width) return false
        const at = y => c.getContext('2d').getImageData(c.width * 668/1280, c.height*y/720, 1, 1).data
        return at(292)[0] > 170 && at(408)[0] < 90 && at(500)[0] === 15
    }""")
    key('Escape')
    print('PASS rotated crop and paper transparency in PNG, PDF and thumbnail')

    key('F11')
    expect(find('header')).to_be_visible()
    key('Control+a')
    find('#panel [data-act=imageEdit]').click()
    tap('full')
    tap('cancel')
    assert obj(save(page)) == photo
    edit.click()
    # A quarter turn followed by a flip maps the right edge onto the top.
    expect(editor.locator('.image-source')).to_be_visible()
    handle = editor.locator('[data-handle=e]').bounding_box()
    x = handle['x'] + handle['width']/2
    y = handle['y'] + handle['height']/2
    session = page.context.new_cdp_session(page)
    for kind, dy in [('touchStart', 0), ('touchMove', 50), ('touchEnd', 50)]:
        session.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[] if kind == 'touchEnd'
                                                     else [dict(x=x, y=y+dy)]))
    session.detach()
    tap('apply')
    resized = obj(save(page))
    assert resized['crop']['w'] < photo['crop']['w'] and resized['crop']['x'] == photo['crop']['x']
    assert resized['crop']['h'] == photo['crop']['h']
    edit.click()
    tap('reset')
    tap('apply')
    restored = obj(save(page))
    for k in ('crop', 'effects', 'flipX', 'flipY'):
        assert k not in restored
    assert restored['angle'] == 0
    assert all(isclose(restored[k], original[k]) for k in ('w', 'h')), (original, restored)
    key('Control+z')
    assert obj(save(page)) == resized
    print('PASS editor cancel, rotated touch resize, reset to full source, single-step undo')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True, device_scale_factor=1.5)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
