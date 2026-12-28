"""End-to-end classroom scenarios on the bundled whiteboard. No internal app hooks."""
import io
import os
import json
import math
from pathlib import Path
from uuid import uuid4
from PIL import Image
from playwright.sync_api import sync_playwright, expect
from browser import launch

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"
SHOTS = os.getenv("QINGHUI_MECH_SHOTS")

def screen(page, name):
    if SHOTS:
        page.screenshot(path=Path(SHOTS) / (name + '.png'))

def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(5500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    dock, bar, panel = find('#dock'), find('#quickBar'), find('.model-panel')
    expect(dock).to_be_visible()

    def data(action):
        with page.expect_download() as event:
            action()
        value = event.value.path().read_bytes()
        event.value.delete()
        return value

    def save():
        return json.loads(data(lambda: key('Control+s')))

    def objects():
        return save()['boards'][0]['objects']

    original = save()

    def model(t, x, y, w, h, **kwargs):
        return dict(id=str(uuid4()), type=t, x=x, y=y, w=w, h=h, angle=0, opacity=100, fill='none',
                    stroke='#ecf4ff', sw=3, dash='solid', groups=[], **kwargs)

    def load(items):
        doc = dict(original, boards=[dict(original['boards'][0], objects=items)])
        find('#file').set_input_files({'name':'mechanics.qinghui','mimeType':'application/json',
                                       'buffer':json.dumps(doc).encode()})
        find('dialog .primary').click()
        expect(find('dialog .primary')).to_be_hidden()
        key('v')

    def drag(start, end, limit=False):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end,steps=8)
        if limit:
            expect(find('#angleBadge')).to_contain_text('限位')
        mouse.up()

    def open_panel():
        bar.locator('[data-act="modelPanel"]').tap()
        expect(panel).to_be_visible()

    def close_panel():
        panel.locator('[data-close]').tap()
        expect(panel).to_be_hidden()

    def tab(name):
        panel.locator(f'[data-tab="{name}"]').tap()

    def tap(item):
        panel.locator(f'[data-model="{item}"]').tap()

    def exact(item,n):
        panel.locator(f'[data-number="{item}"]').tap()
        entry = panel.locator(f'[data-exact="{item}"]')
        entry.fill(str(n))
        entry.press('Enter')

    def png():
        key('Control+e')
        page.check('#alpha')
        return Image.open(io.BytesIO(data(find('dialog .primary').click))).convert('RGBA')

    dock.locator('[data-act=more]').tap()
    find('#shapeSearch').fill('斜面')
    for name in ['phyRamp','phyRampBlock']:
        expect(find(f'#shapeLibrary [data-act="tool:{name}"]')).to_be_visible()
    find('#shapeLibrary [data-act="tool:phyRampBlock"]').tap()
    mouse.click(550,400)
    expect(bar).to_be_visible()
    a, = objects()
    assert a['type']=='phyRampBlock'
    foot = a['x'],a['y']+a['h']
    apex = a['x']+a['w'],a['y']
    drag(apex,(foot[0]+295,foot[1]-295))
    b, = objects()
    assert b['physics']=={**a['physics'],'tilt':45},b
    key('Control+z')
    assert objects()==[a]
    key('Control+y')
    assert objects()==[b]
    key('v')
    mouse.click(508,325)
    open_panel()
    tab('显示')
    for field in ['showGravity','showNormal','showParallel','showAngle','showSupport','showFriction']:
        tap(field)
    tab('受力')
    tap('downhill')
    screen(page,'ramp-panel')
    close_panel()
    c, = objects()
    assert c['physics']['downhill'] and c['physics']['position']==54
    screen(page,'ramp')
    export = png()
    load([c])
    assert objects()==[c]
    assert export.tobytes()==png().tobytes()
    print('PASS library, slope drag, snap, undo/redo, force overlays and PNG equality after reopening')

    # The independent force tool binds to the real block, not the center
    # of the old reference box. Its arrow must follow after changing slope.
    load([b])
    dock.locator('[data-act=more]').tap()
    find('#menu [data-act="tool:force"]').tap()
    drag((509,325),(509,540))
    ramp, gravity = objects()
    assert gravity['startLink']==dict(id=ramp['id'],site='center')
    key('v')
    mouse.click(572,450)
    open_panel()
    exact('tilt',30)
    close_panel()
    newer, force = objects()
    expected_x = foot[0]+420*(.54*math.cos(math.pi/6)-.21*.31*.5)
    expected_y = foot[1]-420*(.54*.5+.21*.31*math.cos(math.pi/6))
    assert abs(force['x']-expected_x)<.02 and abs(force['y']-expected_y)<.02,force
    assert force['w']==gravity['w'] and force['h']==gravity['h']
    key('Control+z')
    assert objects()==[ramp,gravity]
    print('PASS force analysis tool tracks the moving block through a slope adjustment')

    left = model('rect',120,288,70,124,locked=True)
    block = model('phyBlock',820,300,155,100)
    spring = model('phySpring',320,312.5,285,75)
    load([left,spring,block])
    mouse.click(340,350)
    drag((320,350),(190,350))
    drag((605,350),(820,350))
    items = objects()
    s = items[1]
    assert s['startLink']==dict(id=left['id'],site='e') and s['endLink']==dict(id=block['id'],site='w'),s
    drag((820,350),(720,300))
    assert objects()==items
    drag((226,350),(226,420))
    assert objects()==items
    open_panel()
    expect(panel.locator('[data-model=length]')).to_be_disabled()
    exact('rest',140)
    exact('diameter',23)
    panel.locator('[data-row=coils] [data-step="1"]').tap()
    tab('显示')
    tap('showGhost')
    tap('showDelta')
    screen(page,'spring-panel')
    close_panel()
    a = objects()
    assert a[0]==left and a[2]==block and a[1]['coils']==8
    for k in ['ax','ay','bx','by']:
        assert a[1]['physics'][k]==s['physics'][k]
    key('Escape')
    for x in [589,475]:
        drag((block['x']+140,350),(x+140,350))
        block = objects()[2]
        current = objects()[1]
        assert abs(block['x']-x)<1,block
        assert abs(current['x']+current['physics']['bx']*current['w']/100-x)<1
        assert current['physics']['diameter']==23 and current['coils']==8 and current['physics']['rest']==140
        assert current['endLink']==s['endLink']
    updated = objects()
    load(updated)
    assert objects()==updated
    mouse.click(204,350)
    screen(page,'spring-linked')
    open_panel()
    tap('endLink')
    close_panel()
    assert 'endLink' not in objects()[1]
    key('Control+z')
    assert objects()==updated
    print('PASS fixed wall and moving block, connected spring, rest length, compression, unlink and undo')

    # A force that sits on the spring must update after the spring, regardless
    # of layer order. Use a real moving target rather than editing the spring.
    attached = model('arrow',332.5,350,70,96,force='F_T',startLink=dict(id=updated[1]['id'],site='center'))
    load([attached,*updated])
    initial = objects()
    drag((615,350),(715,350))
    result = objects()
    assert abs(result[0]['x']-382.5)<1 and result[0]['startLink']==attached['startLink'],result[0]
    assert result[0]['w']==70 and result[0]['h']==96 and result[0]['force']=='F_T'
    assert result[2]['startLink']==s['startLink'] and result[2]['endLink']==s['endLink']
    key('Control+z')
    assert objects()==initial
    print('PASS force attached to the midpoint of a spring follows the block and restores in one undo')

    load([model('phyLever',300,310,400,100,physics=dict(showF1=True,showF2=True,showArms=True,
               showValues=True,pivot=40,at1=10,dir1=90,size1=22))])
    mouse.click(510,310)
    drag((460,310),(501,310))
    lever, = objects()
    assert lever['physics']['pivot']==50,lever
    drag((340,222),(420,310))
    changed, = objects()
    assert changed['physics']['at1']==10 and changed['physics']['dir1']==0,changed
    screen(page,'lever-zero')
    open_panel()
    tab('动力')
    exact('dir1',-30)
    close_panel()
    screen(page,'lever')
    key('Escape')
    assert png().getchannel('A').getbbox()
    print('PASS fulcrum midpoint, force tip drag, zero lever arm and numeric direction')

    # A locked force stays immobile when its attached fulcrum is previewed.
    # Cancelling the slider must restore the binding as well as the geometry.
    locked = model('arrow',500,310,100,100,force='G',locked=True,
                   startLink=dict(id=changed['id'],site='center'))
    load([changed,locked])
    baseline = objects()
    mouse.click(580,310)
    open_panel()
    panel.locator('[data-model=pivot]').evaluate('''el => {
        el.value = 63
        el.dispatchEvent(new Event('input',{bubbles:true}))
        el.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true}))
    }''')
    close_panel()
    assert objects()==baseline
    print('PASS cancelled slider restores the attachment of a locked arrow')

    for mobile in (False,True):
        name='phyMovingPulley' if mobile else 'phyPulley'
        load([model(name,430,240,192,246)])
        mouse.click(526,240+(48 if mobile else 54)*2.46)
        open_panel()
        tap('fixedLength')
        expect(panel.locator('[data-model=exit]')).to_be_disabled()
        tab('显示')
        tap('showRope')
        tap('showTangent')
        close_panel()
        before, = objects()
        x,y=526+32*2.46,240 if mobile else 486
        drag((x,y),(x,y-60))
        obj, = objects()
        a,b=before['physics'],obj['physics']
        assert b['fixedLength']
        assert abs(b['left']+b['right']-a['left']-a['right'])<1e-5
        assert abs((b['left']-a['left'])*2.46-(-30 if mobile else 60))<1, b
        screen(page,name)
        drag((x,y-60),(x,25),limit=True)
        final, = objects()
        assert abs(min(final['physics']['left'],final['physics']['right'])-5)<1e-6
        key('Control+z')
        assert objects()==[obj]
        mouse.click(526,240+(b['left'] if mobile else 54)*2.46)
        open_panel()
        tap('fixedLength')
        exact('exit',37)
        close_panel()
        assert objects()[0]['physics']['exit']==37
        key('Control+z')
        key('Control+z')
        assert objects()==[obj]
        load([obj])
        assert objects()==[obj]
    print('PASS single pulley constraints, stops, hints, free angle, undo and reload')

    # A second contact must cancel not only the motion but also the follower
    # wire's preview. The next drag reaches the stroke limit with its link intact.
    pulley = model('phyMovingPulley',430,240,192,246,physics=dict(fixedLength=True))
    wire = model('line',604.72,240,150,20,startLink=dict(id=pulley['id'],site='ne'))
    load([wire,pulley])
    mouse.click(526,358)
    baseline = objects()
    session = page.context.new_cdp_session(page)
    def touch(evt,*points):
        session.send('Input.dispatchTouchEvent',dict(type='touch'+evt,touchPoints=[
            dict(id=i,x=x,y=y) for i,(x,y) in enumerate(points,1)]))
    start, target = (605,240), (605,170)
    touch('Start',start)
    touch('Move',target)
    expect(find('#angleBadge')).to_contain_text('自由段')
    touch('Start',target,(810,420))
    touch('End')
    assert objects()==baseline
    touch('Start',start)
    touch('Move',(605,4))
    expect(find('#angleBadge')).to_contain_text('限位')
    touch('End')
    connected, changed = objects()
    assert connected['startLink']==wire['startLink']
    assert changed['physics']['left']==5
    assert abs(connected['y']-(240+(5-91)*2.46))<.02,connected
    key('Control+z')
    assert objects()==baseline
    print('PASS two-finger takeover, constrained touch drag, live connection at limit and undo')

if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width':1360,'height':820},has_touch=True,reduced_motion='reduce')
        errors = []
        page.on('pageerror',lambda e:errors.append(e.stack))
        try:
            exercise(page)
        finally:
            screen(page,'mechanics-last')
            assert not errors,errors
