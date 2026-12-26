"""Whiteboard locks, erase scopes and mixed history using public UI."""
import io
import json
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import save, URL, INDEX


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(8000)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_have_attribute('data-rows', '1')

    def tap(action, scope='#dock'):
        find(f'{scope} [data-act="{action}"]').tap()

    def drag(x, y, dx, dy):
        mouse.move(x, y)
        mouse.down()
        mouse.move(x+dx, y+dy, steps=6)
        mouse.up()

    def objects():
        return save(page)['boards'][0]['objects']

    def erase(cmd):
        key('e')
        tap('tool:eraser')
        expect(find('.wb-rubber')).to_be_visible()
        tap(cmd, '#menu')

    def open_doc(doc):
        find('#file').set_input_files(dict(name='lesson.qinghui', mimeType='application/json',
                                            buffer=json.dumps(doc).encode()))
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()

    # Lock a question and a grouped force diagram. Exercise touch targets.
    png = io.BytesIO()
    Image.new('RGB', (240, 120), (80, 120, 180)).save(png, 'PNG')
    find('#picture').set_input_files(dict(name='题图.png', mimeType='image/png', buffer=png.getvalue()))
    tap('lock', '#quickBar')
    image, = objects()
    assert image['locked']
    key('r')
    drag(140, 100, 180, 90)
    tap('more')
    tap('tool:force', '#menu')
    drag(230, 145, 120, 100)
    key('Control+a')
    tap('group', '#quickBar')
    tap('lock', '#quickBar')
    base = save(page)
    pic, rect, force = base['boards'][0]['objects']
    assert pic == image and rect['locked'] and force['locked']
    assert rect['groups'] == force['groups'] and force['startLink']['id'] == rect['id']
    key('v')
    drag(200, 130, 300, 220)
    key('q')
    mouse.move(42, 40)
    mouse.down()
    for point in [(810, 40), (810, 540), (42, 540), (42, 40)]:
        mouse.move(*point, steps=4)
    mouse.up()
    expect(find('#quickBar')).to_be_hidden()
    key('Delete')
    assert save(page) == base
    for kind in ('pixel', 'object'):
        erase('eraseMode:'+kind)
        drag(100, 130, 280, 20)
        drag(485, 360, 290, 0)
        assert save(page) == base
    key('F11')
    expect(find('header')).to_be_visible()
    key('F11')
    expect(find('#dock')).to_be_visible()
    assert save(page) == base
    open_doc(base)
    assert save(page) == base
    print('PASS protected image and linked group survive both erasers, lasso, drag, F11 and reopen')

    key('v')
    tap('tool:select')
    tap('manageLocks', '#menu')
    expect(find('#lockPicker .lock-target')).to_have_count(2)
    find('#lockPicker .lock-target').last.tap()
    expect(find('#lockPicker')).to_have_count(0)
    assert [o.get('locked', False) for o in objects()] == [True, False, False]
    key('Control+z')
    assert save(page) == base
    tap('boardMenu')
    tap('manageLocks', '#menu')
    tap('lockList', '#lockPicker')
    find('.lock-list button').first.tap()
    assert not objects()[0].get('locked')
    key('Control+z')
    assert save(page) == base
    key('Control+t')
    mouse.click(231, 144)
    key('PageUp')
    key('p')
    mouse.move(550, 355)
    mouse.down()
    mouse.move(720, 355, steps=8)
    expect(find('#inkLayer')).to_be_visible()
    mouse.up()
    expect(find('#inkLayer')).to_be_hidden()
    assert page.evaluate("""() => document.querySelector('#surface').getContext('2d')
                  .getImageData(930,532,1,1).data[0] > 230""")
    key('l')
    drag(250, 450, 400, 0)
    erase('eraseMode:pixel')
    mouse.click(425, 450)
    mixed = save(page)
    assert mixed['boards'][0]['objects'][-1]['cuts']
    assert len(mixed['boards'][1]['objects']) == 1
    erase('clearPage:ink')
    assert [o['type'] for o in objects()] == ['image', 'rect', 'arrow', 'line']
    erase('clearPage:ink')  # empty operation must not take an undo slot
    key('Control+z')
    assert save(page) == mixed
    erase('clearPage:free')
    after = save(page)
    assert after['boards'][0] == base['boards'][0] and after['boards'][1] == mixed['boards'][1]
    key('Control+z')
    assert save(page) == mixed
    erase('clearPage:all')
    expect(find('dialog p')).to_contain_text('锁定')
    key('Enter')
    assert save(page) == mixed
    erase('clearPage:all')
    find('dialog .primary').tap()
    empty = save(page)
    assert empty['assets'] == {} and not empty['boards'][0]['objects']
    assert empty['boards'][1] == mixed['boards'][1]
    key('p')
    mouse.click(350, 430)
    key('Control+z')
    assert save(page) == empty
    key('Control+z')
    assert save(page) == mixed
    key('Control+y')
    assert save(page) == empty
    key('Control+z')
    key('Control+z')
    assert 'cuts' not in objects()[-1]
    key('Control+y')
    assert save(page) == mixed
    print('PASS independent ink, clear free, safe cancel, full clear, image and cut recovery, mixed undo/redo')

    mixed['boards'][0]['objects'][-2]['x'] = -12000
    open_doc(mixed)
    erase('clearPage:ink')
    expect(find('dialog p')).to_contain_text('屏幕外')
    key('Escape')
    assert save(page) == mixed
    erase('clearPage:free')
    find('dialog .primary').tap()
    assert save(page) == after
    key('Control+z')
    assert save(page) == mixed
    # A locked arrow must retain its position if a free target moves or
    # disappears. Undo must restore the original endpoint binding.
    force['locked'] = True
    rect.pop('locked')
    rect['groups'] = force['groups'] = []
    open_doc(base)
    key('v')
    drag(165, 134, 60, 40)
    assert objects()[-1] == {k:v for k,v in force.items() if k != 'startLink'}
    key('Control+z')
    assert save(page) == base
    erase('clearPage:free')
    picture, detached = objects()
    assert detached['locked'] and 'startLink' not in detached and picture == image
    key('Control+z')
    assert save(page) == base
    print('PASS offscreen warning and valid locked connector after losing target')
    key('Control+t')
    key('p')
    mouse.click(107, 130)
    mouse.click(167, 190)
    key('Control+a')
    key('Control+g')
    grouped = save(page)
    erase('clearPage:ink')
    assert save(page) == grouped
    erase('clearPage:free')
    expect(find('dialog p')).to_contain_text('没有锁定内容')
    key('Escape')
    assert save(page) == grouped
    print('PASS grouped ink preserved and no-lock safeguard')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, device_scale_factor=1.5, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
