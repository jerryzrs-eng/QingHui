"""Copy PNGs in a touch UI without reading or replacing the OS clipboard."""
import base64
import io
import json
import uuid

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import document, save, INDEX, URL


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(8000)
    page.add_init_script("""
        window.mock = { denied: false, png: null }
        Object.defineProperty(navigator, 'clipboard', { value: {
          async write([item]) {
            if (mock.denied) throw new DOMException('Blocked', 'NotAllowedError')
            const blob = await item.getType('image/png')
            const reader = new FileReader()
            reader.onload = () => { mock.png = reader.result }
            reader.readAsDataURL(blob)
          }
        } })
    """)
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    expect(find('#dock')).to_be_visible()
    copy = find('#quickBar [data-act="copyImage"]')

    def open_doc(doc):
        find('#file').set_input_files(dict(name='test.qinghui', mimeType='application/json',
                                           buffer=json.dumps(doc).encode()))
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()
        key('Control+a')
        expect(copy).to_be_visible()

    def copied():
        page.evaluate('mock.png = null')
        copy.tap()
        page.wait_for_function('() => !!mock.png')
        url = page.evaluate('mock.png')
        assert url.startswith('data:image/png;base64,')
        return Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGBA')

    def rect(x, y, **props):
        return dict(dict(id=str(uuid.uuid4()), type='rect', x=x, y=y, w=100, h=40, angle=0,
                         opacity=100, fill='#0000ff', stroke='none', sw=0, dash='solid', groups=[]),
                    **props)

    # A rotated image and a rectangle, separated by transparent space.
    # Neither the protected background nor offscreen hidden content belongs.
    doc = document(0, 'dense')
    image = io.BytesIO()
    fixture = Image.new('RGB', (200, 40), '#000000')
    fixture.paste('#00ffff', (100, 0, 200, 40))
    fixture.save(image, format='PNG')
    doc['assets']['poster'] = 'data:image/png;base64,' + base64.b64encode(image.getvalue()).decode()
    items = doc['boards'][0]['objects']
    items.extend([rect(100, 100, w=800, h=500, fill='#00ff00', locked=True), rect(8000, 6000, hidden=True),
                  rect(320, 220, type='image', angle=90, src='poster', fill='none',
                       crop=dict(x=0.5, y=0, w=0.5, h=1), effects=dict(invert=True)), rect(430, 200)])
    open_doc(doc)
    before = save(page)
    png = copied()
    assert png.size == (180, 100), png.size
    assert png.getpixel((20, 20)) == (255, 0, 0, 255)
    assert png.getpixel((20, 80)) == (255, 0, 0, 255)
    assert png.getpixel((65, 20))[-1] == 0
    assert png.getpixel((165, 25)) == (0, 0, 255, 255)
    expect(find('#quickBar [data-act="copy"]')).to_have_attribute('aria-pressed', 'false')
    assert save(page) == before
    page.evaluate("""async () => {
        const clipboardData = new DataTransfer()
        const blob = await (await fetch(mock.png)).blob()
        clipboardData.items.add(new File([blob], 'image.png', { type: 'image/png' }))
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData }))
    }""")
    page.wait_for_function("""() => document.querySelector('#surface').getContext('2d')
        .getImageData(innerWidth / 2 - 70, innerHeight / 2, 1, 1).data[0] === 255""")
    pasted = save(page)
    pic = pasted['boards'][0]['objects'][-1]
    assert pic['type'] == 'image' and (pic['w'], pic['h']) == png.size
    assert pasted['assets'][pic['src']] == page.evaluate('mock.png')
    key('Control+z')
    assert save(page) == before
    print('PASS transparent mixed selection, crop, inversion, rotation and PNG paste')
    # Deny the OS write and copy a different selection. Touch Paste must place
    # the new image, never the previous selection or a collection of objects.
    page.evaluate('mock.denied = true')
    page.mouse.click(480, 220)
    copy.tap()
    expect(find('#toast')).to_contain_text('粘贴')
    key('Tab')
    find('#panel [data-act="paste"]').tap()
    expect(find('#quickBar [data-act="copyImage"]')).to_be_visible()
    page.wait_for_function("""() => document.querySelector('#surface').getContext('2d')
        .getImageData(innerWidth / 2, innerHeight / 2, 1, 1).data[2] === 255""")
    pasted = save(page)
    *original, pic = pasted['boards'][0]['objects']
    assert original == before['boards'][0]['objects']
    assert pic['type'] == 'image' and (pic['w'], pic['h']) == (100, 40)
    assert pasted['assets'][pic['src']].startswith('data:image/png;base64,')
    key('Control+z')
    assert save(page) == before
    print('PASS denied system clipboard, internal paste as one bitmap and undo')

    page.evaluate('mock.denied = false')
    items[-1]['x'] = 24826
    open_doc(doc)
    key('F11')
    expect(find('header')).to_be_visible()
    key('Control+a')
    panorama = copied()
    assert panorama.size == (8192, 33), panorama.size
    assert panorama.getpixel((4, 25))[0] == 255
    assert panorama.getpixel((8182, 6))[2] == 255
    print('PASS editor copy with bounded offscreen selection at 1:3 scale')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
