"""Check line and arrow workflows against the actual bundled editor."""
import io
import json
import math
import os
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch

URL = 'https://qinghui.invalid/'
INDEX = Path(__file__).resolve().parents[1] / 'dist' / 'index.html'


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(5000)
    page.goto(URL)
    find, mouse, key = page.locator, page.mouse, page.keyboard.press
    expect(find('#dock')).to_be_visible()
    menu = find('.line-menu')
    session = page.context.new_cdp_session(page)

    def touch(event, *contacts):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [{"id": i, "x": x, "y": y} for i, (x, y) in enumerate(contacts, 1)],
        })

    def shot(name):
        if os.getenv('QINGHUI_LINE_SHOTS'):
            page.screenshot(path=Path(os.environ['QINGHUI_LINE_SHOTS']) / ('check-' + name + '.png'))

    def press(action, scope='#dock'):
        find(f'{scope} [data-act="{action}"]').click()

    def pick(selector):
        menu.locator(selector).tap()

    def choose(slot, kind):
        btn = find(f'#dock [data-act="tool:{slot}"]')
        if btn.get_attribute('aria-pressed') != 'true':
            btn.tap()
        btn.tap()
        expect(menu.locator('[data-kind]')).to_have_count(8 if slot == 'line' else 4)
        pick(f'[data-kind="{kind}"]')

    def drag(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=6)
        mouse.up()

    def data(action):
        with page.expect_download() as ev:
            action()
        content = ev.value.path().read_bytes()
        ev.value.delete()
        return content

    def save():
        return json.loads(data(lambda: key("Control+s")))

    def objects():
        return save()['boards'][-1]['objects']

    def export():
        key("Control+e")
        find("#alpha").check()
        return Image.open(io.BytesIO(data(find("dialog .primary").click))).convert("RGBA")

    def active(name):
        action = 'more' if name == 'force' else 'tool:' + name
        expect(find(f'#dock [data-act="{action}"]')).to_have_attribute('aria-pressed','true')
        if name == 'force':
            expect(find('#dock [data-act=more] span')).to_have_text('受力')

    active('pen')
    press('tool:arrow')
    drag((150,170),(340,170))
    active('select')
    drag((160,255),(300,265))
    assert [o['type'] for o in objects()] == ['arrow','pen']
    press('tool:select')
    key('r')
    drag((405,250),(605,370))
    active('select')
    press('tool:arrow')
    drag((145,445),(360,445))
    active('select')
    key('l')
    drag((720,120),(1030,120))
    active('select')
    drag((720,185),(1030,185))
    active('select')
    press('tool:arrow')
    drag((730,285),(960,285))
    active('select')
    mouse.click(78,88)
    active('line')
    assert [o['type'] for o in objects()[-3:]] == ['line','line','arrow']
    press('tool:line')
    pick('[data-kind=fnQuadratic]')
    expect(menu.locator('[data-pin]')).to_have_attribute('aria-pressed','false')
    drag((130,320),(470,520))
    active('select')
    expect(find('#quickBar [data-act=lineMath]')).to_be_visible()
    drag((800,480),(1060,480))
    assert [o['type'] for o in objects()[-2:]] == ['fnQuadratic','line']
    key('Control+z')
    active('line')
    key('Control+y')
    active('line')
    key('o')
    key('Escape')
    active('line')
    press('more')
    find('#shapeSearch').fill('滑动变阻器')
    press('tool:phyRheostat','#shapeLibrary')
    mouse.click(820,360)
    active('select')
    mouse.click(80,90)
    active('line')
    resistor = objects()[-1]
    x, y = resistor['x'] + resistor['w']/2, resistor['y']
    drag((x,y),(x,y-100))
    wire = objects()[-1]
    assert wire['type']=='line' and wire['startLink']=={'id':resistor['id'],'site':'n'}
    print('PASS pen/select/line returns, single arrow, same-slot curve, Esc, undo and immediate wiring')

    key('Control+t')
    press('more')
    press('tool:force','#menu')
    key('r')
    drag((380,220),(580,380))
    active('select')
    mouse.click(75,80)
    active('force')
    for i, end in enumerate([(480,535),(480,110),(220,300)]):
        drag((480,300),end)
        active('force')
        current = objects()
        assert len(current) == i+2
        assert current[-1]['startLink']=={'id':current[0]['id'],'site':'center'}
        assert current[-1]['force']=='F'
    shot('force-mode')
    key('Control+z')
    active('force')
    press('tool:arrow')
    drag((690,250),(975,250))
    active('select')
    mouse.click(75,80)
    active('force')
    assert 'force' not in objects()[-1]
    key('Control+t')
    active('pen')
    print('PASS shared tail, three consecutive forces, return after ordinary arrow and clean page start')

    find('#dock [data-act="tool:line"]').dblclick()
    expect(menu.locator('[data-kind]')).to_have_count(8)
    pick('[data-dash=dashdot]')
    pick('[data-sw="5"]')
    pick('[data-stroke="#ff615f"]')
    expect(menu.locator('[data-pin]')).to_have_attribute('aria-pressed','true')
    shot('lines')
    drag((160, 150), (580, 150))
    drag((160, 250), (578, 251))
    one, two = objects()
    assert (one['sw'], one['stroke'], one['dash']) == (5, '#ff615f', 'dashdot')
    assert one['w'] == two['w'] == 420
    active('select')
    mouse.click(82,95)
    active('line')
    press('tool:line')
    pick('[data-pin]')
    pick('[data-snap]')
    drag((160, 350), (578, 352))
    third = objects()[-1]
    assert third['w'] == 418 and third['h'] == 2
    press('lineStyle', '#quickBar')
    for kind in ['arrow', 'double', 'line']:
        pick(f'[data-kind="{kind}"]')
    pick('[data-close]')
    assert objects()[-1] == third
    print('PASS multi-setting, dash-dot, pin, equal lengths, snap off and reversible conversion')

    choose('arrow', 'double')
    pick('[data-size="24"]')
    drag((700, 150), (1100, 150))
    double = objects()[-1]
    assert double['heads'] == 2 and 'trace' not in double and double['dash'] == 'solid'
    assert double['arrowSize'] == 24 and double['autoInk']
    choose('arrow', 'dimension')
    pick('[data-guides]')
    shot('dimension')
    drag((1100, 300), (700, 300))
    obj = objects()[-1]
    assert obj['trace'] == {'kind': 'dimension', 'guides': True, 'label': 'd', 'offset': 0}
    mouse.click(900, 300)
    entry = menu.locator('[data-label]')
    expect(entry).to_be_focused()
    entry.fill('2.5 m')
    entry.press('Enter')
    pick('[data-close]')
    shot('label')
    assert objects()[-1]['trace']['label'] == '2.5 m'
    image = export()
    assert image.getchannel('A').crop((865, 276, 935, 324)).getbbox()
    assert not image.getchannel('A').crop((866, 298, 870, 302)).getbbox()
    drag((900, 329), (900, 369))
    assert abs(objects()[-1]['trace']['offset']) == 40
    key('Control+z')
    assert objects()[-1]['trace']['offset'] == 0
    print('PASS unlabelled double, tap dimension text, editable offset, gap and undo')

    key('Control+t')
    choose('line', 'poly')
    pick('[data-snap]')
    for x, y in [(150, 300), (350, 150)]:
        mouse.click(x, y)
    mouse.dblclick(550, 300)
    first, = objects()
    assert first['type'] == 'polyPath' and len(first['vertices']) == 3
    shot('poly')
    drag((250, 225), (230, 155))
    assert len(objects()[0]['vertices']) == 4
    mouse.click(230, 155)
    mouse.click(266, 119)
    assert len(objects()[0]['vertices']) == 3
    press('tool:line')
    for p in [(680, 450), (860, 350), (1020, 450)]:
        page.touchscreen.tap(*p)
    page.touchscreen.tap(1056, 414)
    assert len(objects()) == 2
    key("Control+z")
    assert len(objects()) == 1
    key("Control+y")
    print('PASS polyline double click, add/remove vertex, touch checkmark, undo/redo')

    key('Control+t')
    for slot, kind, y in [('line','arc',170), ('line','semi',400), ('line','free',530), ('arrow','arcArrow',210)]:
        if kind == 'arcArrow':
            press('more')
            find('#shapeSearch').fill('弧形箭头连接符')
            press('tool:arcArrow','#shapeLibrary')
        else:
            choose(slot, kind)
        x = 760 if kind == 'arcArrow' else 130
        drag((x, y), (x + 320, y))
        assert objects()[-1]['trace']['kind'] == kind
        if kind == 'arc':
            drag((290, 104), (290, 10))
            assert abs(objects()[0]['trace']['sweep']) == 180
        if kind == 'semi':
            press('lineStyle', '#quickBar')
            pick('[data-side="1"]')
            pick('[data-close]')
            assert objects()[-1]['trace']['sweep'] == -180
    shot('arcs')
    print('PASS circular arc drag, half-circle flip, editable free curve, arc arrow')

    key('Control+t')
    for kind, x, y in [('fnQuadratic',110,120), ('fnSin',650,120), ('fnReciprocal',110,370)]:
        choose('line', kind)
        drag((x,y), (x+400,y+210))
        before = objects()[-1]
        assert before['type'] == kind and before['quickCurve'] and not before['plot']['axes']
        if kind == 'fnQuadratic':
            drag((310,225),(350,200))
            assert objects()[-1]['plot']['h'] != before['plot']['h']
            key('Control+z')
            key('v')
            mouse.click(310,225)
        press('lineMath','#quickBar')
        panel = find('.line-math')
        if kind == 'fnQuadratic':
            panel.locator('[data-flip]').tap()
            panel.locator('[data-span=right]').tap()
        elif kind == 'fnSin':
            panel.locator('[data-span=half]').tap()
            panel.locator('[data-span=quarter]').tap()
            shot('math')
        else:
            panel.locator('[data-curve=fnHyperbola]').tap()
            panel.locator('[data-span=left]').tap()
        panel.locator('[data-close]').tap()
    q, s, h = objects()
    assert q['plot']['a'] < 0 and q['plot']['start'] == q['plot']['h']
    plot = s['plot']
    assert math.isclose((plot['end']-plot['start'])*plot['w'],math.pi/2)
    assert h['type']=='fnHyperbola' and h['plot']['end'] == h['plot']['h']
    print('PASS quick curves, vertex drag, signed branch and quarter cycle')

    # Switching back to the line button recalls the hyperbola, not the last arrow.
    key('Control+t')
    choose('line', 'poly')
    mouse.click(135, 440)
    mouse.click(310, 310)
    press('pages')
    key('Escape')
    mouse.click(510, 420)
    pending, = objects()
    assert len(pending['vertices']) == 3
    print('PASS opening the page list preserves pending vertices, save commits the path')

    choose('line', 'arc')
    drag((240, 280), (560, 280))
    before = objects()
    touch('Start', (400, 214))
    touch('Move', (400, 120))
    touch('Start', (400, 120), (760, 370))
    touch('End')
    assert objects() == before
    key('Control+z')
    assert objects() == [pending]
    key('Control+y')
    assert objects() == before
    print('PASS second finger cancels live arc adjustment without another undo entry')

    key('Control+t')
    key('r')
    drag((130, 180), (260, 310))
    key('r')
    drag((640, 180), (770, 310))
    choose('line', 'line')
    drag((260, 245), (640, 245))
    linked = objects()[-1]
    assert linked['startLink']['site'] == 'e' and linked['endLink']['site'] == 'w'
    press('lineStyle', '#quickBar')
    pick('[data-kind=double]')
    pick('[data-close]')
    changed = objects()[-1]
    assert changed['heads'] == 2 and changed['dash'] == 'dashdot'
    for field in ['x', 'y', 'w', 'h', 'angle', 'startLink', 'endLink']:
        assert linked[field] == changed[field]
    print('PASS endpoint links survive conversion to a double arrow')
    original = save()
    png = export()
    find('#file').set_input_files({'name':'test.qinghui','mimeType':'application/json','buffer':json.dumps(original).encode()})
    find('dialog .primary').click()
    expect(find('dialog')).to_be_hidden()
    assert save() == original
    assert export().tobytes() == png.tobytes()
    print('PASS project round trip across six pages and identical PNG')

    # The old selection frame was [200,400]. A=2.5 must paint all four
    # extrema outside it and keep the middle line at its original y=300.
    def blue(x, y, w, h):
        clip = page.screenshot(clip=dict(x=x, y=y, width=w, height=h))
        pixels = Image.open(io.BytesIO(clip)).convert('RGB')
        return sum(count for count, (r,g,b) in pixels.getcolors(w*h)
                   if b > 165 and b > r * 1.6 and g > r * 1.5)

    def alpha(x, y, w, h):
        return export().getchannel('A').crop((x, y, x+w, y+h)).getbbox()

    def reopen(doc):
        find('#file').set_input_files({'name':'curves.qinghui','mimeType':'application/json','buffer':json.dumps(doc).encode()})
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()

    key('Control+t')
    choose('line', 'fnSin')
    pick('[data-stroke=auto]')
    pick('[data-dash=solid]')
    drag((160,200), (640,400))
    original = objects()[-1]
    mouse.move(340,220)
    mouse.down()
    mouse.move(340,100,steps=8)
    shot('sine-live')
    assert blue(360,294,60,12) > 20
    mouse.up()
    shot('sine-expanded')
    assert blue(360,294,60,12) == 0
    enlarged = objects()[-1]
    assert enlarged['plot']['a'] == 2.5 and enlarged['h'] > 400 and enlarged['y'] < 100
    assert not enlarged['plot'].get('features')
    wave = export()
    channel = wave.getchannel('A')
    for x,y in [(220,500),(340,100),(460,500),(580,100)]:
        assert channel.crop((x-4,y-4,x+4,y+4)).getbbox()
    assert all(channel.crop((x,80,x+1,520)).getbbox() for x in range(160,640))
    assert not channel.crop((354,294,390,306)).getbbox()
    key('Control+z')
    assert objects()[-1] == original
    key('Control+y')
    key('v')
    mouse.click(100,100)
    mouse.click(340,100)
    press('lineMath','#quickBar')
    panel.locator('[data-guide=features]').tap()
    shot('sine-menu')
    panel.locator('[data-close]').tap()
    assert objects()[-1]['plot']['features']
    assert alpha(354,294,36,12)
    key('Control+z')
    assert export().tobytes() == wave.tobytes()
    print('PASS expanded sine outside old frame, hit, all four extrema, live vs persistent guides and undo')

    legacy = save()
    legacy['boards'][-1]['objects'][-1] = original
    original['plot']['a'] = 2.5
    reopen(legacy)
    assert objects()[-1] == enlarged
    assert export().tobytes() == wave.tobytes()
    print('PASS 1.3.0 clipped sine restored at the same scale on open')

    key('Control+t')
    choose('line', 'fnReciprocal')
    drag((140,150),(620,450))
    mouse.move(380,300)
    mouse.down()
    mouse.move(440,250,steps=6)
    shot('pole-live')
    assert blue(435,165,10,54) > 15
    mouse.up()
    assert not alpha(435,165,10,54)
    press('lineMath','#quickBar')
    panel.locator('[data-guide=asymptotes]').tap()
    panel.locator('[data-close]').tap()
    assert alpha(435,165,10,54)
    press('lineMath','#quickBar')
    panel.locator('[data-curve=fnHyperbola]').tap()
    shot('conic-menu')
    panel.locator('[data-close]').tap()
    assert objects()[-1]['plot']['asymptotes']
    assert alpha(495,206,12,12)
    assert not alpha(435,165,10,54)
    print('PASS temporary asymptotes, shifted pole and independent oblique asymptotes')
    choose('line','arc')
    drag((740,190),(1060,190))
    assert not alpha(895,345,10,10)
    press('toggle:showCenter','#quickBar')
    assert alpha(895,345,10,10)
    shot('center')
    original = save()
    png = export()
    reopen(original)
    assert save() == original
    assert export().tobytes() == png.tobytes()
    print('PASS circle center and asymptotes persisted with identical PNG')

    key('Control+t')
    find('#dock [data-act="tool:select"]').tap()
    choose('line','fnSin')
    touch('Start',(125,390))
    touch('Move',(400,515))
    touch('End')
    active('select')
    # Emulate a touch stack that sends both pointer events but no click.
    page.evaluate('''() => document.addEventListener("click", e => e.stopImmediatePropagation(),
                     {once: true, capture: true})''')
    find('#dock [data-act="tool:pen"]').tap()
    active('pen')
    find('#dock [data-act="tool:arrow"]').tap()
    active('arrow')
    expect(menu).to_be_hidden()
    touch('Start',(120,230))
    touch('Move',(400,230))
    touch('End')
    active('select')
    page.touchscreen.tap(75,80)
    active('pen')
    assert [o['type'] for o in objects()] == ['fnSin','arrow']
    print('PASS rapid tool switch after touch drawing, missing click and no duplicate menu')


if __name__ == '__main__':
    with sync_playwright() as playwright, launch(playwright) as browser:
        page = browser.new_page(viewport={'width':1280,'height':720},has_touch=True,reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        try:
            exercise(page)
        finally:
            if os.getenv("QINGHUI_LINE_SHOTS"):
                page.screenshot(path=Path(os.environ['QINGHUI_LINE_SHOTS']) / 'check-last.png')
            assert not errors, errors
