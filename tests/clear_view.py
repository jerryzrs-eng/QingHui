"""Only complete visible groups can be cleared. Exercise public file/undo paths."""
from copy import deepcopy
import json
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, document, save


def obj(x, y, w=60, h=42, kind='rect', **kw):
    return dict(type=kind, id=str(uuid4()), x=x, y=y, w=w, h=h, angle=0, opacity=100,
                groups=[], fill='#4466aa' if kind == 'rect' else 'none', sw=2, dash='solid',
                stroke='#ffffff') | kw


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(8000)
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    expect(find('#dock')).to_be_visible()

    def load(doc):
        find('#file').set_input_files(dict(name='test.qinghui', mimeType='application/json',
                                          buffer=json.dumps(doc).encode()))
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()

    def clear():
        key('e')
        find('#dock [data-act="tool:eraser"]').tap()
        find('#menu [data-act="clearPage:view"]').tap()

    def check(doc, remove, cancel=False):
        doc['boards'][0]['objects'].extend(remove)
        load(doc)
        before = save(page)
        if cancel:
            clear()
            expect(find('dialog')).to_be_visible()
            key('Escape')
            assert save(page) == before
        clear()
        find('dialog .primary').tap()
        expect(find('dialog')).to_be_hidden()
        expected = deepcopy(before)
        del expected['boards'][0]['objects'][-len(remove):]
        assert save(page) == expected
        # A second attempt with no complete candidates must not consume undo.
        clear()
        expect(find('dialog')).to_be_hidden()
        key('Control+z')
        assert save(page) == before
        key('Control+y')
        assert save(page) == expected
        load(expected)
        assert save(page) == expected

    doc = document(0, 'dense')
    doc['boards'].append(document(1, 'dense')['boards'][0])
    blocked = doc['boards'][0]['objects']
    # The true painted bounds include the rotated corners, pen width, and
    # overflowing text. The visible part of the page under the dock is unsafe.
    blocked.extend([
        obj(-15, 60), obj(1270, 140), obj(500, -30), obj(720, 700),
        obj(8500, 740), obj(3, 235, 75, 75, angle=45), obj(240, 2, sw=10),
        obj(330, 470, 260, 22, 'text', text='A\nB\nC\nD\nE', size=44, font='微软雅黑',
            leading=1.35, italic=False, bold=False, spacing=0, align='left', fill='#ffffff'),
        obj(650, 390, opacity=0), obj(600, 675, 45, 20),
    ])
    for member in [obj(2500, 200), obj(355, 210, hidden=True), obj(495, 380, locked=True)]:
        group = str(uuid4())
        blocked.extend([obj(620, 208, groups=[group]), dict(member, groups=[group])])

    # A retained dependent keeps its target and the target's entire group.
    # Place these in reverse order to check that protection propagates across layers.
    group = str(uuid4())
    anchor = obj(725, 300, groups=[group])
    line = obj(785, 321, 150, .01, 'line', startLink=dict(id=anchor['id'], site='e'))
    parallel = obj(910, 230, 145, .01, 'line', construction=dict(kind='parallel', ref=line['id']))
    crossed = obj(1190, 115, 200, .01, 'line',
                  construction=dict(kind='parallel', ref=parallel['id']))
    blocked.extend([crossed, parallel, line, anchor, obj(795, 380, groups=[group])])
    # Reciprocal angle annotations form a cycle. The second vector must keep
    # its reference even though that vector would otherwise be removable.
    a = obj(300, 309.995, 150, .01, 'arrow', heads=1)
    b = obj(299.995, 310, .01, 115, 'arrow', heads=1, locked=True)
    for owner, ref, dx, dy in [(a, b, 0, 115), (b, a, 150, 0)]:
        owner['analysis'] = dict(ref=ref['id'], dx=dx, dy=dy, ox=0, oy=0, directed=True,
                                 angle=True, projection=False, resolve=False, sum=False,
                                 guides=True, labels=True)
    blocked.extend([a, b])
    group = str(uuid4())
    check(doc, [obj(110, 420, groups=[group]), obj(175, 420, groups=[group]),
                obj(260, 180, 68, 24, 'pen', points=[[0, 0], [1, 1]]), obj(335, 334, angle=37)],
          cancel=True)
    print('PASS protected groups, spillover, offscreen ink, dependencies, cancel, undo, redo and reopen')

    doc = document(0, 'dense')
    doc['boards'][0].update(zoom=2, ox=-2240, objects=[obj(400, 250), obj(1430, 295), obj(2050, 330)])
    check(doc, [obj(1600, 280)])
    print('PASS translated view at 200% with objects crossing either edge')

    doc = document(0, 'dense')
    doc['boards'][0].update(w=600, h=600, infinite=False, zoom=0, bg='#ffffff',
                            objects=[obj(-15, 245), obj(595, 170)])
    check(doc, [obj(202, 210)])
    print('PASS finite sheet clipped to its own edges')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720},
                                device_scale_factor=1.5, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
