"""Exercise linked vectors and constructions through whiteboard import, export, copy and erasers."""
from copy import deepcopy
import io
import json
from uuid import uuid4

import pymupdf
from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


W, H = 1280, 720


def objects(doc):
    return doc['boards'][0]['objects']


def example():
    def segment(kind, x, y, w, h, **extra):
        return dict(id=str(uuid4()), type=kind, x=x, y=y, w=w, h=h, angle=0, groups=[],
                    stroke='#32d78f', sw=6, fill='none', opacity=100, dash='solid', **extra)

    boards = []
    for name in ('显示合矢量', '仅分矢量'):
        a = segment('arrow', 240, 479.995, 400, .01, heads=1, vector=dict(name='v_0', over=True))
        b = segment('arrow', 239.995, 180, .01, 300, heads=1, flipY=True, vector=dict(name='v_1', over=False))
        if not boards:
            a['analysis'] = dict(ref=b['id'], dx=0, dy=-300, ox=0, oy=0, directed=True, angle=False,
                                 projection=False, resolve=False, sum=True, guides=True, labels=True)
        base = segment('line', 820, 479.995, 280, .01)
        normal = segment('line', 899.995, 220, .01, 300,
                         construction=dict(kind='perpendicular', ref=base['id']))
        boards.append(dict(id=str(uuid4()), name=name, w=W, h=H, bg='#0f1b27', infinite=False,
                           zoom=0, ox=0, oy=0, objects=[a, b, base, normal]))
    return dict(version=1, name='矢量与几何', active=boards[0]['id'], boards=boards,
                snap=True, grid=False, guides=True, boardDots=False, assets={})


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(7500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_be_visible()

    def load(doc, invalid=False):
        if invalid:
            # Each rejected file must produce a new warning, even for consecutive failures.
            find('#toast').evaluate("el => { el.textContent = '' }")
        find('#file').set_input_files(dict(name='矢量与几何.qinghui', mimeType='application/json',
                                           buffer=json.dumps(doc).encode()))
        if invalid:
            expect(find('#toast')).to_contain_text('无法打开')
        else:
            find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()

    def export(fmt='png'):
        key('Control+e')
        page.select_option('#format', fmt)
        page.select_option('#scale', '1')
        if fmt == 'png':
            page.check('#alpha')
        with page.expect_download() as event:
            find('dialog .primary').click()
        raw = event.value.path().read_bytes()
        event.value.delete()
        if fmt == 'pdf':
            with pymupdf.open(stream=raw, filetype='pdf') as pdf:
                pix = pdf[0].get_pixmap(dpi=96)
                return Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
        return Image.open(io.BytesIO(raw)).convert('RGBA')

    def eraser(mode):
        key('e')
        find('#dock [data-act="tool:eraser"]').tap()
        find(f'#menu [data-act="eraseMode:{mode}"]').tap()

    doc = example()
    load(doc)
    assert save(page) == doc
    midpoint = (440, 330)
    for fmt in ('png', 'pdf'):
        image = export(fmt)
        assert image.size == (W, H)
        r, g, b = image.getpixel(midpoint)[:3]
        assert r > 180 and r > g + 70 and r > b + 60, (fmt, r, g, b)
        assert image.getpixel((900, 300))[1] > 150
    find('#dock [data-act="pages"]').tap()
    thumbs = find('#menu .wb-page-name canvas.wb-thumbnail')
    expect(thumbs).to_have_count(2)
    page.wait_for_function("""() => [...document.querySelectorAll('#menu canvas.wb-thumbnail')].every(c =>
        c.width && c.height && c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3])""")
    red = thumbs.evaluate_all("""cs => cs.map(c => {
        const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data
        let n = 0
        for (let i=0;i<data.length;i+=4)
            if (data[i] > data[i+2] + 40 && data[i] > 100) n++
        return n
    })""")
    assert red[0] > 0 and red[1] == 0, red
    key('Escape')
    key('PageDown')
    plain = export()
    assert plain.getpixel(midpoint)[3] == 0
    key('PageUp')
    assert save(page) == doc
    print('PASS linked vectors and construction round trip, resultant in PNG, PDF and page thumbnails')

    key('v')
    key('Control+a')
    key('Control+d')
    copied = save(page)
    items = objects(copied)
    assert len(items) == 8 and items[:4] == objects(doc)
    a, b, base, normal = items[4:]
    assert len({item['id'] for item in items}) == 8
    assert a['analysis']['ref'] == b['id']
    assert normal['construction']['ref'] == base['id']
    key('Control+z')
    assert save(page) == doc
    key('Control+y')
    assert save(page) == copied
    load(copied)
    assert save(page) == copied
    load(doc)
    print('PASS duplicated vector and construction links point to copies, undo, redo, reopen')

    key('v')
    mouse.click(240, 300)
    key('Delete')
    detached = save(page)
    expected = deepcopy(doc)
    objects(expected).pop(1)
    del objects(expected)[0]['analysis']
    assert detached == expected
    assert export().getpixel(midpoint)[3] == 0
    key('Control+z')
    assert save(page) == doc
    eraser('object')
    mouse.click(1040, 480)
    expected = deepcopy(doc)
    objects(expected).pop(2)
    del objects(expected)[-1]['construction']
    assert save(page) == expected
    key('Control+z')
    assert save(page) == doc
    print('PASS deleting a vector removes its resultant, erasing a base frees the perpendicular, undo restores links')

    eraser('pixel')
    mouse.click(380, 480)
    erased = save(page)
    assert objects(erased)[0]['cuts']
    assert objects(erased)[0]['analysis'] == objects(doc)[0]['analysis']
    assert objects(erased)[1:] == objects(doc)[1:]
    load(erased)
    assert save(page) == erased
    masked = export()
    assert masked.getpixel((380, 480))[3] == 0
    assert masked.getpixel((350, 480))[1] > 150 and masked.getpixel(midpoint)[0] > 180
    print('PASS local eraser mask and linked analysis survive reopen')

    a, b, base, normal = objects(doc)
    for index, change in [
        (0, dict(analysis=dict(a['analysis'], ref=a['id']))),
        (0, dict(analysis=dict(a['analysis'], ref=doc['boards'][1]['objects'][1]['id']))),
        (0, dict(analysis=dict(a['analysis'], ref=base['id']))),
        (0, dict(analysis=dict(a['analysis'], dy=0))),
        (0, dict(analysis=dict(a['analysis'], guides=1))),
        (1, dict(vector=dict(name='v', over='true'))),
        (1, dict(vector=dict(name='v\n0', over=False))),
        (2, dict(vector=a['vector'])),
        (2, dict(construction=dict(kind='parallel', ref=normal['id']))),
        (3, dict(construction=dict(kind='invalid', ref=base['id']))),
    ]:
        bad = deepcopy(doc)
        objects(bad)[index].update(change)
        load(bad, invalid=True)
    assert save(page) == erased
    print('PASS invalid analysis, names, cycle, self and cross-board links leave current work unchanged')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': W, 'height': H}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
