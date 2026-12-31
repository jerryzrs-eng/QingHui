"""Regression for the classroom sine screenshot, using real controls and exported pixels."""
import io
import json
import math
from copy import deepcopy
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import URL, INDEX, save


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(12000)
    page.goto(URL)
    q, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(q('#dock')).to_be_visible()

    def act(name, root='#quickBar'):
        q(f'{root} [data-act="{name}"]').tap()

    def drag(x,y,u,v):
        mouse.move(x,y)
        mouse.down()
        mouse.move(u,v,steps=6)
        mouse.up()

    def create(kind):
        act('tool:shapes:curves','#dock')
        act('tool:'+kind,'#shapeLibrary')
        drag(135,220,693,399)

    def exact(field,value):
        q(f'#menu [data-number={field}]').tap()
        q(f'#menu [data-exact={field}]').fill(str(value))
        key('Enter')

    def inspect(field,value):
        el=q(f'#panel [data-plot={field}]')
        el.fill(str(value))
        el.press('Enter')

    def load(doc):
        q('#file').set_input_files({'name':'旧波形.qinghui','mimeType':'application/json',
                                    'buffer':json.dumps(doc).encode()})
        q('dialog .primary').click()
        expect(q('dialog')).to_be_hidden()

    def obj():
        return save(page)['boards'][-1]['objects'][0]

    def check_pixels():
        key('Control+e')
        q('#format').select_option('png')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as ev:
            q('dialog .primary').click()
        alpha=Image.open(io.BytesIO(ev.value.path().read_bytes())).convert('RGBA').getchannel('A')
        assert alpha.size==(1280,720)
        assert all(alpha.crop((x,0,x+1,720)).getbbox() for x in range(135,693))
        _,top,_,bottom=alpha.getbbox()
        assert top<135 and bottom>485, (top,bottom)

    create('fnSin')
    initial=save(page)
    act('graph:adjust')
    exact('cycles',3.6)
    expect(q('#menu [data-number=w]')).to_have_text('1.8')
    exact('a',4)
    q('.graph-panel [data-close]').tap()
    fixed=save(page)
    wave=fixed['boards'][0]['objects'][0]
    assert wave['plot']['w']==1.8 and wave['h']>358 and wave['w']==558
    assert 'cycles' not in wave['plot'] and 'quickCurve' not in wave
    check_pixels()
    key('Control+z')
    assert obj()['h']==179
    key('Control+y')
    assert obj()==wave
    load(fixed)
    assert obj()==wave
    old=deepcopy(initial)
    old['boards'][0]['objects'][0]['plot'].update(a=4,w=1.8)
    load(old)
    assert obj()==wave
    check_pixels()
    print('PASS all 558 columns, full peaks, one-step history, reopen and automatic repair')

    key('Control+t')
    create('fnCos')
    key('Tab')
    inspect('start',-2)
    inspect('end',3)
    inspect('w',-1)
    inspect('cycles',2.5)
    inspect('a',3)
    wave=obj()
    assert wave['h']>179 and math.isclose(wave['plot']['w'],-math.pi)
    assert wave['plot']['start']==-2 and wave['plot']['end']==3
    key('Tab')
    act('graph:adjust')
    expect(q('#menu [data-number=cycles]')).to_have_text('2.5')
    q('#menu [data-row=cycles] [data-step="1"]').tap()
    expect(q('#menu [data-number=cycles]')).to_have_text('2.75')
    slider=q('#menu [data-coeff=cycles]')
    r=slider.bounding_box()
    mouse.move(r['x']+r['width']*.4,r['y']+18)
    mouse.down()
    mouse.move(r['x']+r['width']*.75,r['y']+18,steps=5)
    key('Escape')
    mouse.up()
    expect(q('#menu [data-number=cycles]')).to_have_text('2.75')
    exact('cycles',0)
    expect(q('.graph-formula')).to_contain_text('波数')
    exact('cycles',4)
    q('#menu [data-close]').tap()
    assert math.isclose(obj()['plot']['w'],-8*math.pi/5)
    print('PASS trimmed cosine, inspector, negative frequency, slider cancellation and exact input')

    key('Control+t')
    act('tool:line','#dock')
    act('tool:line','#dock')
    q('#menu [data-kind=fnSin]').tap()
    drag(135,220,693,399)
    act('lineMath')
    exact('cycles',3)
    exact('a',2)
    q('#menu [data-close]').tap()
    quick=obj()
    assert quick['quickCurve'] and quick['plot']['w']==1.5 and quick['h']>179
    print('PASS line-tool wave count and amplitude')

    key('Control+t')
    create('fnAxes')
    act('graph:add')
    act('graph:new:fnSin','#menu')
    inspect('cycles',3)
    inspect('a',5)
    key('Tab')
    before=obj()
    act('graph:adjust')
    expect(q('#menu [data-number=cycles]')).to_have_text('3')
    q('[data-extend]').tap()
    q('#menu [data-close]').tap()
    after=obj()
    assert before['h']==179 and after['h']>before['h']
    assert after['plot']['curves']==before['plot']['curves']
    key('Control+z')
    assert obj()==before
    print('PASS explicit shared-axis extension and undo preserve the child formula')


if __name__=='__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page=browser.new_page(viewport={'width':1280,'height':720},device_scale_factor=1.5,
                              has_touch=True,reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        exercise(page)
        assert not errors, errors
