"""Build free vector diagrams and auxiliary lines using the real whiteboard UI."""
import os
from pathlib import Path
from math import cos, sin, radians, hypot, dist
from browser import launch
from long_class import INDEX, URL, save
from playwright.sync_api import expect, sync_playwright


def vector(o):
    a = radians(o['angle'])
    x = (o['w'] if o['w'] > .01 else 0) * (-1 if o.get('flipX') else 1)
    y = (o['h'] if o['h'] > .01 else 0) * (-1 if bool(o.get('flipY')) != bool(o.get('flipX')) else 1)
    return (x*cos(a)-y*sin(a),x*sin(a)+y*cos(a))


def midpoint(o):
    return o['x']+o['w']/2, o['y']+o['h']/2


def exercise(page):
    page.route(URL,lambda r:r.fulfill(path=INDEX,content_type='text/html'))
    page.set_default_timeout(5200)
    page.goto(URL)
    find, key, mouse, tap = page.locator, page.keyboard.press, page.mouse, page.touchscreen.tap
    cdp = page.context.new_cdp_session(page)
    menu, pick = find('.diagram-panel'), find('#geometryPick')
    expect(find('#dock')).to_be_visible()

    def objects():
        data=save(page)
        return next(b for b in data['boards'] if data['active']==b['id'])['objects']

    def shot(name):
        if os.getenv('QH_SHOTS'):
            page.screenshot(path=Path(os.environ['QH_SHOTS'])/(name+'.png'),scale='css')

    def touch(event,*points):
        cdp.send('Input.dispatchTouchEvent',dict(type='touch'+event,
            touchPoints=[dict(x=x,y=y,id=i) for i,(x,y) in enumerate(points,1)]))

    def drag(start,end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end,steps=9)
        mouse.up()

    def button(act,scope='#quickBar'):
        find(f'{scope} [data-act="{act}"]').tap()

    def option(name):
        menu.locator(f'[data-diagram="{name}"]').tap()

    def open_tools():
        button('diagram')
        expect(menu).to_be_visible()

    key('l')
    drag((180,510),(780,510))
    key('a')
    drag((250,420),(490,240))
    open_tools()
    menu.locator('[data-label=v_0]').tap()
    shot('mark170')
    option('projection')
    expect(pick).to_be_visible()
    tap(1120,290)
    expect(pick).to_be_visible()
    touch('Start',(450,510))
    touch('Start',(450,510),(600,520))
    touch('End')
    key('Escape')
    line,arrow=objects()
    assert arrow['vector']==dict(name='v_0',over=True) and 'analysis' not in arrow
    open_tools()
    option('projection')
    tap(460,510)
    expect(pick).to_be_hidden()
    open_tools()
    option('angle')
    option('over')
    menu.locator('input').fill(' A\tB ')
    key('Enter')
    option('guides')
    option('labels')
    option('close')
    arrow=objects()[1]
    assert arrow['vector']==dict(name='AB',over=False)
    props=arrow['analysis']
    assert props['projection'] and props['angle'] and not props['guides'] and not props['labels']
    assert props['ref']==line['id'] and abs(props['dx']-600)<.1 and abs(props['dy'])<.1
    open_tools()
    option('resolve')
    option('reference')
    button('geometry:horizontal','#geometryPick')
    a=objects()[1]['analysis']
    assert a['resolve'] and not a['projection'] and a['ref'] is None and a['angle']
    key('Control+z')
    assert objects()[1]['analysis']['ref']==line['id']
    print('PASS label, subscript, projection, decomposition, references, angle, guide toggles and touch cancellation')

    key('Control+t')
    button('more','#dock')
    button('tool:force','#shapeLibrary')
    drag((320,465),(640,465))
    drag((320,465),(320,225))
    open_tools()
    option('sum')
    tap(510,465)
    active=find('#dock [data-act=more]')
    expect(active).to_have_attribute('aria-pressed','true')
    first,second=objects()
    assert second['analysis']['sum'] and second['analysis']['ref']==first['id']
    assert abs(hypot(second['analysis']['dx'],vector(second)[1])-400)<.05
    open_tools()
    option('angle')
    option('close')
    key('v')
    tap(520,465)
    before=objects()
    drag((640,465),(710,400))
    updated=objects()
    assert dist(vector(updated[0]),[updated[1]['analysis']['dx'],updated[1]['analysis']['dy']])<.01
    assert updated[1]['analysis']['angle'] and updated[0]!=before[0]
    key('Control+z')
    assert objects()==before
    key('Control+y')
    assert objects()==updated
    print('PASS common origin, live resultant, change the second force, continuous force tool, undo and redo')

    key('Control+t')
    button('more','#dock')
    button('tool:force','#shapeLibrary')
    drag((300,440),(570,250))
    button('toggle:components')
    open_tools()
    option('angle')
    button('geometry:horizontal','#geometryPick')
    button('toggle:components')
    force=objects()[0]
    assert force['analysis']['angle'] and not force['analysis']['resolve'] and not force.get('components')
    expect(find('#quickBar [data-act="toggle:components"]')).to_have_attribute('aria-pressed','false')
    print('PASS a single tap hides legacy components while retaining the new angle')

    key('Control+t')
    key('l')
    drag((150,460),(750,460))
    key('v')
    tap(330,460)
    open_tools()
    option('parallel')
    tap(400,240)
    ref,parallel=objects()
    assert parallel['construction']==dict(kind='parallel',ref=ref['id'])
    assert dist(midpoint(parallel),(400,240))<.01
    tap(330,460)
    open_tools()
    option('perpendicular')
    tap(400,240)
    ref,parallel,normal=objects()
    assert normal['construction']['ref']==ref['id'] and normal['analysis']['angle']
    assert dist(midpoint(normal),(400,240))<.02
    tap(650,460)
    drag((750,460),(750,360))
    after=objects()
    assert after[0]!=ref
    x,y=vector(after[0])
    a,b=vector(after[1])
    u,v=vector(after[2])
    assert abs(x*b-y*a)<.01 and abs(x*u+y*v)<.01
    assert all(dist(midpoint(o),(400,240))<.02 for o in after[1:])
    key('Control+z')
    assert objects()==[ref,parallel,normal]
    tap(280,240)
    open_tools()
    option('free')
    option('close')
    assert 'construction' not in objects()[1]
    print('PASS two lines through one point, rotate reference, preserve lengths and center, remove constraint')

    key('Control+t')
    key('a')
    drag((210,410),(390,230))
    key('a')
    drag((600,405),(810,405))
    key('v')
    mouse.click(300,320)
    page.keyboard.down('Shift')
    mouse.click(690,405)
    page.keyboard.up('Shift')
    open_tools()
    option('sum')
    option('angle')
    option('close')
    assert not pick.is_visible()
    one,two=objects()
    assert one['analysis']['sum'] and one['analysis']['angle'] and one['analysis']['ref']==two['id']
    assert abs(one['analysis']['ox']-390)<.1 and abs(one['analysis']['oy']+5)<.1,one
    expect(find('#saved')).to_have_text('已自动保存')
    final=save(page)
    page.reload()
    expect(find('#dock')).to_be_visible()
    assert save(page)==final
    print('PASS multi-selection, translated vectors and draft recovery')


if __name__=='__main__':
    with sync_playwright() as pw,launch(pw) as browser:
        page=browser.new_page(viewport={'width':1280,'height':720},has_touch=True,
                              device_scale_factor=1.5,reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        try:
            exercise(page)
        finally:
            if os.getenv('QH_SHOTS'):
                page.screenshot(path=Path(os.environ['QH_SHOTS'])/'last170.png',scale='css')
            assert not errors,errors
