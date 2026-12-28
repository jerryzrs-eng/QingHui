"""Live whiteboard lessons. Drive only the public canvas, toolbar and files."""
import math
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(5200)
    page.goto(URL)
    find, key, mouse, tap = page.locator, page.keyboard.press, page.mouse, page.touchscreen.tap
    menu = find('#menu')
    session = page.context.new_cdp_session(page)
    expect(find('#dock')).to_be_visible()

    def click(action, scope='#quickBar'):
        find(f'{scope} [data-act="{action}"]').tap()

    def shot(name):
        if os.getenv('QH_SHOTS'):
            page.screenshot(path=Path(os.environ['QH_SHOTS'])/(name+'.png'))

    def touch(event, *points):
        session.send("Input.dispatchTouchEvent", dict(type='touch'+event,
            touchPoints=[dict(id=i, x=x, y=y) for i,(x,y) in enumerate(points,1)]))

    def drag(x,y,u,v):
        mouse.move(x,y)
        mouse.down()
        mouse.move(u,v,steps=9)
        mouse.up()

    def obj():
        data = save(page)
        return next(b for b in data['boards'] if b['id']==data['active'])['objects'][0]

    def entry():
        return obj()['plot']['curves'][0]

    def new(type_):
        click('tool:shapes:curves','#dock')
        click('tool:'+type_,'#shapeLibrary')
        drag(140,104,780,584)

    new('fnAxes')
    click('graph:points')
    tap(220,344)
    tap(380,184)
    key('Escape')
    assert not obj()['plot'].get('curves')
    click('graph:add')
    click('graph:points','#menu')
    tap(221,345)
    tap(381,183)
    tap(455,230)
    click('points:undo','#nodeDraft')
    touch('Start',(540,183))
    touch('Start',(540,183),(730,386))
    touch('End')
    expect(find('#nodeDraft span')).to_have_text('2')
    touch('Start',(540,260))
    touch('Move',(539,185))
    touch('End')
    tap(700,344)
    shot('draft160')
    click('points:finish','#nodeDraft')
    original = entry()
    assert original['type']=='fnPolyline'
    assert original['plot']['nodes']==[[-3,0],[-1,2],[1,2],[3,0]], original
    key('Control+z')
    assert not obj()['plot'].get('curves')
    key('Control+y')
    assert entry()==original
    print('PASS point-by-point drawing, tick snap, cancellation, touch takeover, local undo and one history step')

    tap(300,264)
    touch('Start',(380,184))
    touch('Move',(300,263))
    shot('movenode160')
    touch('End')
    moved = entry()
    assert moved['plot']['nodes']==[[-3,0],[-2,1],[1,2],[3,0]],moved
    touch('Start',(300,264))
    touch('Move',(375,315))
    touch('Start',(375,315),(455,430))
    touch('End')
    assert entry()==moved
    key('Control+z')
    assert entry()==original
    tap(300,264)
    tap(380,184)
    node = find('.node-panel')
    expect(node).to_be_visible()
    expect(node.locator('b')).to_have_text('2 / 4')
    node.locator('[data-axis=x]').fill('-1.25')
    key('Enter')
    node.locator('[data-node="y-"]').tap()
    node.locator('[data-node="insert"]').tap()
    expect(node.locator('b')).to_have_text('3 / 5')
    node.locator('[data-node=remove]').tap()
    node.locator('[data-end=leftEnd][data-style=open]').tap()
    node.locator('[data-end=rightEnd][data-style=none]').tap()
    node.locator('[data-node=readout]').tap()
    shot('pointpanel160')
    key('Escape')
    edited = entry()
    p = edited['plot']
    assert p['nodes'][1][0] == -1.25 and 1.8 < p['nodes'][1][1] < 2 and len(p['nodes'])==4, p
    assert p['leftEnd']=='open' and p['rightEnd']=='none' and p['readout']
    print('PASS node dragging, rollback, numeric edit, fine step, insertion, removal, endpoints and readouts')

    # Exact node fields use the axes, even when the child has a transform.
    tap(290,270)
    key('v')
    mouse.click(620,264)
    click('graph:manage')
    for name, value in [('x','0.5'),('sy','75')]:
        field = find(f'#panel [data-transform="{name}"]')
        field.fill(value)
        field.press('Enter')
    key('Tab')
    click('graph:adjust')
    for _ in range(3):
        if node.locator('b').inner_text() == '1 / 4':
            break
        node.locator('[data-node=prev]').click()
    expect(node.locator('[data-axis=x]')).to_have_value('-2.5')
    node.locator('[data-axis=y]').fill('1.5')
    key('Enter')
    key('Escape')
    assert entry()['plot']['nodes'][0]==[-3,2]
    print('PASS child translation and independent vertical scale preserve actual axis readings')

    key('Control+t')
    new('fnAxes')
    click('graph:add')
    click('graph:new:fnSin','#menu')
    key('Tab')
    key('v')
    mouse.click(460+126,264)
    click('graph:adjust')
    controls = find('.graph-panel')
    controls.locator('[data-toggle=reference]').tap()
    controls.locator('[data-toggle=readout]').tap()
    controls.locator('[data-end=leftEnd][data-style=open]').tap()
    controls.locator('[data-end=rightEnd][data-style=solid]').tap()
    controls.locator('[data-number=w]').tap()
    controls.locator('[data-exact=w]').fill('2')
    key('Enter')
    controls.locator('[data-phase="1"]').tap()
    slider = controls.locator('[data-coeff=a]')
    box = slider.bounding_box()
    sx,sy = box['x']+box['width']*.60,box['y']+box['height']/2
    target = box['x']+box['width']*.75
    mouse.move(sx,sy)
    mouse.down()
    mouse.move(target,sy,steps=8)
    shot('preview160')
    key('Escape')
    mouse.up()
    expect(controls).to_be_visible()
    expect(controls.locator('[data-number=a]')).to_have_text('1')
    touch('Start',(sx,sy))
    for fraction in (.25,.5,.75,1):
        touch('Move',(sx+(target-sx)*fraction,sy))
    touch('End')
    shot('sliders160')
    controls.locator('[data-close]').tap()
    changed = entry()['plot']
    assert changed['w']==2 and math.isclose(changed['p'],math.pi/2) and changed['a']>1,changed
    assert changed['readout'] and changed['leftEnd']=='open' and changed['rightEnd']=='solid'
    ref = changed['reference']['entry']['plot']
    assert ref['w']==ref['a']==1 and ref['p']==0
    key('Control+z')
    assert entry()['plot']==dict(changed,a=1)
    key('Control+y')
    assert entry()['plot']==changed
    print('PASS sine sliders via touch, cancellation, one-step undo, exact frequency, phase and baseline')

    key('Control+t')
    new('fnQuadratic')
    click('graph:adjust')
    controls.locator('[data-toggle=reference]').tap()
    controls.locator('[data-row=a] [data-step="1"]').tap()
    controls.locator('[data-toggle=readout]').tap()
    controls.locator('[data-close]').tap()
    p = obj()['plot']
    assert p['readout'] and p['a']>1 and p['reference']['entry']['plot']['a']==1
    click('graph:adjust')
    controls.locator('[data-toggle=reference]').tap()
    controls.locator('[data-reset]').tap()
    key('Escape')
    assert obj()['plot']['a']==1 and 'reference' not in obj()['plot']
    expect(find('#saved')).to_have_text('已自动保存')
    final = save(page)
    page.reload()
    expect(find('#dock')).to_be_visible()
    assert save(page)==final
    print('PASS standalone coefficients, comparison toggle, reset and draft restart')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width':1280,'height':720},has_touch=True,
                                device_scale_factor=1.5,reduced_motion='reduce')
        errors = []
        page.on('pageerror',lambda e:errors.append(e.stack))
        try:
            exercise(page)
        finally:
            if os.getenv('QH_SHOTS'):
                page.screenshot(path=Path(os.environ['QH_SHOTS'])/'last160.png',scale='css')
            assert not errors,errors
