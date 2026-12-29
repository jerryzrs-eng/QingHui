"""Edit an actual piecewise graph using the touch panel, files and whiteboard."""
import io
import json
from copy import deepcopy
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(6500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_be_visible()

    def act(name, root='#quickBar'):
        find(f'{root} [data-act="{name}"]:visible').tap()

    def axes(x):
        act('tool:shapes:curves', '#dock')
        act('tool:fnAxes', '#shapeLibrary')
        mouse.move(x, 120)
        mouse.down()
        mouse.move(x + 480, 480, steps=7)
        mouse.up()

    def load(doc, valid=True):
        find('#file').set_input_files(dict(name='pieces.qinghui', mimeType='application/json',
                                          buffer=json.dumps(doc).encode()))
        if valid:
            find('dialog .primary').click()
        else:
            expect(find('#toast')).to_contain_text('无法打开')
        expect(find('dialog')).to_be_hidden()

    def objects(doc):
        return doc['boards'][0]['objects']

    def alpha():
        key('Control+e')
        find('#alpha').check()
        with page.expect_download() as download:
            find('dialog .primary').click()
        with Image.open(io.BytesIO(download.value.path().read_bytes())) as png:
            result = png.convert('RGBA').getchannel('A')
        download.value.delete()
        return result

    def erase(mode, x, y):
        act('tool:select', '#dock')
        act('tool:eraser', '#dock')
        act('tool:eraser', '#dock')
        act('eraseMode:' + mode, '#menu')
        mouse.click(x, y)

    def add():
        act('graph:add')
        act('graph:piece', '#menu')
        expect(rows).to_have_count(2)

    def field(i, name):
        return rows.nth(i).locator(f'[data-piece-key="{name}"]')

    def done():
        apply.tap()
        expect(modal).to_be_hidden()

    modal = find('dialog.piece-modal')
    rows = modal.locator('.piece-row')
    apply = modal.locator('[data-piece=apply]')
    axes(120)
    blank = save(page)
    add()
    field(0, 'a').fill('2')
    key('Escape')
    assert save(page) == blank

    add()
    # Assign the shared boundary to each side in turn, never to both sides.
    right = rows.first.locator('[data-piece-end=rightEnd]')
    left = rows.last.locator('[data-piece-end=leftEnd]')
    right.tap()
    expect(right).to_have_attribute('aria-pressed', 'true')
    expect(left).to_have_attribute('aria-pressed', 'false')
    left.tap()
    expect(right).to_have_attribute('aria-pressed', 'false')
    field(0, 'end').fill('1')
    expect(apply).to_be_disabled()
    expect(modal.locator('[role=status]')).to_contain_text('起点')
    field(0, 'end').fill('-1')
    rows.last.locator('select').select_option('fnQuadratic')
    field(1, 'k').fill('1')
    modal.locator('[data-piece=add]').tap()
    expect(rows).to_have_count(3)
    rows.last.locator('select').select_option('fnLinear')
    field(2, 'a').fill('-1')
    field(2, 'b').fill('2')
    done()
    saved = save(page)
    entry, = objects(saved)[0]['plot']['curves']
    assert entry['type'] == 'fnPiecewise'
    p, q, r = entry['plot']['pieces']
    assert p['plot']['end'] == -1 and q['plot']['start'] == 0
    assert q['type'] == 'fnQuadratic' and q['plot']['k'] == 1
    assert q['plot']['end'] == r['plot']['start'] == 2 and r['plot']['a'] == -1
    key('Control+z')
    assert save(page) == blank
    key('Control+y')
    assert save(page) == saved
    print('PASS touch creation, cancellation, interval and endpoint validation, undo/redo')

    # The first leg passes (-2, -1). Select only that child, not the axes.
    key('v')
    page.touchscreen.tap(240, 360)
    act('graph:adjust')
    expect(rows).to_have_count(3)
    rows.last.locator('[data-piece=delete]').tap()
    modal.locator('[data-piece=cancel]').tap()
    assert save(page) == saved
    key('Control+c')
    axes(720)
    key('Control+v')
    pasted = save(page)
    source, target = objects(pasted)
    assert source == objects(saved)[0]
    clone, = target['plot']['curves']
    assert clone['plot'] == entry['plot'] and clone['transform']['x'] > 0
    act('graph:adjust')
    rows.last.locator('[data-piece=delete]').tap()
    expect(rows).to_have_count(2)
    field(0, 'b').fill('0.75')
    done()
    edited = save(page)
    source, target = objects(edited)
    assert source == objects(saved)[0]
    changed, = target['plot']['curves']
    assert len(changed['plot']['pieces']) == 2 and changed['transform'] == clone['transform']
    assert changed['plot']['pieces'][0]['plot']['b'] == .75
    key('Control+z')
    assert save(page) == pasted
    key('Control+y')
    assert save(page) == edited
    print('PASS hit, edit, independent cross-graph copy, deletion and transform retention')

    load(edited)
    assert save(page) == edited
    bad = deepcopy(edited)
    objects(bad)[0]['plot']['curves'][0]['plot']['pieces'][0]['plot']['end'] = 2
    load(bad, False)
    assert save(page) == edited
    print('PASS round trip and rejection of overlapping intervals without replacing the project')

    pixels = alpha()
    # x=-1 is an open dot, and no slanted connector spans the gap to x=0.
    assert pixels.getpixel((300, 330)) == pixels.getpixel((330, 285)) == 0
    assert all(pixels.getpixel(xy) for xy in [(240, 360), (420, 180), (540, 360)])
    erase('pixel', 240, 360)
    pixels = alpha()
    assert not pixels.getpixel((240, 360)) and pixels.getpixel((420, 180))
    key('Control+z')
    assert save(page) == edited
    erase('object', 240, 360)
    a, b = objects(save(page))
    assert not a['plot'].get('curves') and b == objects(edited)[1]
    key('Control+z')
    assert save(page) == edited
    print('PASS transparent export, no false chord, local pixel erasure and whole function erasure')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720},
                                device_scale_factor=1.5, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
