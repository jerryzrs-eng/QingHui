"""Inspect public exports in a private browser, including PDF destinations and pixels."""
import base64
from copy import deepcopy
import io
import json
import uuid

import pymupdf
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, document, save


def lesson():
    def item(kind, x, y, w, h, **extra):
        return dict(dict(id=str(uuid.uuid4()), type=kind, x=x, y=y, w=w, h=h, angle=0,
                         opacity=100, fill='none', stroke='none', sw=0, dash='solid', groups=[]), **extra)

    doc = document(0, 'pages')
    doc['boards'] = doc['boards'][:3]
    first, second, third = doc['boards']
    doc['name'] = '课堂'
    key = str(uuid.uuid4())
    image = Image.new('RGB', (320, 220), 'white')
    image.paste('black', (12, 15, 100, 80))
    png = io.BytesIO()
    image.save(png, 'PNG')
    doc['assets'][key] = 'data:image/png;base64,' + base64.b64encode(png.getvalue()).decode()
    first.update(name='问题 (甲)', objects=[
        item('image', 130, 110, 320, 220, src=key, locked=True, effects=dict(dark=True)),
        item('rect', 500, 115, 80, 80, fill='#00994d')
    ], bookmarks=[dict(name='原题', x=640, y=360, zoom=1),
                  dict(name='远端 <&> / 第二问', x=3040, y=360, zoom=2)])
    first['lesson'] = deepcopy({k: first[k] for k in ('w','h','bg','objects','zoom','ox','oy')})
    first['objects'][1]['x'] = 685
    first['objects'] += [
        item('pen', 160, 270, 160, 1, points=[[0,0],[1,0]], stroke='#ffffff', sw=12),
        item('rect', 3000, 335, 80, 50, fill='#e93011'),
        item('rect', 100, 30, 20, 20, hidden=True, fill='#ff0000'),
    ]
    # Imported page without a saved lesson. The teacher has already opened
    # the cover and put annotations over the locked scan.
    second.update(name='试卷', infinite=False, w=640, h=360, bg='#ffffff',
                  bookmarks=[dict(name='全页', x=320, y=180, zoom=1)], objects=[
        item('image', 0, 0, 320, 220, src=key, locked=True),
        item('rect', 10, 10, 102, 78, cover=True, revealed=True, fill='#253f58', stroke='#82c4ff', sw=2),
        item('rect', 260, 240, 80, 80, fill='#00994d'),
        item('rect', 660, 240, 80, 80, fill='#00994d'),  # outside the finite sheet
    ])
    third.update(name='草稿', infinite=False, w=690, h=390)
    return doc


def raster(page):
    pix = page.get_pixmap(dpi=96)
    return Image.frombytes('RGB', (pix.width, pix.height), pix.samples)


