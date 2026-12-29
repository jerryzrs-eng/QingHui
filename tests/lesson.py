"""Verify the complete multi-class workflow through the public GUI and files."""
import io
import json
from copy import deepcopy
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, save, STROKES


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(6500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse

    def tap(action, root='#dock'):
        find(f'{root} [data-act="{action}"]').tap()

    def dialog(editor=False):
        if editor:
            tap('file', 'header')
        else:
            tap('boardMenu')
        tap('lesson', '#menu')
        expect(find('dialog')).to_be_visible()
        expect(find('.lesson-summary canvas')).to_be_visible()

    def apply():
        find('dialog .primary').tap()
        expect(find('dialog')).to_be_hidden()

    def load(doc, valid=True):
        find('#file').set_input_files(dict(name='class.qinghui', mimeType='application/json',
                                           buffer=json.dumps(doc).encode()))
        if valid:
            apply()
        else:
            expect(find('#toast')).to_contain_text('无法打开')
            expect(find('dialog')).to_be_hidden()

    def pan():
        key('h')
        mouse.move(420, 206)
        mouse.down()
        mouse.move(590, 285, steps=9)
        mouse.up()

    expect(find('#dock')).to_have_attribute('data-rows', '1')
    data = io.BytesIO()
    Image.new('RGB', (360, 120), (30, 40, 60)).save(data, 'PNG')
    find('#picture').set_input_files(dict(name='试卷.png', mimeType='image/png', buffer=data.getvalue()))
    tap('imageEdit', '#quickBar')
    frame = find('dialog .image-source').bounding_box()
    mouse.move(frame['x'] + .15*frame['width'], frame['y'] + .19*frame['height'])
    mouse.down()
    mouse.move(frame['x'] + .81*frame['width'], frame['y'] + .74*frame['height'], steps=8)
    mouse.up()
    for action in ('flipX', 'dark', 'apply'):
        find(f'[data-photo="{action}"]').tap()
    tap('lock', '#quickBar')
    key('Control+=')
    pan()
    prepared = save(page)
    original, = prepared['boards']
    photo, = original['objects']
    assert photo['flipX'] and photo['crop'] and photo['locked'] and photo['effects']['dark']
    assert original['ox'] and original['oy'] and original['zoom']
    dialog()
    apply()
    baseline = save(page)
    state = baseline['boards'][0]['lesson']
    assert state == {k: original[k] for k in ('w', 'h', 'bg', 'objects', 'zoom', 'ox', 'oy')}
    key('Control+z')
    assert save(page) == prepared
    key('Control+y')
    assert save(page) == baseline

    key('p')
    page.evaluate(STROKES, 6)
    pan()
    key('Control+-')
    annotated = save(page)
    first = annotated['boards'][0]
    assert first['lesson'] == state and len(first['objects']) == 7
    dialog()
    expect(find('#keepLesson')).to_be_checked()
    key('Escape')
    assert save(page) == annotated
    dialog()
    find('#lessonName').fill('高一（3）班')
    apply()
    restored = save(page)
    active, copy = restored['boards']
    assert active == baseline['boards'][0] and restored['active'] == active['id']
    assert 'lesson' not in copy and copy['name'] == '高一（3）班'
    assert all(copy[k] == first[k] for k in ('zoom', 'ox', 'oy', 'bg'))
    for a, b in zip(copy['objects'], first['objects'], strict=True):
        assert a['id'] != b['id'] and dict(a, id=b['id']) == b
    assert len(restored['assets']) == 1 and restored['assets'] == prepared['assets']
    key('Control+z')
    assert save(page) == annotated
    key('Control+y')
    assert save(page) == restored
    expect(find('#saved')).to_have_text('已自动保存')
    page.reload()
    expect(find('#dock')).to_be_visible()
    assert save(page) == restored
    load(restored)
    assert save(page) == restored
    print('PASS independent classroom copy, same asset, view, lock, history, autosave and reopen')

    # The only reference to the image is now the immutable lesson. Run
    # through history eviction, saving and re-opening before restoring it.
    load(baseline)
    key('e')
    tap('tool:eraser')
    tap('clearPage:all', '#menu')
    apply()
    key('p')
    page.evaluate(STROKES, 85)
    marks = save(page)
    assert marks['assets'] == prepared['assets']
    assert all(o['type'] == 'pen' for o in marks['boards'][0]['objects'])
    load(marks)
    dialog()
    find('#keepLesson').uncheck()
    apply()
    assert save(page) == baseline
    key('Control+z')
    assert save(page) == marks
    dialog()
    tap('lesson:update', 'dialog')
    apply()
    updated = save(page)
    assert updated['assets'] == {}
    assert updated['boards'][0]['lesson']['objects'] == marks['boards'][0]['objects']
    key('Control+z')
    assert save(page) == marks
    dialog()
    tap('lesson:remove', 'dialog')
    apply()
    assert 'lesson' not in save(page)['boards'][0]
    key('Control+z')
    assert save(page) == marks
    print('PASS lesson-only asset survives 85 strokes, update/remove undo, restore without a copy')

    for broken in (dict(lesson=state), dict(zoom=15), dict(objects=[dict(photo, crop=dict(x=.5,y=0,w=.7,h=1))]),
                   dict(objects=[dict(photo, effects=dict(contrast=-160))])):
        bad = deepcopy(baseline)
        bad['boards'][0]['lesson'].update(broken)
        load(bad, False)
        assert save(page) == marks
    print('PASS reject invalid lesson and crop/effects without losing current work')

    finite = deepcopy(prepared)
    finite['boards'][0].pop('infinite')
    load(finite)
    key('Control+=')
    pan()
    def rect():
        return find('#paper').bounding_box()
    before = rect()
    dialog()
    apply()
    key('p')
    mouse.click(260, 140)
    pan()
    moved = rect()
    assert moved != before
    dialog()
    apply()
    assert rect() == before
    key('Control+z')
    assert rect() == moved
    key('Control+y')
    assert rect() == before
    doc = save(page)
    load(doc)
    assert rect() == before
    key('PageDown')
    assert rect() == moved
    key('F11')
    expect(find('header')).to_be_visible()
    dialog(True)
    apply()
    both = save(page)
    assert both['boards'][0] == doc['boards'][0] and 'lesson' in both['boards'][1]
    print('PASS finite whiteboard camera, classroom copy camera, per-page editor entry')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
