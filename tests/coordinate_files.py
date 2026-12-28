"""Exercise graph files through whiteboard import, export, copy and erasers."""
from copy import deepcopy
import io
import json
from uuid import uuid4

import pymupdf
from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


W, H = 1280, 720
FRAME = dict(xMin=0, xMax=10, yMin=-4, yMax=4)
GREEN = (50, 215, 143, 255)


def example():
    # Nonuniform axes have 100 px per horizontal unit and 60 px per vertical
    # unit. The final segment doubles back to the same abscissa, x = 8.
    trace = dict(type='fnPolyline', stroke='#32d78f', sw=6, dash='solid',
                 plot=dict(nodes=[[1, 1], [3.125, 3], [6, 3], [8, 1], [8, .5]],
                           leftEnd='open', rightEnd='solid'))
    wave = dict(type='fnSin', stroke='#408cff', sw=5, dash='solid',
                plot=dict(a=.5, w=1, p=0, k=-1.5, start=0, end=10))
    original = deepcopy(wave)
    original['plot'].update(k=-3, w=2)
    wave['plot']['reference'] = dict(range=FRAME, entry=original)
    axes = dict(**FRAME, axes=True, ticks=False, numbers=False, labels=False,
                xLabel='t/s', yLabel='v/(m/s)', origin='O', curves=[trace, wave])
    graph = dict(type='fnAxes', x=140, y=120, w=1000, h=480, angle=0, opacity=100,
                 groups=[], fill='none', stroke='#ffffff', sw=3, dash='solid', plot=axes)
    boards = []
    for name in ('原图对比', '仅当前图像', '加上坐标读数'):
        item = dict(deepcopy(graph), id=str(uuid4()))
        boards.append(dict(id=str(uuid4()), name=name, w=W, h=H, bg='#0f1b27', infinite=False,
                           zoom=0, ox=0, oy=0, objects=[item]))
    doc = dict(version=1, name='图像', active=boards[0]['id'], boards=boards,
               snap=True, grid=False, guides=True, boardDots=False, assets={})
    del curves(doc, 1)[1]['plot']['reference']
    for entry in curves(doc, 2):
        entry['plot']['readout'] = True
    return doc


def curves(doc, index=0):
    return doc['boards'][index]['objects'][0]['plot']['curves']


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(7500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_be_visible()

    def load(doc, invalid=False):
        find('#file').set_input_files(dict(name='数理图像.qinghui', mimeType='application/json',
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
    image = export()
    assert image.size == (W, H)
    assert image.getpixel((240, 300))[3] == 0
    assert image.getpixel((234, 300)) == GREEN
    assert image.getpixel((940, 330)) == GREEN
    assert image.getpixel((940, 315)) == GREEN
    assert image.getpixel((454, 450)) == (64, 140, 255, 255)
    # Locate a painted dash, not an arbitrary point which might be a gap.
    dash = next((x, y) for x in range(350, 420) for y in range(501, 581)
                if image.getpixel((x, y))[0] > 210 and image.getpixel((x, y))[3] > 200)
    pdf = export('pdf')
    assert pdf.size == image.size
    assert pdf.getpixel(dash)[0] > 150
    assert pdf.getpixel((940, 330))[1] > 150
    print('PASS exact project round trip, hollow/solid caps, vertical line and comparison in transparent PNG and PDF')

    find('#dock [data-act="pages"]').tap()
    thumbs = find('#menu .wb-page-name canvas.wb-thumbnail')
    expect(thumbs).to_have_count(3)
    page.wait_for_function("""() => [...document.querySelectorAll('#menu canvas.wb-thumbnail')].every(c =>
        c.width && c.height && c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3])""")
    orange = thumbs.evaluate_all("""cs => cs.map(c => {
        const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data
        let n = 0
        for (let i=0;i<data.length;i+=4)
            if (data[i] > data[i+2] + 40 && data[i] > 100) n++
        return n
    })""")
    assert orange[0] > 0 and orange[1] == 0 and orange[2] > 0, orange
    key('Escape')
    key('PageDown')
    plain = export()
    assert plain.getpixel(dash)[3] == 0
    assert plain.crop((0, 0, W, 480)).tobytes() == image.crop((0, 0, W, 480)).tobytes()
    key('PageDown')
    labels = export()
    delta = ImageChops.difference(labels, image).getchannel('A')
    assert delta.crop((0, 0, W, 350)).getbbox()
    assert delta.crop((0, 370, W, 490)).getbbox()
    key('PageUp')
    key('PageUp')
    assert save(page) == doc
    print('PASS thumbnail comparison follows the saved page, optional node and function readings appear in export')

    for index, point in enumerate(((580, 180), (454, 450))):
        key('v')
        mouse.click(*point)
        key('Control+d')
        result = save(page)
        items = curves(result)
        assert len(items) == 3 and items[:2] == curves(doc)
        assert items[-1]['transform'] and items[-1]['plot'] == curves(doc)[index]['plot']
        key('Control+z')
        assert save(page) == doc
        key('Control+y')
        assert save(page) == result
        load(result)
        assert save(page) == result
        load(doc)
    print('PASS duplicate polyline and compared function independently, undo, redo and reopen')

    eraser('object')
    mouse.click(*dash)
    assert save(page) == doc
    mouse.click(454, 450)
    assert curves(save(page)) == curves(doc)[:1]
    assert export().getpixel(dash)[3] == 0
    key('Control+z')
    assert save(page) == doc
    eraser('pixel')
    mouse.click(580, 180)
    erased = save(page)
    line, wave = curves(erased)
    assert line['cuts'][0]['range'] == FRAME and line['plot'] == curves(doc)[0]['plot']
    assert wave == curves(doc)[1]
    masked = export()
    assert masked.getpixel((580, 180))[3] == 0 and masked.getpixel((540, 180)) == GREEN
    assert masked.getpixel(dash) == image.getpixel(dash)
    load(erased)
    assert save(page) == erased and export().tobytes() == masked.tobytes()
    eraser('object')
    mouse.click(580, 180)
    assert save(page) == erased
    mouse.click(540, 180)
    assert curves(save(page)) == [wave]
    key('Control+z')
    assert save(page) == erased
    print('PASS comparison is never an eraser target, local masks survive reopen and object erasing preserves siblings')

    for index, change in [
        (0, dict(nodes=[[0,0]])),
        (0, dict(nodes=[[0,0],[1,'2']])),
        (0, dict(leftEnd='maybe')),
        (1, dict(readout=1)),
        (1, dict(reference=dict(range=FRAME, entry=wave))),
    ]:
        bad = deepcopy(doc)
        curves(bad)[index]['plot'].update(change)
        load(bad, invalid=True)
        assert save(page) == erased
    print('PASS invalid vertices, endpoint style, reading flag and recursive comparison leave current work unchanged')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': W, 'height': H}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