def color(im, point, expected):
    got = im.getpixel(point)
    assert max(abs(a-b) for a,b in zip(got, expected)) < 10, (got, expected)


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.goto(URL)
    page.set_default_timeout(8000)
    q, key = page.locator, page.keyboard.press
    expect(q('#dock')).to_be_visible()
    doc = lesson()
    q('#file').set_input_files(dict(name='课堂.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    submit = q('dialog .primary')
    submit.tap()
    expect(q('dialog')).to_be_hidden()
    before = save(page)

    def options(scope='page', layer='full', white=False):
        key('Control+e')
        q('#printScope').select_option(scope)
        if scope != 'selection':
            q('#printLayer').select_option(layer)
        if white:
            q('#printWhite').check()

    def download(suffix):
        with page.expect_download() as result:
            submit.tap()
        expect(q('dialog')).to_be_hidden()
        file = result.value
        assert file.suggested_filename.endswith(suffix), file.suggested_filename
        return file.path().read_bytes()

    options('pages')
    expect(q('#format')).to_have_value('pdf')
    expect(q('#printAll')).to_be_checked()
    q('#printAll').tap()
    expect(submit).to_be_disabled()
    q('#printAll').tap()
    q('.print-list input').nth(1).uncheck()
    with pymupdf.open(stream=download('课堂.pdf'), filetype='pdf') as pdf:
        assert not pdf.is_repaired and len(pdf) == 2
        assert pdf.get_toc() == [[1,'问题 (甲)',1], [1,'草稿',2]]
        assert raster(pdf[0]).size == (1280,720)
        assert raster(pdf[1]).size == (690,390)
        color(raster(pdf[0]), (175,150), (255,255,255))
    options('bookmarks')
    expect(q('.print-list input')).to_have_count(2)
    with pymupdf.open(stream=download('-书签.pdf'), filetype='pdf') as pdf:
        assert pdf.get_toc() == [[1,'问题 (甲) · 原题',1], [1,'问题 (甲) · 远端 <&> / 第二问',2],
                                 [1,'试卷 · 全页',3]]
        assert len(pdf) == 3 and not pdf.is_repaired
        a, b = raster(pdf[0]), raster(pdf[1])
        assert a.size == b.size == (1280,720)
        color(a, (640,360), (15,27,39))
        color(b, (640,360), (233,48,17))
        color(b, (565,360), (233,48,17))
        color(b, (540,360), (15,27,39))
        color(raster(pdf[2]), (620,460), (0,153,77))
        color(raster(pdf[2]), (1020,460), (255,255,255))
    print('PASS mixed media sizes, subset order, Chinese PDF outline, distant bookmark and zoom')

    options('pages', 'original', white=True)
    expect(submit).to_be_disabled()
    expect(q('#dimension')).to_contain_text('草稿')
    q('.print-list input').last.uncheck()
    with pymupdf.open(stream=download('-原题版.pdf'), filetype='pdf') as pdf:
        a, b = raster(pdf[0]), raster(pdf[1])
        color(a, (175,150), (0,0,0))
        color(a, (525,145), (0,153,77))
        color(a, (710,145), (255,255,255))
        color(a, (230,270), (255,255,255))
        color(b, (50,50), (37,63,88))
        color(b, (285,280), (255,255,255))
    options('pages', 'notes', white=True)
    q('.print-list input').last.uncheck()
    with pymupdf.open(stream=download('-仅批注.pdf'), filetype='pdf') as pdf:
        a, b = raster(pdf[0]), raster(pdf[1])
        color(a, (175,150), (255,255,255))
        color(a, (710,145), (255,255,255))
        color(a, (230,270), (28,41,59))
        color(b, (50,50), (255,255,255))
        color(b, (285,280), (0,153,77))
    options('page','notes', white=True)
    q('#alpha').check()
    expect(q('#printWhite')).not_to_be_checked()
    notes = Image.open(io.BytesIO(download('-仅批注.png'))).convert('RGBA')
    assert notes.getpixel((175,150))[3] == 0 and notes.getpixel((230,270)) == (255,255,255,255)
    assert save(page) == before
    print('PASS original snapshot, locked image fallback, covered answers, white paper and transparent annotations')

    key('v')
    page.mouse.click(240,270)
    expect(q('#quickBar')).to_be_visible()
    options('selection', white=True)
    q('#format').select_option('pdf')
    with pymupdf.open(stream=download('-选区.pdf'), filetype='pdf') as pdf:
        im = raster(pdf[0])
        assert 160 < im.width < 225 and 12 < im.height < 70
        color(im, (im.width//2, im.height//2), (28,41,59))
        color(im, (2,2), (255,255,255))
    key('F11')
    expect(q('header')).to_be_visible()
    options('pages')
    page.evaluate("""() => {
        const old = HTMLCanvasElement.prototype.toBlob
        HTMLCanvasElement.prototype.toBlob = function(...args) {
            HTMLCanvasElement.prototype.toBlob = old
            window.continueExport = () => old.apply(this, args)
        }
    }""")
    events = []
    page.on('download', lambda f: events.append(f.suggested_filename))
    submit.tap()
    expect(q('#dimension')).to_contain_text('1 / 3')
    q('dialog [data-act=cancel]').tap()
    expect(q('dialog')).to_be_hidden()
    page.evaluate('continueExport()')
    options()
    expect(q('#printScope')).to_have_value('page')
    assert Image.open(io.BytesIO(download('问题 (甲).png'))).size[0] < 1280
    assert events == ['问题 (甲).png']
    print('PASS selection-only cropped PDF, cancellation, fresh editor export')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
