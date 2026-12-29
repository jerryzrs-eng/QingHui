"""Temporary work survives local undo, never replaces the project, and can become a page."""
import io
import json
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, save, STROKES


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(8000)
    page.goto(URL)
    q, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(q('#dock')).to_be_visible()

    def tap(action, root='#dock'):
        q(f'{root} [data-act="{action}"]').tap()

    def begin():
        tap('boardMenu')
        tap('nav:open', '#menu')
        tap('nav:scratch', '#menu')
        expect(q('#dock .scratch-tools')).to_be_visible()
        expect(q('#dock .wb-pages')).to_be_hidden()
        expect(q('#dock [data-act=undo]')).to_be_disabled()
        expect(q('#dock [data-act=redo]')).to_be_disabled()
        assert q('#dock > *').evaluate_all("""groups => groups.length === 3 && groups.every((g, i) => {
            const box = g.getBoundingClientRect()
            return box.left >= 0 && box.right <= innerWidth && box.top === groups[0].getBoundingClientRect().top &&
              (!i || groups[i-1].getBoundingClientRect().right <= box.left)
          })""")

    def draft():
        return page.evaluate("""() => new Promise(resolve => {
          const open = indexedDB.open('qinghui')
          open.onsuccess = () => {
            const read = open.result.transaction('draft').objectStore('draft').get('doc')
            read.onsuccess = () => resolve(read.result)
            open.result.close()
          }
        })""")

    mouse.click(420, 200)
    key('Alt+Shift+ArrowRight')
    mouse.click(450, 240)
    complete = save(page)
    key('Control+z')
    original = save(page)
    begin()
    page.evaluate(STROKES, 3)
    key('Control+t')
    expect(q('#toast')).to_contain_text('请先')
    key('Control+z')
    expect(q('#dock [data-act=redo]')).to_be_enabled()
    assert draft() == original
    tap('scratch:discard')
    expect(q('dialog [data-act=cancel]')).to_be_focused()
    key('Escape')
    expect(q('body.scratch')).to_have_count(1)
    tap('scratch:discard')
    q('dialog .primary').tap()
    expect(q('#dock .wb-pages')).to_be_visible()
    assert save(page) == original
    key('Control+y')
    assert save(page) == complete
    key('Alt+ArrowLeft')
    before = save(page)
    assert before['boards'][0]['ox'] == 0

    begin()
    page.evaluate(STROKES, 3)
    data = io.BytesIO()
    Image.new('RGB', (180, 150), '#dddaff').save(data, 'PNG')
    q('#picture').set_input_files(dict(name='photo.png', mimeType='image/png', buffer=data.getvalue()))
    expect(q('#quickBar')).to_be_visible()
    key('F11')
    expect(q('footer .scratch-tools')).to_be_visible()
    key('F11')
    expect(q('#dock .scratch-tools')).to_be_visible()
    key('Alt+Shift+ArrowRight')
    tap('scratch:keep')
    expect(q('#dock .wb-pages')).to_have_text('1 / 2')
    after = save(page)
    first, next_page = after['boards']
    assert first == before['boards'][0] and after['active'] == first['id']
    assert next_page['name'] == '草稿 1' and next_page['ox'] == -1280
    assert len(next_page['objects']) == 4 and next_page['objects'][-1]['src'] in after['assets']
    key('Control+z')
    assert save(page) == before
    key('Control+y')
    assert save(page) == after
    begin()
    mouse.click(540, 420)
    key('Control+s')
    expect(q('dialog .primary')).to_have_text('转为新页并保存')
    assert draft() == after
    with page.expect_download() as event:
        q('dialog .primary').click()
    joined = json.loads(event.value.path().read_bytes())
    event.value.delete()
    assert [row['name'] for row in joined['boards'][1:]] == ['草稿 2', '草稿 1']
    begin()
    mouse.click(540, 420)
    assert draft() == joined
    page.reload()
    expect(q('#dock .wb-pages')).to_have_text('1 / 3')
    assert save(page) == joined
    print('Scratch undo/redo, discard, save, assets, layout changes, draft isolation and reload OK')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720},
                                device_scale_factor=1.5, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        exercise(page)
        assert not errors, errors
