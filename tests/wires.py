"""Exercise electrical wires in the packaged whiteboard, without a user profile."""
import json
from io import BytesIO
from PIL import Image
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(6500)
    page.goto(URL)
    q, mouse, key = page.locator, page.mouse, page.keyboard.press
    expect(q('#dock')).to_be_visible()

    def objects():
        return save(page)['boards'][-1]['objects']

    def wire():
        q('#dock [data-act=more]').tap()
        q('#menu [data-act=circuit]').tap()
        q('#menu [data-act="tool:wire"]').tap()

    def action(name):
        q('#quickBar [data-act="circuit:'+name+'"]').tap()

    def drag(x,y,u,v):
        mouse.move(x,y)
        mouse.down()
        mouse.move(u,v,steps=6)
        mouse.up()

    def export():
        key('Control+e')
        q('#alpha').check()
        with page.expect_download() as download:
            q('dialog .primary').click()
        img = Image.open(BytesIO(download.value.path().read_bytes())).convert('RGBA')
        download.value.delete()
        return img

    wire()
    drag(140,200,660,440)
    lead, = objects()
    assert lead['type']=='wire' and lead['wire']['axis']=='x'
    image = export()
    assert image.getpixel((400,320))[3] > 100 and image.getpixel((270,260))[3] == 0
    drag(400,320,505,320)
    after, = objects()
    assert abs(after['wire']['bend']-365/520)<.01, after
    key('Control+z')
    assert objects()==[lead]
    key('Control+y')
    assert objects()==[after]
    key('v')
    mouse.click(505,320)
    action('highlight')
    action('direction')
    marked, = objects()
    assert marked['wire']['highlight'] and marked['wire']['direction']==1
    action('direction')
    assert objects()[0]['wire']['direction']==-1
    assert export().getpixel((505,320))[0:3]==(255,146,0)
    action('route')
    assert objects()[0]['wire']['axis']=='y'
    print('PASS orthogonal path, movable run, highlight and direction in PNG')

    key('Control+t')
    wire()
    drag(150,310,750,310)
    wire()
    drag(450,150,450,520)
    crossing = objects()
    assert len(crossing)==2 and all('startLink' not in o and 'endLink' not in o for o in crossing)
    wire()
    mouse.click(448,313)
    joined=objects()
    node, = [o for o in joined if o.get('junction')]
    assert len(joined)==5 and abs(node['x']+node['w']/2-450)<.1
    assert sum(o.get(k,{}).get('id')==node['id'] for o in joined for k in ('startLink','endLink'))==4
    key('Control+z')
    assert objects()==crossing
    key('Control+y')
    assert objects()==joined
    key('v')
    drag(450,310,548,401)
    moved = objects()
    assert all(a!=b for a,b in zip(moved,joined)), moved
    key('Control+z')
    assert objects()==joined
    print('PASS crossing, four-way junction, linked motion and one-step undo')

    key('Control+t')
    wire()
    drag(150,300,810,300)
    before=objects()
    wire()
    drag(330,303,330,555)
    branch=objects()
    assert len(branch)==4 and len([o for o in branch if o.get('junction')])==1, branch
    key('Control+z')
    assert objects()==before
    key('Control+y')
    assert objects()==branch
    doc=save(page)
    q('#file').set_input_files(dict(name='wires.qinghui', mimeType='application/json',buffer=json.dumps(doc).encode()))
    q('dialog .primary').click()
    expect(q('dialog')).to_be_hidden()
    assert save(page)==doc
    print('PASS T branch and project roundtrip')

    key('v')
    drag(330,490,440,490)
    shifted=objects()
    moved,=[o for o in shifted if o.get('startLink') and o['h']>200]
    assert moved['startLink']['id']==next(o['id'] for o in branch if o.get('junction'))
    assert abs(moved['wire']['shift']-110)<1 and moved['wire']['axis']=='x'
    assert export().getpixel((440,450))[3]>100
    key('Control+z')
    assert objects()==branch
    print('PASS pull linked run outside endpoint frame and retain its junction')

    key('Control+t')
    for kind,x in [('phyResistor',230),('phyCell',740)]:
        q('#dock [data-act=more]').tap()
        q('#menu [data-act=circuit]').tap()
        q(f'#menu [data-act="tool:{kind}"]').tap()
        mouse.click(x,220)
    resistor,cell=objects()
    def east(o):
        return (o['x']+o['w'],o['y']+o['h']/2)
    wire()
    drag(*east(resistor),cell['x'],cell['y']+cell['h']/2)
    lead=objects()[-1]
    assert lead['startLink']=={'id':resistor['id'],'site':'e'}
    assert lead['endLink']=={'id':cell['id'],'site':'w'}
    key('v')
    mouse.click(cell['x']+cell['w']*.44,220)
    action('flow')
    expect(q('#flowStatus')).to_have_text('断路')
    wire()
    drag(resistor['x'],220,resistor['x']-95,220)
    expect(q('#flowStatus')).to_have_text('断路')
    key('Control+z')
    expect(q('#flowStatus')).to_have_text('断路')
    wire()
    drag(resistor['x'],220,*east(cell))
    expect(q('#flowStatus')).to_have_text('通路')
    back=objects()[-1]
    assert back['wire']['axis']=='y' and back['wire']['shift']>cell['h']/2
    assert export().getpixel((520,round(220+back['wire']['shift'])))[3]>100
    key('Control+z')
    expect(q('#flowStatus')).to_have_text('断路')
    print('PASS terminal snapping, outward return leg and live continuity after drawing')


if __name__=='__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page=browser.new_page(viewport={'width':1280,'height':720},has_touch=True)
        errors=[]
        page.on('pageerror',lambda error:errors.append(error.stack))
        exercise(page)
        assert not errors, errors
