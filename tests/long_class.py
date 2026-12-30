"""Exercise the real UI and history with deterministic, isolated long-class data."""
import json
import math
import os
import uuid
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(os.getenv('QH_INDEX', Path(__file__).resolve().parents[1] / "dist" / "index.html"))
BASELINE = bool(os.getenv('QH_INDEX'))


def document(n, layout):
    pages = []
    for k in range(5 if layout == 'pages' else 1):
        objects = []
        for j in range(n // (5 if layout == 'pages' else 1)):
            x = (j % 60) * 20 + (j // 200 * 4200 if layout == 'sparse' else 0)
            objects.append(dict(id=str(uuid.uuid4()), type="pen", angle=0, opacity=100, fill="none",
                                stroke="#ffffff", sw=2, dash="solid", groups=[], x=x, y=12+(j*17)%500,
                                w=18, h=17, points=[[i/19, (math.sin(i/3)+1)/2] for i in range(20)]))
        pages.append(dict(id=str(uuid.uuid4()), name="Test", infinite=True, w=1280, h=720,
                          bg="#0f1b27", objects=objects, zoom=1, ox=0, oy=0))
    return dict(version=1, name="Test", boards=pages, active=pages[0]['id'],
                assets={}, snap=True, grid=False, guides=True)


def save(page):
    with page.expect_download() as event:
        page.keyboard.press("Control+s")
    doc = json.loads(event.value.path().read_bytes())
    event.value.delete()
    return doc


# Synthetic pointer events exercise the full pointer handlers. Synthetic IDs
# cannot be captured, so use the real mouse separately to verify end-to-end.
STROKES = """n => {
 const c=document.querySelector('#surface'), durations=[], moves=[]
 c.setPointerCapture=()=>{}
 function send(type,x,y){
   c.dispatchEvent(new PointerEvent('pointer'+type, {pointerId:47,pointerType:'pen',
     clientX:x,clientY:y,bubbles:true,buttons:type==='up'?0:1}))
 }
 for(let i=0;i<n;i++){
   let x=40+i%55*20,y=550+i%4*8
   send('down',x,y)
   let t=performance.now()
   for(let j=1;j<=18;j++)send('move',x+j,y+Math.sin(j/3)*9)
   moves.push((performance.now()-t)/18)
   t=performance.now()
   send('up',x+19,y)
   durations.push(performance.now()-t)
 }
 delete c.setPointerCapture
 const median=a=>+a.sort((x,y)=>x-y)[Math.floor(a.length/2)].toFixed(3)
 return {move_ms:median(moves),up_ms:median(durations)}
}"""


def run(page, n, layout):
    page.set_default_timeout(25000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    expect(page.locator("#dock")).to_be_visible()
    doc = document(n, layout)
    page.locator('#file').set_input_files(dict(name='test.qinghui', mimeType='application/json',
                                              buffer=json.dumps(doc, separators=(',', ':')).encode()))
    page.locator('dialog .primary').click()
    expect(page.locator('dialog')).to_be_hidden()
    expect(page.locator('#dock .wb-pages')).to_have_attribute('title', 'Test')
    page.mouse.click(662, 560)
    metrics = page.evaluate(STROKES, 6 if BASELINE or n < 5000 or layout != 'dense' else 49)
    expect(page.locator('#saved')).to_have_text('已自动保存')
    session = page.context.new_cdp_session(page)
    session.send('HeapProfiler.collectGarbage')
    metrics['js_heap_MiB'] = round(session.send('Runtime.getHeapUsage')['usedSize']/1048576, 1)
    session.detach()
    if layout == 'dense' and n == 5000:
        final = save(page)
        assert len(final['boards'][0]['objects']) == n + (7 if BASELINE else 50)
        undo = page.locator('#dock [data-act="undo"]')
        count = 0
        while count < 50 and undo.is_enabled():
            page.keyboard.press('Control+z')
            count += 1
        metrics['undo'] = count
        print(layout, n, metrics, flush=True)
        if not BASELINE:
            assert count == 50 and save(page) == doc
            for _ in range(50):
                page.keyboard.press('Control+y')
            assert save(page) == final
            # Ctrl+S completes the download separately from the debounced draft.
            expect(page.locator('#saved')).to_have_text('已自动保存')
            page.reload()
            expect(page.locator('#dock')).to_be_visible()
            assert save(page) == final
    else:
        print(layout, n, metrics, flush=True)
    if layout == 'pages':
        page.keyboard.press('PageDown')
        page.mouse.click(780, 550)
        page.keyboard.press('PageUp')
        page.keyboard.press('Control+z')
        assert save(page)['boards'][1] == doc['boards'][1]
    page.mouse.move(520, 250)
    page.mouse.wheel(0, 300)
    page.wait_for_timeout(100)
    page.keyboard.press('e')
    page.mouse.click(50, 250)
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = launch(p)
        for mode in ['dense', 'sparse', 'pages']:
            for size in (1000, 3000, 5000):
                run(browser.new_page(viewport={'width':1280,'height':720}, device_scale_factor=1.5), size, mode)
        browser.close()
        print('PASS long-class inputs, navigation and history' if not BASELINE else 'Baseline complete')
