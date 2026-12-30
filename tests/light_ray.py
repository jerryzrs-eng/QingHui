"""Optical direction, gallery arc editing and post-insertion selection."""
import json
import io
from PIL import Image
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(6500)
    page.goto(URL)
    q, mouse, key = page.locator, page.mouse, page.keyboard.press
    expect(q('#dock')).to_be_visible()

    def click(action, parent='#dock'):
        q(f'{parent} [data-act="{action}"]').click()

    def active(tool):
        expect(q(f'#dock [data-act="tool:{tool}"]')).to_have_attribute('aria-pressed','true')

    def drag(x,y,u,v):
        mouse.move(x,y)
        mouse.down()
        mouse.move(u,v,steps=7)
        mouse.up()

    def objects():
        return save(page)['boards'][-1]['objects']

    def export():
        key('Control+e')
        q('#format').select_option('png')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as e:
            q('dialog .primary').click()
        return Image.open(io.BytesIO(e.value.path().read_bytes())).convert('RGBA')

    def gallery(kind):
        click('more')
        q('#shapeSearch').fill('弧形')
        click('tool:'+kind,'#shapeLibrary')

    def reopen(doc):
        q('#file').set_input_files({'name':'光路.qinghui','mimeType':'application/json','buffer':json.dumps(doc).encode()})
        q('dialog .primary').click()
        expect(q('dialog')).to_be_hidden()

    def style(kind):
        click('lineStyle','#quickBar')
        q(f'.line-menu [data-kind="{kind}"]').click()
        q('.line-menu [data-close]').click()

    click('tool:arrow')
    click('tool:arrow')
    third = q('.line-menu [data-kind]').nth(2)
    expect(third).to_have_attribute('aria-label','光路箭头')
    third.tap()
    q('.line-menu [data-size="24"]').tap()
    q('.line-menu [data-pin]').tap()
    drag(140,200,820,200)
    active('select')
    drag(820,375,140,375)
    active('select')
    assert all(o['midArrow'] and o['heads']==1 for o in objects())
    page.touchscreen.tap(960,530)
    active('arrow')
    assert len(objects())==2
    image = export()
    for y,d in [(200,1),(375,-1)]:
        alpha = lambda x,dy: image.getpixel((x,y+dy))[3]
        assert alpha(472 if d==1 else 488,5)>200
        assert alpha(488 if d==1 else 472,5)==0
        assert alpha(150,5)==alpha(810,5)==0
        assert all(alpha(x,0)>200 for x in (143,370,480,680,817))
    print('PASS full length ray, centred solid arrowhead in both directions, tap and drag resume')

    key('l')
    drag(260,535,810,535)
    active('select')
    drag(810,535,910,535)
    assert abs(objects()[-1]['w']-650)<.01
    mouse.click(86,350)
    active('line')
    drag(260,460,800,460)
    active('select')
    style('ray')
    assert objects()[-1]['midArrow']
    style('double')
    assert 'midArrow' not in objects()[-1]
    key('Control+z')
    assert objects()[-1]['midArrow']
    print('PASS automatic line selection, endpoint drag, conversion and undo')

    key('Control+t')
    for kind,heads,y in [('arcConnector',0,185),('arcArrow',1,365),('arcDoubleArrow',2,540)]:
        gallery(kind)
        drag(130,y,450,y)
        active('select')
        item=objects()[-1]
        assert item['type']==('arrow' if heads else 'line') and item.get('heads',0)==heads
        assert item['trace']==dict(kind='arcArrow' if heads else 'arc',sweep=90)
        drag(290,y-66,290,y-115)
        assert abs(objects()[-1]['trace']['sweep'])>100
    assert page.evaluate("JSON.parse(localStorage.getItem('qinghui.recentShapes')).slice(0,3)")==[
        'arcDoubleArrow','arcArrow','arcConnector']
    key('Control+t')
    for x in [130,640]:
        key('r')
        drag(x,180,x+130,310)
    gallery('arcArrow')
    drag(260,245,640,245)
    linked=objects()[-1]
    assert linked['startLink']['site']=='e' and linked['endLink']['site']=='w'
    drag(180,245,210,275)
    changed=objects()[-1]
    assert changed['x']==290 and changed['trace']==linked['trace']
    doc=save(page)
    reopen(doc)
    assert save(page)==doc
    legacy=doc['boards'][-1]['objects'][-1]
    del legacy['trace'],legacy['heads']
    legacy.update(type='arcArrow',curve=65)
    reopen(doc)
    assert objects()[-1]==legacy
    print('PASS circular gallery connectors, dragging, recent entries, attachments and legacy Bézier files')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page=browser.new_page(viewport={'width':1280,'height':720},has_touch=True,reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        exercise(page)
        assert not errors, errors
