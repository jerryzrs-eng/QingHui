import json
from playwright.sync_api import sync_playwright,expect
from browser import launch
from long_class import INDEX, URL, save
with sync_playwright() as pw, launch(pw) as browser:
    page=browser.new_page(viewport={'width':1280,'height':720},has_touch=True,device_scale_factor=1.5,reduced_motion='reduce')
    errors=[]
    page.on('pageerror',lambda e:errors.append(e.stack))
    page.route(URL,lambda r:r.fulfill(path=INDEX,content_type='text/html'))
    page.set_default_timeout(7500)
    page.goto(URL)
    q=page.locator
    key=page.keyboard.press
    def act(a,root='#dock'):q(root+' [data-act="'+a+'"]').click()
    def panel(a):q('[data-lab="'+a+'"]').click()
    def fit(a):q('[data-fit="'+a+'"]').click()
    def drag(x,y,u,v):
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(u,v,steps=8)
        page.mouse.up()
    def menu(a):
        act('lab:fit','#quickBar')
        act('lab:'+a,'#menu')
    def new():
        act('tool:shapes:curves')
        act('lab:new','#shapeLibrary')
    def obj():
        data=save(page)
        return next(b for b in data['boards'] if b['id']==data['active'])['objects'][0]
    def paste(s):
        panel('paste')
        q('#labPaste').fill(s)
        panel('pasteApply')
    new()
    paste("t/s\tv/(m/s)\n0\t0.2\n1\t2.1\n2\t4.3\n3\t6.1")
    fit('inverse')
    expect(q('[data-lab=apply]')).to_be_disabled()
    expect(q('.lab-status')).to_contain_text('横坐标')
    fit('sine')
    expect(q('.lab-status')).to_contain_text('5')
    fit('none')
    panel('apply')
    p=obj()['plot']
    assert p['yLabel']=='v/(m/s)' and p['lab']['kind']=='none'
    menu('line')
    menu('equation')
    menu('connect')
    data=obj()['plot']['lab']
    assert data['kind']=='line' and data['connect'] and data['equation']
    menu('manual')
    session=page.context.new_cdp_session(page)
    def touch(event,*points):
        session.send('Input.dispatchTouchEvent',dict(type='touch'+event,
            touchPoints=[dict(id=i,x=x,y=y) for i,(x,y) in enumerate(points,1)]))
    touch('Start',(376,450))
    touch('Move',(563,360))
    touch('Start',(563,360),(611,442))
    touch('End')
    expect(q('#labHint')).to_be_visible()
    key('Escape')
    assert obj()['plot']['lab']==data
    menu('manual')
    drag(376,450,800,198)
    o=obj()
    p=o['plot']
    assert p['lab']['kind']=='manual'
    x,y=p['lab']['manual'][1]
    u=o['x']+o['w']*(x-p['xMin'])/(p['xMax']-p['xMin'])
    v=o['y']+o['h']*(p['yMax']-y)/(p['yMax']-p['yMin'])
    drag(u,v,u+32,v+78)
    assert obj()['plot']['lab']['manual'][1]!=[x,y]
    key('Control+z')
    assert obj()['plot']==p
    key('Control+y')
    doc=save(page)
    q('#file').set_input_files(dict(name='实验.qinghui',mimeType='application/json',buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert save(page)==doc
    key('Control+e')
    q('#format').select_option('png')
    with page.expect_download() as event:
        q('dialog .primary').click()
    assert event.value.path().read_bytes().startswith(b'\x89PNG')
    key('Control+a')
    act('lab:edit','#quickBar')
    panel('delete')
    panel('confirm')
    assert 'lab' not in obj()['plot']
    key('Control+z')
    assert obj()['plot']['lab']['kind']=='manual'
    key('F11')
    act('tool:shapes','nav')
    act('lab:new','#shapeLibrary')
    panel('example')
    fit('quadratic')
    panel('cancel')
    assert len(save(page)['boards'][0]['objects'])==1
    assert not errors,errors
    print('PASS experiment paste, fits, gesture takeover, handle edits, undo, reopen, PNG and editor')
