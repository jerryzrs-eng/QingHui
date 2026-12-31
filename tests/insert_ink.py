"""Automatic selection and high-DPI live ink in the bundled editor."""
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(8000)
    page.goto(URL)
    q, mouse, key = page.locator, page.mouse, page.keyboard.press
    expect(q('#dock')).to_be_visible()

    def click(action, parent='#dock'):
        q(f'{parent} [data-act="{action}"]').click()

    def active(name):
        expect(q(f'#dock [data-act="tool:{name}"]')).to_have_attribute('aria-pressed','true')

    def drag(x,y,u,v):
        mouse.move(x,y)
        mouse.down()
        mouse.move(u,v,steps=6)
        mouse.up()

    def objects():
        return save(page)['boards'][0]['objects']

    click('tool:select')
    click('tool:shapes:curves')
    click('tool:fnSin','#shapeLibrary')
    drag(130,160,450,300)
    active('select')
    drag(550,400,735,420)
    assert [o['type'] for o in objects()]==['fnSin','pen'], 'selection swallowed the annotation'
    active('pen')
    for name in ['fnSin','arrow']:
        if name=='arrow':
            click('tool:arrow')
        else:
            click('tool:shapes:curves')
            click('tool:fnSin','#shapeLibrary')
        drag(145,175,460,305)
        active('select')
        repeat=q('#quickBar [data-act=repeatInsert]')
        repeat.tap()
        expect(repeat).to_have_attribute('aria-pressed','true')
        drag(580,315,930,460)
        assert [o['type'] for o in objects()[-2:]]==[name,name]
        repeat.tap()
        y = 540 if name=='fnSin' else 600
        drag(50,y,300,y+10)
        active('pen')
        assert objects()[-1]['type']=='pen'
    key('Control+a')
    key('Delete')
    assert not objects()
    key('p')
    print('PASS repeat and return to ink after insertion from selection')

    key('r')
    drag(160,200,410,380)
    active('select')
    first, = objects()
    drag(270,285,330,330)
    moved, = objects()
    assert moved['x']==first['x']+60 and moved['y']==first['y']+45
    active('select')
    session = page.context.new_cdp_session(page)
    def touch(event,*contacts):
        session.send('Input.dispatchTouchEvent',dict(type='touch'+event,
            touchPoints=[dict(id=i,x=x,y=y) for i,(x,y) in enumerate(contacts,1)]))

    touch('Start',(650,100))
    touch('Move',(750,140))
    touch('Start',(750,140),(920,240))
    touch('End')
    active('select')
    expect(q('#quickBar')).to_be_visible()
    assert objects()==[moved]
    page.touchscreen.tap(800,160)
    active('pen')
    assert objects()==[moved]
    print('PASS move inserted object, tap outside leaves no ink')

    key('r')
    mouse.click(850,330)
    active('select')
    mouse.click(220,320)
    active('select')
    drag(70,530,270,570)
    active('pen')
    a,b,c = objects()
    assert a==moved and b['type']=='rect'
    assert c['type']=='pen' and (c['x'],c['y'],c['w'],c['h'])==(70,530,200,40)
    click('tool:arrow')
    click('tool:arrow')
    q('.line-menu [data-pin]').click()
    drag(110,110,250,110)
    active('select')
    drag(620,490,880,490)
    active('select')
    assert [o['type'] for o in objects()[-2:]]==['arrow','arrow']
    mouse.click(750,150)
    active('arrow')
    assert len(objects())==5
    print('PASS pick existing object, resume from contact and pinned arrows')

    click('tool:pen')
    click('tool:pen')
    expect(q('#menu [data-act="inkLevel:balanced"]')).to_have_attribute('aria-pressed','true')
    click('inkLevel:fast','#menu')
    for level,density in [('fast',1.25),('stable',2),('balanced',1.75)]:
        if level!='fast':
            click('boardMenu')
            click('boardSetup','#menu')
            click('inkLevel:'+level,'#panel')
            key('Escape')
        page.reload()
        expect(q('#dock')).to_be_visible()
        click('tool:pen')
        expect(q('#menu [data-act="inkLevel:'+level+'"]')).to_have_attribute('aria-pressed','true')
        key('Escape')
        mouse.move(320,525)
        mouse.down()
        mouse.move(680,580,steps=8)
        preview = q('#inkLayer')
        expect(preview).to_be_visible()
        assert preview.evaluate('e=>[e.width,e.height]')==[1160*density,720*density]
        assert q('#surface').evaluate('e=>[e.width,e.height]')==[3480,2160]
        assert preview.evaluate("""e => {
            const c = e.getContext('2d'), d = e.width/1160
            return c.getImageData(500*d,552*d,1,1).data[3] > 0
        }""")
        mouse.up()
        expect(preview).to_be_hidden()
        assert q('#surface').evaluate("e=>e.getContext('2d').getImageData(1500,1656,1,1).data[3]>0")
        last = objects()[-1]
        assert (last['x'],last['y'],last['w'],last['h'])==(320,525,360,55)
    print('PASS 300% display, live preview density, full-resolution ink and local level preference')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width':1160,'height':720},has_touch=True,device_scale_factor=3)
        errors = []
        page.on('pageerror',lambda e:errors.append(e.stack))
        exercise(page)
        assert not errors, errors
