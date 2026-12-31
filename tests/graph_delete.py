"""Keep an independent graph intact when deleting just the selected trace."""
from playwright.sync_api import expect, sync_playwright

from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(10000)
    page.goto(URL)
    mouse, key, q = page.mouse, page.keyboard.press, page.locator
    tap = page.touchscreen.tap
    expect(q('#dock')).to_be_visible()

    def act(action, scope='#quickBar'):
        q(f'{scope} [data-act="{action}"]:visible').tap()

    def drag(x, y, end_x, end_y):
        mouse.move(x, y)
        mouse.down()
        mouse.move(end_x, end_y, steps=7)
        mouse.up()

    def create(kind, x):
        act('tool:shapes:curves', '#dock')
        act('tool:' + kind, '#shapeLibrary')
        drag(x, 120, x + 480, 480)

    def add(kind):
        act('graph:add')
        act('graph:new:' + kind, '#menu')

    def objects():
        return save(page)['boards'][0]['objects']

    def graph():
        obj, = objects()
        assert obj['type'] == 'fnAxes' and obj['plot']['axes']
        return obj

    create('fnAxes', 120)
    empty = graph()
    add('fnLinear')
    line = graph()
    act('graph:remove')
    expect(q('#quickBar')).to_be_hidden()
    key('Delete')
    assert graph() == empty
    key('Control+z')
    assert graph() == line
    key('Control+y')
    assert graph() == empty
    if q('#panel').is_visible():
        key('Tab')

    create('fnLinear', 710)
    drag(950, 300, 420, 220)
    joined = graph()
    assert len(joined['plot']['curves']) == 1
    button = q('#quickBar [data-act="graph:remove"]')
    r = button.bounding_box()
    x, y = r['x'] + r['width']/2, r['y'] + r['height']/2
    tap(x, y)
    tap(x, y)
    assert graph() == empty
    key('Control+z')
    assert graph() == joined
    print('PASS direct insertion and drag-in, last trace, repeated contact, undo and redo')

    # Reopen the inspector from a trace, add a sibling and switch via the list.
    key('v')
    tap(480, 180)
    add('fnQuadratic')
    both = graph()
    first, second = both['plot']['curves']
    only_second = dict(both, plot=dict(both['plot'], curves=[second]))
    assert first == joined['plot']['curves'][0]
    key('Tab')
    act('graph:manage')
    act('graph:pick:0', '#panel')
    act('graph:remove', '#panel')
    assert graph() == only_second
    key('Control+z')
    assert graph() == both
    if q('#panel').is_visible():
        key('Tab')

    key('v')
    tap(480, 180)
    tap(300, 240)
    # A blank spot inside the selected parabola's frame keeps its focus.
    tap(318, 210)
    act('graph:remove')
    assert graph() == joined
    key('Control+z')
    key('q')
    tap(480, 180)
    act('graph:remove')
    assert graph() == only_second
    key('Control+z')
    assert graph() == both
    print('PASS inspector, retargeting a sibling, blank frame area and tap with the lasso')

    # An axis hit can be indistinguishable from a trace hit on a touch display.
    key('v')
    tap(360, 432)
    anchor = q('#quickBar [data-act=delete]').bounding_box()
    act('delete')
    rows = q('#menu .graph-delete .graph-rows button')
    expect(rows).to_have_count(2)
    assert rows.evaluate_all('els=>els.every(b=>b.offsetHeight>=44)')
    at = q('#menu [data-act="delete:graph"]').bounding_box()
    assert (at['x'] >= anchor['x'] + anchor['width'] or at['y'] >= anchor['y'] + anchor['height'] or
            anchor['x'] >= at['x'] + at['width'] or anchor['y'] >= at['y'] + at['height'])
    act('graph:remove:0', '#menu')
    assert graph() == only_second
    key('Control+z')
    tap(360, 432)
    key('Delete')
    expect(q('#menu .graph-delete')).to_be_visible()
    key('Escape')
    assert graph() == both
    key('Tab')
    act('delete', '#panel')
    act('delete:graph', '#menu')
    assert objects() == []
    key('Control+z')
    assert graph() == both
    print('PASS deliberate whole-graph deletion, keyboard cancellation and separate touch targets')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True,
                                device_scale_factor=1.5, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
