"""Classroom annotation tools, exercised through the public whiteboard UI."""
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(6000)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    rail, menu = find('#penRail'), find('#menu')
    pen = find('#dock [data-act="tool:pen"]')
    laser = find('#laserLayer')

    def objects():
        return save(page)['boards'][0]['objects']

    def tap(action, parent='#penRail'):
        find(f'{parent} [data-act="{action}"]').tap()

    def configure(action):
        pen.tap()
        tap(action, '#menu')

    def active(name):
        expect(pen).to_have_attribute('data-slot', name)
        expect(pen).to_have_attribute('aria-pressed', 'true')
        expect(menu).to_be_hidden()

    def drag(x, y, x2, y2, hold=0):
        mouse.move(x, y)
        mouse.down()
        mouse.move(x2, y2, steps=8)
        if hold:
            page.wait_for_timeout(hold)
        mouse.up()

    session = page.context.new_cdp_session(page)

    def touch(phase, *points):
        session.send('Input.dispatchTouchEvent', {
            'type': 'touch' + phase,
            'touchPoints': [dict(id=i, x=x, y=y) for i, (x,y) in enumerate(points, 1)]
        })

    def png():
        key('Control+e')
        page.select_option('#scale', '1')
        page.check('#alpha')
        with page.expect_download() as event:
            find('dialog .primary').click()
        data = event.value.path().read_bytes()
        event.value.delete()
        return data

    active('one')
    expect(rail).to_be_hidden()
    configure('railToggle')
    expect(rail).to_be_visible()
    grip = rail.locator('.rail-grip').bounding_box()
    drag(grip['x'] + 12, grip['y'] + 18, 96, 112)
    position = rail.bounding_box()
    assert position['x'] < 100 and 70 < position['y'] < 110, position
    for i, (slot, color, width) in enumerate([
        ('one', 'auto', 7), ('two', '#38cf91', 11), ('three', '#539dff', 2),
        ('marker', '#ff79b1', 32)
    ]):
        if i:
            tap('brush:' + slot)
        active(slot)
        tap('brush:' + slot)
        expect(menu.locator('.wb-pen')).to_have_attribute('data-slot', slot)
        tap('ink:' + color, '#menu')
        configure('penSize:' + str(width))
        drag(110, 215 + i*60, 430, 215 + i*60, 1050 if slot == 'marker' else 0)
    annotations = objects()
    assert [(o['type'], o['stroke'], o['sw'], o['opacity']) for o in annotations] == [
        ('pen', '#ffffff', 7, 100), ('pen', '#38cf91', 11, 100),
        ('pen', '#539dff', 2, 100), ('pen', '#ff79b1', 32, 36)
    ], annotations
    assert annotations[0]['autoInk'] and not any(o.get('autoInk') for o in annotations[1:])
    print('PASS independent pens, automatic contrast and translucent highlighter without shape conversion')

    # Simulate a touch driver dropping click after a fast drag.
    page.evaluate('''() => document.addEventListener('click', e => e.stopImmediatePropagation(),
                     {once:true, capture:true})''')
    tap('brush:laser')
    active('laser')
    configure('ink:#39e58a')
    configure('penSize:9')
    image = png()
    drag(170, 450, 550, 450)
    expect(laser).to_be_visible()
    assert png() == image
    expect(laser).to_have_count(0, timeout=3000)
    assert objects() == annotations
    key('Control+z')
    assert objects() == annotations[:-1]
    page.touchscreen.tap(610, 280)
    expect(laser).to_be_visible()
    key('Control+y')
    assert objects() == annotations
    key('Escape')
    active('three')
    expect(laser).to_have_count(0)
    print('PASS transient laser, click fallback, same PNG and project, undo and redo skip laser')

    tap('more', '#dock')
    tap('tool:cover', '#shapeLibrary')
    drag(590, 240, 990, 410)
    active('three')
    closed = objects()
    cover = closed[-1]
    assert cover['cover'] and not cover['revealed']
    assert len(closed) == 5
    eye = (cover['x'] + cover['w'] - 21, cover['y'] + 21)
    for slot in ('marker', 'laser'):
        tap('brush:' + slot)
        touch('Start', (720, 310))
        if slot == 'laser':
            expect(laser).to_be_visible()
        touch('Start', (720, 310), (860, 350))
        touch('End')
        expect(laser).to_have_count(0)
        active(slot)
        assert objects() == closed
    print('PASS two-finger takeover cancels highlighter, laser and pending reveal')
    page.touchscreen.tap(720, 310)
    assert objects() == closed
    key('p')
    page.touchscreen.tap(720, 310)
    assert objects() == [*annotations, dict(cover, revealed=True)]
    tap('brush:marker')
    drag(850, eye[1], 1080, eye[1])
    page.touchscreen.tap(*eye)
    notes = objects()
    assert len(notes) == 6 and notes[-2] == cover and notes[-1]['opacity'] == 36
    drag(680, 310, 760, 340)
    assert len(objects()) == 7 and objects()[4] == cover
    key('Control+z')
    key('Control+z')
    assert objects()[4]['revealed']
    key('Control+y')
    assert objects() == notes
    key('v')
    page.touchscreen.tap(*eye)
    assert objects()[4]['revealed']
    page.touchscreen.tap(*eye)
    assert objects() == notes
    drag(700, 300, 750, 340)
    moved = objects()[4]
    assert not moved['revealed'] and moved['x'] > cover['x']
    tap('toggle:revealed', '#quickBar')
    assert objects()[4]['revealed']
    key('Tab')
    tap('toggle:revealed', '#panel')
    key('Tab')
    assert not objects()[4]['revealed']
    tap('copy', '#quickBar')
    drag(750, 340, 470, 480)
    clone = objects()[-1]
    assert clone['cover'] and not clone['revealed'] and clone['id'] != cover['id']
    for _ in range(4):
        key('Control+z')
    assert objects() == notes
    print('PASS copy, quick bar and property controls for covers')
    print('PASS one-shot cover, writing vs revealing, eye under ink, movement and reversible states')

    key('Control+t')
    tap('brush:laser')
    drag(600, 300, 940, 400)
    expect(laser).to_be_visible()
    key('Control+z')
    expect(laser).to_have_count(0)
    active('three')
    assert objects() == notes
    expect(find('#saved')).to_have_text('已自动保存')
    page.reload()
    active('three')
    expect(rail).to_be_visible()
    assert rail.bounding_box() == position
    assert objects() == notes
    for name, color, width in [('one', 'auto', 7), ('two', '#38cf91', 11),
                               ('three', '#539dff', 2), ('marker', '#ff79b1', 32), ('laser', '#39e58a', 9)]:
        tap('brush:' + name)
        pen.tap()
        expect(menu.locator(f'[data-act="ink:{color}"]')).to_have_attribute('aria-pressed', 'true')
        expect(menu.locator(f'[data-act="penSize:{width}"]')).to_have_class('active')
        key('Escape')
    page.set_viewport_size({'width': 400, 'height': 680})
    expect(rail).to_be_in_viewport(ratio=1)
    page.set_viewport_size({'width': 1280, 'height': 720})
    key('F11')
    expect(rail).to_be_hidden()
    key('F11')
    expect(rail).to_be_visible()
    tap('railOff')
    page.reload()
    active('three')
    expect(rail).to_be_hidden()
    print('PASS page undo, draft and pen preference recovery, floating toolbar positioning and opt-out')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width':1280, 'height':720}, has_touch=True,
                                device_scale_factor=1.5, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        try:
            exercise(page)
        finally:
            assert not errors, errors
