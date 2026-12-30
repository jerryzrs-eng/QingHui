"""End-to-end exercises of the math palette, saved objects and temporary instruments."""
from io import BytesIO
import json
from PIL import Image
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(12000)
    page.goto(URL)
    q, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(q('#dock')).to_be_visible()

    def click(action, root='#dock'):
        q(f'{root} [data-act="{action}"]').click()

    def open_math(kind):
        click('more')
        click('math:open', '#shapeLibrary')
        q(f'[data-math="{kind}"]').click()

    def drag(x,y,u,v):
        mouse.move(x,y)
        mouse.down()
        mouse.move(u,v,steps=6)
        mouse.up()

    def obj():
        return save(page)['boards'][-1]['objects'][-1]

    def png():
        key('Control+e')
        q('#format').select_option('png')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as ev:
            q('dialog .primary').click()
        return Image.open(BytesIO(ev.value.path().read_bytes())).convert('RGBA')

    apply = q('[data-apply]')
    open_math('triangle')
    q('[data-option=angle]').click()
    apply.click()
    expect(q('#quickBar [data-act="math:edit"]')).to_be_visible()
    original = obj()
    drag(640,194,645,260)
    after = obj()
    assert original['math']['A']['y'] < after['math']['A']['y']
    key('Control+z')
    assert obj()==original
    key('Control+y')
    assert obj()==after
    click('tool:select')
    mouse.click(640,441)
    click('math:edit','#quickBar')
    q('[data-shape=free]').click()
    q('[data-option=bisect]').click()
    apply.click()
    assert obj()['math']['bisect']
    key('Control+d')
    assert len(save(page)['boards'][0]['objects'])==2
    key('Control+z')
    click('pages')
    thumb = q('#menu canvas.wb-thumbnail').first
    expect(thumb).to_be_visible()
    page.wait_for_function("""() => {
        const c=document.querySelector('#menu canvas.wb-thumbnail')
        return c.width && c.height && c.getContext('2d').getImageData(0,0,c.width,c.height)
            .data.some((x,i)=>i%4===0 && x>130)
    }""")
    key('Escape')
    for mode in ['pixel','object']:
        key('e')
        click('tool:eraser')
        click('eraseMode:'+mode,'#menu')
        mouse.click(640,441)
        assert len(save(page)['boards'][0]['objects'])==(1 if mode=='pixel' else 0)
    key('Control+z')
    assert obj()['math']['bisect']
    print('PASS triangle grips, undo, redo, re-edit, duplication, thumbnail and erasure')

    key('Control+t')
    open_math('formula')
    src = q('#formulaSource')
    src.fill('x^{')
    expect(apply).to_be_disabled()
    src.fill('x')
    q('[data-snippet=sub]').click()
    q('[data-example="1"]').click()
    apply.click()
    assert 'sqrt{' in obj()['math']['source']
    mouse.dblclick(640,335)
    expect(src).to_be_visible()
    src.fill('v_{0}t+frac{1}{2}at^{2}')
    apply.click()
    assert obj()['math']['source'].startswith('v_{0}t')
    assert png().getbbox()
    print('PASS offline formula input, error recovery, double-click editing and transparent PNG')

    for kind in ['grid','segment','circle','circles','secant','axis']:
        key('Control+t')
        open_math(kind)
        if kind=='axis':
            q('[data-field=step]').fill('0')
            expect(apply).to_be_disabled()
            q('[data-field=step]').fill('0.5')
        if kind=='circle':
            q('[data-option=external]').click()
        apply.click()
        expect(q('#quickBar [data-act="math:edit"]')).to_be_visible()
        assert obj()['math']['kind']==kind
        if kind=='circles':
            before=obj()
            m=before['math']
            y=before['y']+before['h']*.5
            r=before['h']*(m['r']+m['r2'])
            x=before['x']+before['w']*m['O']['x']
            drag(before['x']+before['w']*m['Q']['x'],y,x+r+3,y)
            moved=obj()['math']
            assert abs((moved['Q']['x']-moved['O']['x'])*before['w']-r)<.01
    drag(737,333,540,330)
    assert obj()['math']['number']<0
    doc=save(page)
    q('#file').set_input_files({'name':'数学课.qinghui','mimeType':'application/json','buffer':json.dumps(doc).encode()})
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert save(page)==doc
    print('PASS eight saved object types and axis motion')

    key('Control+t')
    for kind,count in [('protractor',2),('triangle45',3),('triangle30',3),('ruler',1),('compass',1)]:
        open_math(kind)
        expect(q('#mathTool')).to_be_visible()
        if kind=='protractor':
            drag(756,235,640,204)
            expect(q('.mt-bar output')).to_have_text('90°')
            assert not png().getbbox()
        if kind=='ruler':
            grip=q('#mathTool div[data-grip=size]').bounding_box()
            drag(grip['x']+22,grip['y']+22,750,405)
            assert '0°'!=q('.mt-bar output').text_content().split()[-1]
        q('[data-mt=draw]').click()
        strokes=save(page)['boards'][-1]['objects']
        assert len(strokes)==count and strokes[0]['type']==('ellipse' if kind=='compass' else 'line')
        key('Escape')
        expect(q('#mathTool')).to_be_hidden()
        assert png().getbbox()
        key('Control+z')
        assert not save(page)['boards'][-1]['objects']
    print('PASS hidden instruments, angle and length handles, drawing, PNG and single undo')
    open_math('ruler')
    key('Control+t')
    expect(q('#mathTool')).to_be_hidden()
    key('F11')
    click('tool:shapes','nav')
    click('math:open','#shapeLibrary')
    q('[data-math=axis]').click()
    apply.click()
    assert obj()['type']=='mathAxis'
    key('t')
    mouse.click(270,220)
    q('#editor').fill('H2O')
    q('#editor').evaluate('el => el.setSelectionRange(1,2)')
    key('Control+=')
    expect(q('#editor')).to_have_value('H₂O')
    key('Control+Shift+=')
    expect(q('#editor')).to_have_value('H²O')
    key('Control+Enter')
    print('PASS page switch, editor palette and text superscripts/subscripts')


if __name__=='__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page=browser.new_page(viewport={'width':1280,'height':720},has_touch=True,reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        exercise(page)
        assert not errors,errors
