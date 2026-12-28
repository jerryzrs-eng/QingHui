"""Test cover occlusion through real thumbnails, exports and both erasers."""
import io
import json
from uuid import uuid4

import pymupdf
from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


W, H = 1280, 720
FACE = (37, 63, 88)
ANSWER = (248, 50, 62)


def shape(kind, x, y, w, h, **props):
    result = dict(id=str(uuid4()), type=kind, x=x, y=y, w=w, h=h, angle=0, opacity=100,
                  fill="none", stroke="#f8323e", sw=54, dash="solid", groups=[])
    return {**result, **props}


def scene(*, revealed=False, locked=False, note=False):
    answer = shape('pen', 448, 360, 384, .01, points=[[0, 0], [1, 1]])
    cover = shape('rect', 416, 232, 448, 256, fill='#253f58', stroke='#82c4ff',
                  sw=2, cover=True, revealed=revealed, locked=locked)
    items = [answer, cover]
    if note:
        items.append(shape('pen', 464, 360, 352, .01, stroke='#77ff99', sw=9, points=[[0, 0], [1, 1]]))
    return items


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(6500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_be_visible()

    def load(*layers):
        boards = [dict(id=str(uuid4()), name=f'遮挡板 {i}', w=W, h=H, bg='#0f1b27',
                       infinite=False, zoom=0, ox=0, oy=0, objects=objects)
                  for i, objects in enumerate(layers, 1)]
        doc = dict(version=1, name='遮挡板测试', active=boards[0]['id'], boards=boards,
                   snap=True, grid=False, guides=True, boardDots=False, assets={})
        find('#file').set_input_files(dict(name='遮挡板.qinghui', mimeType='application/json',
                                           buffer=json.dumps(doc).encode()))
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()

    def objects():
        return save(page)['boards'][0]['objects']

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
            with pymupdf.open(stream=raw, filetype='pdf') as doc:
                pix = doc[0].get_pixmap(dpi=96)
                return Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
        return Image.open(io.BytesIO(raw)).convert('RGBA')

    def erase(mode):
        key('e')
        find('#dock [data-act="tool:eraser"]').tap()
        find(f'#menu [data-act="eraseMode:{mode}"]').tap()
        mouse.move(540, 360)
        mouse.down()
        mouse.move(740, 360, steps=12)
        mouse.up()

    # Preview the same answer with the cover closed, opened and fully removed.
    # A returned handle, outline or other screen affordance must not leak out.
    closed = scene()
    opened = scene(revealed=True)
    load(closed, opened, opened[:1])
    find('#dock [data-act="pages"]').tap()
    thumbs = find('#menu .wb-page-name canvas.wb-thumbnail')
    expect(thumbs).to_have_count(3)
    page.wait_for_function("""() => [...document.querySelectorAll('#menu canvas.wb-thumbnail')].every(c =>
        c.width && c.height && c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3])""")
    colors = thumbs.evaluate_all("""cs => cs.map(c => Array.from(c.getContext('2d')
        .getImageData(c.width/2,c.height/2,1,1).data))""")
    assert colors == [[*FACE, 255], [*ANSWER, 255], [*ANSWER, 255]], colors
    assert thumbs.nth(1).evaluate('c => c.toDataURL()') == thumbs.nth(2).evaluate('c => c.toDataURL()')
    key('Escape')
    for fmt in ('png', 'pdf'):
        image = export(fmt)
        assert image.size == (W, H)
        # Check the whole interior, including the eye's position and answer.
        for (lo, hi), wanted in zip(image.crop((425, 242, 856, 480)).getextrema(), (*FACE, 255)):
            assert max(abs(lo-wanted), abs(hi-wanted)) <= (0 if fmt == 'png' else 5), (fmt, lo, hi)
    key('PageDown')
    answer_png, answer_pdf = export(), export('pdf')
    assert answer_png.getpixel((640, 360)) == (*ANSWER, 255)
    key('PageDown')
    assert answer_png.tobytes() == export().tobytes()
    assert answer_pdf.tobytes() == export('pdf').tobytes()
    print('PASS closed cover is opaque, revealed cover is absent from thumbnails, transparent PNG and PDF')

    # Malformed face attributes cannot punch a hidden answer through.
    damaged = scene()
    damaged[1].update(opacity=0, fill='#00000000', cuts=[dict(w=448, h=256, r=80, points=[[224, 128]])])
    load(damaged)
    normalized = objects()[1]
    assert normalized['opacity'] == 100 and 'cuts' not in normalized
    assert export().getpixel((640, 360)) == (*FACE, 255)
    print('PASS damaged translucent cover and imported pixel erasures are repaired')

    visible = scene(note=True)
    load(visible)
    erase('pixel')
    under, shield, front = objects()
    assert [under, shield] == visible[:2] and front.get('cuts')
    assert export().getpixel((640, 360)) == (*FACE, 255)
    load(visible)
    erase('object')
    assert objects() == visible[:1]
    assert export().getpixel((640, 360)) == (*ANSWER, 255)
    print('PASS erasing a foreground note or removing a cover never erases underlying ink in the same gesture')

    locked = scene(locked=True)
    load(locked)
    key('v')
    page.touchscreen.tap(680, 288)
    expect(find('#quickBar')).to_be_hidden()
    for mode in ('pixel', 'object'):
        erase(mode)
        assert objects() == locked
    load(opened)
    erase('pixel')
    answer, shield = objects()
    assert answer.get('cuts') and shield == opened[1]
    assert export().getpixel((640, 360))[3] == 0
    print('PASS locked cover protects ink, revealed cover permits normal erasing')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': W, 'height': H}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
