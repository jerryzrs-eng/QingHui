"""Continuous whiteboard navigation uses its own history and per-page bookmarks."""
import json
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(6500)
    page.goto(URL)
    q, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(q('#dock')).to_be_visible()

    def tap(action, root='#menu'):
        q(f'{root} [data-act="{action}"]').tap()

    def nav(action):
        tap('boardMenu', '#dock')
        tap('nav:open')
        tap(action)

    def name(text):
        q('#bookmarkName').fill(text)
        q('dialog .primary').tap()
        expect(q('dialog')).to_be_hidden()

    def first():
        return save(page)['boards'][0]

    mouse.click(345, 275)
    initial = first()
    nav('mark:add')
    name('例题')
    nav('mark:rename:0')
    name('定理 <v> & "t"')
    saved = first()
    mark, = saved['bookmarks']
    assert mark['name'] == '定理 <v> & "t"' and mark['zoom'] == 1
    assert mark['x'] == saved['w']/2 and mark['y'] == saved['h']/2
    nav('mark:go:0')
    tap('boardMenu', '#dock')
    tap('nav:open')
    expect(q('#menu [data-act="nav:back"]')).to_be_disabled()
    key('Escape')
    nav('nav:right')
    right = first()
    assert right['ox'] == initial['ox'] - 1280 and right['oy'] == initial['oy']
    key('Alt+Shift+ArrowDown')
    down = first()
    assert 620 <= right['oy'] - down['oy'] < 720
    nav('mark:go:0')
    assert first()['ox'] == saved['ox'] and first()['oy'] == saved['oy']
    key('Alt+ArrowLeft')
    assert first() == down
    nav('nav:back')
    assert first() == right
    key('Control+z')
    assert first()['bookmarks'][0]['name'] == '例题'
    key('Control+y')
    assert first()['bookmarks'] == [mark]
    mouse.click(320, 250)
    assert len(first()['objects']) == 2  # menu route keeps the pen active

    key('h')
    mouse.move(400, 290)
    mouse.down()
    mouse.move(650, 390, steps=6)
    mouse.up()
    moved = first()
    assert moved['ox'] != right['ox']
    tap('tool:hand', '#dock')
    expect(q('#menu .view-jump span')).to_have_text(mark['name'])
    tap('nav:back')
    assert first()['ox'] == right['ox']
    nav('mark:remove:0')
    assert 'bookmarks' not in first()
    key('Control+z')
    assert first()['bookmarks'] == [mark]

    key('Control+t')
    expect(q('#dock .wb-pages')).to_have_text('2 / 2')
    key('Alt+ArrowLeft')
    assert first()['ox'] == right['ox']
    nav('mark:go:0')
    key('PageDown')
    nav('mark:add')
    key('Escape')
    assert 'bookmarks' not in save(page)['boards'][1]
    nav('nav:back')
    expect(q('#dock .wb-pages')).to_have_text('1 / 2')
    doc = save(page)
    assert doc['active'] == initial['id']
    page.set_viewport_size(dict(width=1080, height=650))
    expect(q('#saved')).to_have_text('已自动保存')
    page.reload()
    expect(q('#dock')).to_be_visible()
    expect(q('#dock .wb-pages')).to_have_text('1 / 2')
    assert first()['bookmarks'] == [mark]
    key('F11')
    key('h')
    tap('tool:hand', 'nav')
    tap('nav:right')
    tap('tool:hand', 'nav')
    tap('mark:go:0')
    assert first()['ox'] == saved['ox']
    key('F11')
    doc['boards'][0]['bookmarks'][0]['zoom'] = -1
    q('#file').set_input_files(dict(name='bad.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    expect(q('#toast')).to_contain_text('无法打开')
    assert first()['bookmarks'] == [mark]
    # At 1280x900, fitting a tiny fixed page could exceed the document's 10x limit.
    page.set_viewport_size(dict(width=1280, height=900))
    doc['boards'] = [initial]
    initial.update(infinite=False, w=64, h=64, ox=0, oy=0, zoom=0)
    initial['objects'][0].update(x=20, y=20)
    q('#file').set_input_files(dict(name='tiny.qinghui', mimeType='application/json',
                                    buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    nav('mark:add')
    name('小页')
    assert first()['bookmarks'][0]['zoom'] == 10
    key('v')
    key('Control+a')
    key('Alt+ArrowLeft')
    assert abs(first()['objects'][0]['x'] - 19.9) < .001
    print('Bookmark persistence, edit and view history, page switching, layout and validation OK')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720},
                                device_scale_factor=1.5, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        exercise(page)
        assert not errors, errors
