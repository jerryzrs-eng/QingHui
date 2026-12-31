"""Temporary presentation tools on high-DPI screens, independent of project data."""
from playwright.sync_api import sync_playwright, expect
from browser import launch
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda r: r.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(6000)
    page.goto(URL)
    q, mouse, key = page.locator, page.mouse, page.keyboard.press
    expect(q('#dock')).to_be_visible()

    def open_tool(name):
        q('#dock [data-act=more]').tap()
        q('#menu [data-act=demo]').tap()
        q(f'#menu [data-act="demo:{name}"]').tap()

    def cmd(name):
        q(f'[data-demo="{name}"]').tap()

    def drag(x,y,u,v):
        mouse.move(x,y)
        mouse.down()
        mouse.move(u,v,steps=5)
        mouse.up()

    def export():
        key('Control+e')
        q('#format').select_option('png')
        q('#scale').select_option('1')
        q('#alpha').check()
        with page.expect_download() as ev:
            q('dialog .primary').click()
        return ev.value.path().read_bytes()

    drag(245,200,510,200)
    content, png = save(page), export()
    open_tool('spot')
    overlay, disc = q('#demoOverlay'), q('.demo-disc')
    expect(overlay).to_be_visible()
    size = disc.bounding_box()['width']
    cmd('larger')
    page.wait_for_function("w=>document.querySelector('.demo-disc').clientWidth>w",arg=size)
    page.touchscreen.tap(125, 190)
    drag(125,190,250,215)
    page.wait_for_function("() => document.querySelector('#demoOverlay').style.getPropertyValue('--cx')==='250px'")
    r = disc.bounding_box()
    assert abs(r['x']+r['width']/2-250)<1 and abs(r['y']+r['height']/2-215)<1
    page.touchscreen.tap(580,558)
    page.wait_for_function("""() => {
      const r=document.querySelector('#demoOverlay .demo-panel').getBoundingClientRect()
      return r.right<580 || r.left>580
    }""")
    assert save(page)==content
    key('Escape')
    expect(overlay).to_have_count(0)
    print('PASS spotlight, touch relocation, drag and Escape')

    open_tool('lens')
    page.touchscreen.tap(360,180)
    # The ink is 20 CSS pixels below the lens centre, or 40 pixels at 2x.
    def magnified(offset):
        page.wait_for_function("""off=>{
            const c=document.querySelector('#demoOverlay canvas')
            if(!c.width || c.width>1024)return false
            const y=Math.round(c.height/2 + off*c.height/c.clientHeight)
            return c.getContext('2d').getImageData(c.width/2,y-2,1,5).data.some((v,i)=>i%4===0 && v>130)
        }""",arg=offset)
    magnified(40)
    cmd('factor')
    magnified(60)
    cmd('smaller')
    magnified(60)
    mouse.click(8,8)
    expect(disc).to_be_visible()
    open_tool('timer')
    timer = q('#demoTimer')
    expect(timer).to_be_visible()
    expect(overlay).to_be_visible()
    assert save(page)==content and export()==png
    cmd('closeView')
    expect(overlay).to_have_count(0)
    expect(timer).to_be_visible()
    print('PASS 300% zoom, bounded sampling, independent timer and unchanged PNG/project')

    cmd('60')
    mins, secs = timer.locator('input').all()
    expect(mins).to_have_value('01')
    cmd('start')
    expect(timer.locator('output')).to_be_visible()
    cmd('pause')
    cmd('reset')
    expect(mins).to_have_value('01')
    r = timer.locator('.demo-grip').bounding_box()
    drag(r['x']+12,r['y']+15,102,143)
    assert timer.bounding_box()['x']<110
    mins.fill('00')
    secs.fill('01')
    cmd('start')
    expect(timer).to_have_class('demo-panel done')
    expect(q('#toast')).to_have_text('时间到')
    cmd('reset')
    expect(secs).to_have_value('01')
    cmd('start')
    cmd('closeTimer')
    expect(timer).to_have_count(0)
    assert save(page)==content
    key('Control+z')
    assert not save(page)['boards'][0]['objects']
    print('PASS presets, pause, reset, custom expiry, drag, disposal and undo')

    open_tool('timer')
    cmd('start')
    drag(155,320,306,400)
    assert len(save(page)['boards'][0]['objects'])==1
    key('Control+t')
    expect(timer.locator('output')).to_be_visible()
    open_tool('spot')
    cmd('pause')
    expect(timer.locator('output')).to_be_hidden()
    q('#dock [data-act="tool:pen"]').tap()
    expect(overlay).to_have_count(0)
    expect(q('#menu')).to_be_hidden()
    drag(110,380,330,330)
    assert save(page)['boards'][-1]['objects'][-1]['type']=='pen'
    cmd('closeTimer')
    expect(overlay).to_have_count(0)
    print('PASS active timer leaves board writable, remains across pages and accepts taps over spotlight')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width':1160,'height':720},has_touch=True,device_scale_factor=3)
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
