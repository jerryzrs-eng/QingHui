"""Use the real graph toolbar, edit values and verify the exported project."""
from copy import deepcopy
import io
import pymupdf
from PIL import Image
import json
import os
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, document, save


def example():
    doc = document(0, 'dense')
    axes = dict(axes=True, ticks=True, numbers=True, xMin=0, xMax=4, yMin=-3, yMax=5,
                xLabel='t/s', yLabel='v/(m/s)')
    style = dict(fill='none', stroke='#d2e3f8', sw=2, dash='solid', opacity=100, groups=[],
                 y=180, w=480, h=360, angle=0)
    v = dict(type='fnLinear', stroke='#ffd269', sw=4, dash='solid', plot=dict(start=0, end=3, a=-2, b=4))
    speed = dict(**style, type='fnAxes', x=80, id=str(uuid4()),
                 plot=dict(axes, labels=True, origin='O', curves=[v]))
    s = dict(style, type='fnQuadratic', x=700, id=str(uuid4()), stroke='#5de2ba', sw=3,
             plot=dict(axes, yLabel='x/m', start=0, end=3, a=-1, h=2, k=4))
    doc['boards'][0]['objects'] = [speed, s]
    return doc


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(6200)
    page.goto(URL)
    q, mouse, key = page.locator, page.mouse, page.keyboard.press
    menu = q('.study-panel')
    expect(q('#dock')).to_be_visible()

    def load(doc, valid=True):
        q('#file').set_input_files(dict(name='graphs.qinghui', mimeType='application/json',
                                        buffer=json.dumps(doc).encode()))
        if not valid:
            expect(q('#toast')).to_contain_text('无法打开')
            return
        q('dialog .primary').click()
        expect(q('dialog')).to_be_hidden()
        key('v')

    def open_panel(x, y):
        mouse.click(x, y)
        q('#quickBar [data-act="graph:study"]').tap()
        expect(menu).to_be_visible()

    def toggle(name):
        menu.locator(f'[data-study="{name}"]').tap()

    def enter(k, n):
        field = menu.locator(f'[data-exact="{k}"]')
        field.fill(str(n))
        field.press('Enter')

    def studies(data):
        one, two = data['boards'][0]['objects']
        return one['plot']['curves'][0]['plot']['study'], two['plot']['study']

    def shot(name):
        if os.getenv('QH_SHOTS'):
            page.screenshot(path=Path(os.environ['QH_SHOTS'])/(name+'.png'),scale='css')

    original = example()
    load(original)
    open_panel(200,315)
    toggle('full')
    expect(menu.locator('.study-result')).to_be_empty()
    toggle('values')
    toggle('secant')
    toggle('zeros')
    expect(menu.locator('.study-result')).to_contain_text('有向面积3')
    expect(menu.locator('.study-result')).to_contain_text('绝对面积5')
    expect(menu.locator('.study-result')).to_contain_text('割线斜率−2')
    toggle('link')
    enter('a',1)
    shot('study-area')
    toggle('close')
    open_panel(820,270)
    toggle('tangent')
    toggle('link')
    toggle('values')
    expect(menu.locator('.study-result')).to_contain_text('切线斜率2')
    toggle('extrema')
    toggle('symmetry')
    expect(menu.locator('.study-result')).to_contain_text('极大 (2, 4)')
    expect(menu.locator('.study-result')).to_contain_text('x = 2')
    toggle('close')
    linked = save(page)
    assert [s['a'] for s in studies(linked)] == [1, 1]
    shot('study-linked')

    # A single-finger drag is one linked edit. A second finger cancels
    # the tentative edit before the ordinary two-finger gesture begins.
    session = page.context.new_cdp_session(page)
    def touch(event, *points):
        session.send('Input.dispatchTouchEvent', dict(type='touch'+event,
            touchPoints=[dict(id=i,x=x,y=y) for i,(x,y) in enumerate(points,1)]))
    touch('Start',(820,270))
    touch('Move',(940,225))
    touch('Start',(940,225),(1090,340))
    touch('End')
    assert save(page)['boards'][0]['objects'] == linked['boards'][0]['objects']
    touch('Start',(820,270))
    touch('Move',(940,225))
    touch('End')
    assert [s['a'] for s in studies(save(page))] == [2,2]
    session.detach()
    key('Control+z')
    assert save(page) == linked
    load(linked)
    mouse.click(820,270)
    print('PASS linked touch drag and two-finger gesture rollback')

    mouse.move(820,270)
    mouse.down()
    mouse.move(940,225,steps=8)
    mouse.up()
    moved = save(page)
    assert [s['a'] for s in studies(moved)] == [2,2], studies(moved)
    key('Control+z')
    assert save(page) == linked
    key('Control+y')
    assert save(page) == moved
    load(moved)
    assert save(page) == moved
    open_panel(820,270)
    expect(menu.locator('.study-result')).to_contain_text('切线斜率0')
    slider = menu.locator('[data-slide=a]').bounding_box()
    x, y = slider['x']+12, slider['y']+slider['height']/2
    mouse.move(x,y)
    mouse.down()
    mouse.move(x+90,y,steps=8)
    key('Escape')
    mouse.up()
    toggle('close')
    assert save(page) == moved
    print('PASS signed area and distance, linked A drag, slope, extrema, cancel, undo and reload')

    # Same-axis crossings, deletion and stable indices.
    doc = example()
    objects = doc['boards'][0]['objects']
    curves = objects[0]['plot']['curves']
    curves.append(dict(curves[0],plot=dict(start=0,end=3,a=0,b=3)))
    curves.append(dict(curves[0],plot=dict(start=0,end=3,a=0,b=1)))
    load(doc)
    open_panel(200,315)
    toggle('intersections')
    toggle('values')
    expect(menu.locator('.study-result')).to_contain_text('(0.5, 3)')
    menu.locator('[data-other]').select_option('2')
    expect(menu.locator('.study-result')).to_contain_text('(1.5, 1)')
    toggle('close')
    cross = save(page)
    key('Escape')
    mouse.click(300,270)
    q('#quickBar [data-act="graph:remove"]').click()
    remaining = save(page)['boards'][0]['objects'][0]['plot']['curves']
    assert len(remaining) == 2 and remaining[0]['plot']['study']['other'] == 1
    key('Control+z')
    assert save(page) == cross
    bad = deepcopy(cross)
    bad['boards'][0]['objects'][0]['plot']['curves'][0]['plot']['study']['other'] = 8
    load(bad,False)
    assert save(page) == cross
    print('PASS intersection selector, peer removal, history and invalid index')

    # Signed region is printed. Canvas selection handles and panels are not.
    load(linked)
    for fmt in ('png','pdf'):
        key('Control+e')
        q('#format').select_option(fmt)
        with page.expect_download() as event:
            q('dialog .primary').click()
        raw = event.value.path().read_bytes()
        event.value.delete()
        if fmt == 'pdf':
            with pymupdf.open(stream=raw,filetype='pdf') as pdf:
                pix = pdf[0].get_pixmap(dpi=96)
                image = Image.frombytes('RGB',(pix.width,pix.height),pix.samples)
        else:
            image = Image.open(io.BytesIO(raw)).convert('RGB')
        assert image.size == (1280,720)
        positive, negative = [image.getpixel(p) for p in [(211,350),(397,436)]]
        assert positive[1] > positive[0]+30 and negative[0] > negative[1]+15, (fmt, positive, negative)
    print('PASS positive and negative regions survive PNG and PDF')
    key('F11')
    expect(q('header')).to_be_visible()
    key('F11')
    expect(q('#dock')).to_be_visible()
    assert save(page) == linked
    key('v')
    open_panel(820,270)
    toggle('clear')
    toggle('close')
    assert 'study' not in save(page)['boards'][0]['objects'][1]['plot']
    key('Control+z')
    assert save(page) == linked
    print('PASS analysis clears independently and preserves linked peer')

    # Branch selection before enabling a tool must already pick the lower arc.
    doc = example()
    o = doc['boards'][0]['objects'][1]
    o.update(type='fnHyperbola')
    o['plot'].update(start=0,end=4,h=0,k=0,a=1,b=1)
    load(doc)
    open_panel(940,327)
    menu.locator('[data-branch]').select_option('-1')
    expect(menu.locator('[data-branch]')).to_have_value('-1')
    toggle('values')
    enter('a',2)
    expect(menu.locator('.study-result')).to_contain_text('−1.73205')
    toggle('close')
    assert save(page)['boards'][0]['objects'][1]['plot']['study']['branch'] == -1
    print('PASS initial lower branch, signed coordinate and project state')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width':1280,'height':720},has_touch=True,device_scale_factor=1.5)
        errors = []
        page.on('pageerror',lambda e:errors.append(e.stack))
        exercise(page)
        assert not errors, errors
