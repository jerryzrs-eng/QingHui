"""On-demand map stays local to the viewport and never decodes distant images."""
import base64
import io
import json
from uuid import uuid4

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, document, save, STROKES


def exercise(page):
    page.add_init_script("""window.decodes = 0
        const decode = HTMLImageElement.prototype.decode
        HTMLImageElement.prototype.decode = function () {
            window.decodes++
            return decode.call(this)
        }""")
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(8000)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    overview = find('#miniMap')
    frame = overview.locator('.map-viewport')
    surface = overview.locator('.map-surface')
    expect(find('#dock')).to_be_visible()
    expect(overview).to_have_count(0)

    def nav(action, root='#dock'):
        key('h')
        find(root + ' [data-act="tool:hand"]').click()
        find('#menu [data-act="nav:' + action + '"]').click()

    def obj(t, x, color, **params):
        return dict(type=t, id=str(uuid4()), x=x, y=195, w=450, h=330, angle=0, groups=[],
                    opacity=100, stroke='none', fill=color, sw=0, dash='solid', **params)

    def load(doc):
        find('#file').set_input_files(dict(name='map.qinghui', mimeType='application/json',
                                          buffer=json.dumps(doc).encode()))
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()

    def target(hex_color):
        # Use the location of the rendered object rather than duplicating the
        # world projection math. Averaging interior pixels is sub-pixel stable.
        return page.wait_for_function("""color => {
            const c = document.querySelector('#miniMap canvas')
            if (!c || c.style.visibility === 'hidden' || !c.width) return false
            const r = c.getBoundingClientRect()
            const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data
            let x=0, y=0, n=0
            for (let i=0; i<data.length; i+=4) {
                if ((data[i]<<16 | data[i+1]<<8 | data[i+2]) !== color || !data[i+3]) continue
                n++
                x+=i/4 % c.width
                y+=Math.floor(i/4/c.width)
            }
            return n && [r.left+(x/n+.5)*r.width/c.width,r.top+(y/n+.5)*r.height/c.height]
        }""", arg=hex_color).json_value()

    doc = document(0, 'dense')
    raster = io.BytesIO()
    Image.new('RGB', (88, 60), '#ffe111').save(raster, 'PNG')
    src = str(uuid4())
    doc['assets'][src] = 'data:image/png;base64,' + base64.b64encode(raster.getvalue()).decode()
    doc['boards'][0]['objects'] = [
        obj('rect', 415, '#15ce53'), obj('rect', 4615, '#e53947'),
        obj('image', -5085, 'none', src=src), obj('rect', 900000, '#fa3400', hidden=True)]
    load(doc)
    expect(find('#saved')).to_have_text('已自动保存')
    page.reload()
    expect(find('#dock')).to_be_visible()
    assert page.evaluate('decodes') == 0
    nav('map')
    expect(overview).to_be_visible()
    assert overview.locator('.map-close').bounding_box()['width'] >= 44
    rx, ry = target(0xe53947)
    target(0x7495bd)
    assert page.evaluate('decodes') == 0
    assert frame.bounding_box()['width'] > 12
    assert save(page) == doc
    page.touchscreen.tap(rx, ry)
    jumped = save(page)['boards'][0]
    assert abs(jumped['ox'] + 4200) < 90 and abs(jumped['oy']) < 90, jumped
    assert jumped['zoom'] == 1 and jumped['objects'] == doc['boards'][0]['objects']
    nav('back')
    assert save(page) == doc

    def drag_frame(dx, cancel=False):
        r = frame.bounding_box()
        x, y = r['x'] + r['width']/2, r['y'] + r['height']/2
        mouse.move(x, y)
        mouse.down()
        mouse.move(x + dx, y, steps=9)
        if cancel:
            key('Escape')
        mouse.up()

    drag_frame(35)
    moved = save(page)['boards'][0]
    assert moved['ox'] < -1000 and abs(moved['oy']) < 1
    nav('back')
    assert save(page) == doc
    drag_frame(27, cancel=True)
    assert save(page) == doc
    print('PASS remote shape tap, one navigation entry per drag, Esc cancellation, no remote image decode')

    key('Tab')
    expect(find('aside.open')).to_be_visible()
    assert overview.bounding_box()['x'] + overview.bounding_box()['width'] < find('aside.open').bounding_box()['x']
    key('Tab')
    old = surface.locator('canvas').element_handle()
    overview.locator('.map-close').tap()
    expect(overview).to_have_count(0)
    assert old.evaluate('c => !c.width && !c.height')
    nav('map')
    target(0xe53947)
    nav('map')
    expect(overview).to_have_count(0)
    assert page.evaluate('decodes') == 0
    key('F11')
    expect(find('header')).to_be_visible()
    nav('map', 'nav')
    target(0xe53947)
    assert overview.bounding_box()['x'] + overview.bounding_box()['width'] < find('aside').bounding_box()['x']
    print('PASS repeated activation, release, whiteboard property panel and editor placement')

    key('F11')
    expect(find('#dock')).to_be_visible()
    dense = document(5000, 'dense')
    dense['boards'][0]['bookmarks'] = [dict(name='定理', x=1050, y=460, zoom=1)]
    load(dense)
    nav('map')
    target(0xffcb50)
    key('p')
    page.evaluate(STROKES, 30)
    target(0xffcb50)
    assert surface.locator('canvas').evaluate('c => c.width <= 520 && c.height <= 300')
    result = save(page)['boards'][0]
    assert len(result['objects']) == 5030 and result['bookmarks'] == dense['boards'][0]['bookmarks']
    key('Control+t')
    expect(find('.wb-pages')).to_have_text('2 / 2')
    expect(overview).to_be_visible()
    expect(frame).to_be_visible()
    print('PASS bounded map, 5,000 strokes, persistent markers, additional ink and page switching')

    spread = document(10, 'sparse')
    spread['boards'][0]['bookmarks'] = [dict(name='远处', x=900000, y=-40000, zoom=2)]
    load(spread)
    nav('map')
    tx, ty = target(0xffcb50)
    page.touchscreen.tap(tx, ty)
    distant = save(page)['boards'][0]
    assert distant['zoom'] == 1 and distant['ox'] == 640 - 900000 and distant['oy'] == 360 + 40000
    expect(frame).to_have_css('width', '6px')
    nav('back')
    assert save(page) == spread
    print('PASS subpixel viewport remains visible and taps land on distant bookmark centres')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True,
                                device_scale_factor=1.5)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
