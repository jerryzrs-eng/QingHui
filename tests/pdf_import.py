"""Exercise the importer in an isolated Edge profile using a WebView2 test double.

The real Windows renderer is tested separately with a local two-page PDF.
Here the generated PNGs let us observe page order, clipping and cancellation.
"""
import json
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, document
from drafts import READ

BRIDGE = """
window.chrome ??= {}
window.commands = []
const api = chrome.webview = new EventTarget()
const send = data => api.dispatchEvent(new MessageEvent('message', { data }))
api.postMessageWithAdditionalObjects = (cmd, files) => {
  commands.push(cmd)
  const id = cmd.split(':')[2]
  setTimeout(() => send(files[0].name === 'bad.pdf' ? 'pdf:error:'+id : 'pdf:ready:'+id+':51'), 10)
}
api.releaseBuffer = () => {}
api.postMessage = cmd => {
  if (cmd.startsWith('pdf:')) commands.push(cmd)
  if (cmd.startsWith('fullscreen-')) return send(cmd)
  if (!cmd.startsWith('pdf:render:')) return
  const [, , id, page, side, x, y, w, h] = cmd.split(':').map(Number)
  const c = document.createElement('canvas')
  c.width = Math.ceil(300*w/10000)
  c.height = Math.ceil(400*h/10000)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0,0,c.width,c.height)
  ctx.fillStyle = 'rgb(' + page + ',0,0)'
  ctx.fillRect(5,5,55,14)
  c.toBlob(async blob => {
    const buffer = await blob.arrayBuffer()
    const event = Object.assign(new Event('sharedbufferreceived'), {
      additionalData:{ pdf:id }, getBuffer:() => buffer,
    })
    if (window.pausePage === page+1 && side>1280)
      window.resumePage = () => api.dispatchEvent(event)
    else api.dispatchEvent(event)
  })
}
"""


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.add_init_script(BRIDGE)
    page.goto(URL)
    q = page.locator
    dialog, paper = q('dialog'), q('.pdf-paper')
    expect(q('#dock')).to_be_visible()
    page.set_default_timeout(6000)

    def read():
        expect(q('#saved')).to_have_text('已自动保存')
        return page.evaluate(READ, 'doc')

    def action(name):
        return q('[data-pdf="' + name + '"]')

    def file(name='练习.pdf'):
        q('#pdfFile').set_input_files(dict(name=name, mimeType='application/pdf', buffer=b'%PDF-test'))
        if name != 'bad.pdf':
            expect(paper).to_be_visible()
            expect(q('#pdfTotal')).to_have_text('/ 51')

    def clip():
        r = paper.bounding_box()
        touch = page.context.new_cdp_session(page)
        moves = [('touchMove', .10 + .75*i/12, .15 + .33*i/12) for i in range(1,13)]
        for kind, dx, dy in [('touchStart', .10, .15), *moves, ('touchEnd', 0, 0)]:
            points = [{'x':r['x']+r['width']*dx, 'y':r['y']+r['height']*dy}] if dx else []
            touch.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=points))
        touch.detach()
        expect(q('.pdf-box')).to_be_visible()
        # Do not wait before tapping Insert. A quick drag must not swallow the tap.

    before = read()
    q('#dock [data-act=boardMenu]').tap()
    with page.expect_file_chooser():
        q('#menu [data-act=pdf]').tap()
    file('bad.pdf')
    expect(q('#pdfStatus')).to_contain_text('密码')
    action('cancel').tap()
    assert read() == before
    file()
    expect(action('insert')).to_be_disabled()
    action('next').tap()
    expect(paper).to_be_visible()
    clip()
    expect(q('#pdfDark')).to_be_checked()
    action('insert').tap()
    expect(dialog).to_be_hidden()
    crop = read()
    image, = crop['boards'][0]['objects']
    assert image['locked'] and image['effects']['dark']
    assert len(crop['assets']) == 1
    args = page.evaluate("commands.filter(s=>s.startsWith('pdf:render:')).at(-1)")
    n, side, x, y, w, h = map(int, args.split(':')[3:])
    assert n == 1 and side == 2048
    assert max(abs(a-b) for a,b in zip((x,y,w,h), (1000,1500,7500,3300))) < 40
    page.reload()
    expect(q('#dock')).to_be_visible()
    assert read() == crop
    print('PASS malformed PDF, native source crop coordinates, touch selection, locked dark question, restart')

    file()
    action('pages').tap()
    for invalid in ('', '0', '5-2', '1-52', '1-41', '1-99999999', '1,,3'):
        q('#pdfRange').fill(invalid)
        expect(action('insert')).to_be_disabled()
    q('#pdfRange').fill('3，1-2,1')
    expect(action('insert')).to_have_text('导入 3 页')
    page.evaluate('window.pausePage=2')
    action('insert').click()
    page.wait_for_function('!!window.resumePage')
    action('cancel').click()
    expect(dialog).to_be_hidden()
    page.evaluate('window.resumePage(); window.pausePage=null')
    assert read() == crop
    file()
    action('pages').tap()
    q('#pdfRange').fill('3，1-2,1')
    action('insert').tap()
    expect(dialog).to_be_hidden()
    doc = read()
    assert [b['name'] for b in doc['boards'][1:]] == ['练习 · 1', '练习 · 2', '练习 · 3']
    assert doc['active'] == doc['boards'][1]['id'] and len(doc['assets']) == 4
    for b in doc['boards'][1:]:
        assert b['objects'] == b['lesson']['objects'] and b['objects'][0]['locked']
    page.keyboard.press("Control+z")
    assert read() == crop
    page.keyboard.press("Control+y")
    assert read() == doc
    print('PASS page range checks, cancellation at page 2, order, per-page lesson, undo and redo')

    # The native close event for a different dialog can arrive after a PDF opens.
    page.keyboard.press('Control+e')
    expect(q('#printOptions')).to_be_visible()
    page.evaluate("""() => {
      document.querySelector('dialog').close()
      const dt = new DataTransfer()
      dt.items.add(new File(['%PDF-test'],'练习.pdf',{type:'application/pdf'}))
      document.querySelector('main').dispatchEvent(new DragEvent('drop',{dataTransfer:dt}))
    }""")
    expect(paper).to_be_visible()
    action('cancel').click()
    extreme = document(0, 'dense')
    extreme['boards'][0]['zoom'] = .00001
    q('#file').set_input_files(dict(name='极远.qinghui', mimeType='application/json',
                                    buffer=json.dumps(extreme).encode()))
    q('dialog .primary').click()
    expect(dialog).to_be_hidden()
    file()
    clip()
    expect(action('insert')).to_be_disabled()
    expect(q('#pdfStatus')).to_contain_text('放大')
    q('#pdfTarget').select_option('new')
    action('insert').click()
    expect(dialog).to_be_hidden()
    result = read()
    assert len(result['boards']) == 2 and not result['boards'][0]['objects']
    assert len(result['boards'][1]['lesson']['objects']) == 1
    print('PASS rapid modal handoff, extreme zoom protected, insert on a new sheet')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width':1280,'height':720}, has_touch=True, device_scale_factor=1.5)
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
