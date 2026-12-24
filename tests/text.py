"""Text, clipboard, object creation and view keyboard smoke test."""
import json
import os
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright

from browser import launch, legacy_project


# Even headless Edge shares the user's Windows clipboard. Send DOM clipboard
# events with a private DataTransfer unless a real clipboard test is requested.
native_clipboard = sys.platform != "win32" or os.getenv("QINGHUI_SYSTEM_CLIPBOARD") == "1"


def clipboard(page, action):
    if native_clipboard:
        page.keyboard.press({"copy": "Control+c", "cut": "Control+x", "paste": "Control+v"}[action])
    else:
        page.evaluate("""action => {
            if (action !== 'paste') window.testClipboard = new DataTransfer()
            document.dispatchEvent(new ClipboardEvent(action, {
                clipboardData: window.testClipboard, cancelable: true
            }))
        }""", action)


def test():
 with sync_playwright() as p, launch(p) as browser:
  permissions=['clipboard-read','clipboard-write'] if native_clipboard else []
  page=browser.new_page(viewport={'width':1280,'height':720},permissions=permissions)
  page.set_default_timeout(10000)
  errors=[]
  page.on("pageerror",lambda e: errors.append(str(e)))
  page.add_init_script("""window.chrome ??= {}
    window.chrome.webview = Object.assign(new EventTarget(), {
      postMessage(state) {
        window.saveState = state
        if (state.startsWith('fullscreen-')) this.dispatchEvent(new MessageEvent('message', {data: state}))
      }
    })""")
  page.route("https://qinghui.invalid/",lambda route: route.fulfill(path=str(Path(__file__).resolve().parents[1]/'dist/index.html'),content_type='text/html'))
  page.goto("https://qinghui.invalid/")
  legacy_project(page)
  def act(name):page.locator('[data-act="'+name+'"]').first.click()
  def save():
   with page.expect_download() as dl:act('save')
   return json.loads(dl.value.path().read_bytes())
  def objects():return save()['boards'][1]['objects']
  def field(prop,value):
   loc=page.locator('[data-prop="'+prop+'"]')
   loc.fill(str(value));loc.press('Enter')
  press=page.keyboard.press
  page.mouse.dblclick(350,246)
  page.locator('#editor').fill('江山如画')
  act('toggle:italic')
  assert page.locator('[data-act="toggle:italic"]').get_attribute('class')=='active'
  page.locator('[data-prop="size"]').fill("165")
  page.locator('[data-prop="leading"]').click()
  assert page.evaluate("document.activeElement.dataset.prop")=='leading'
  assert save()['boards'][0]['objects'][4]['text']=='江山如画'
  for i in range(3):press('Control+z')
  assert save()['boards'][0]['objects'][4]['text']=='山野漫游'

  # A delayed WebView2 reply must not mark newer, uncommitted typing clean.
  def save_title(text):
   with page.expect_download() as dl:press('Control+s')
   assert json.loads(dl.value.path().read_bytes())['boards'][0]['objects'][4]['text']==text
  def saved_reply(filename):
   return page.evaluate("""name => {
     chrome.webview.dispatchEvent(new MessageEvent('message', {data: 'saved:' + name}))
     return window.saveState
   }""", filename)
  page.mouse.dblclick(350,246)
  page.locator('#editor').fill('新标题')
  save_title('新标题')
  page.mouse.dblclick(350,246)
  page.locator('#editor').fill('继续输入')
  assert saved_reply('旧版.qinghui')=='dirty'
  save_title('继续输入')
  assert saved_reply('新版.QINGHUI')=='clean'
  print('PASS Ctrl+S during text editing and delayed WebView2 save replies')

  page.locator('#tabs button').last.click()
  press('t')
  page.mouse.click(276,220)
  page.locator('#editor').fill('欢迎\nHello world!')
  press('Control+Enter')
  field('size',32);field('leading',1.7);field('spacing',2)
  act('toggle:bold');act('toggle:underline');act('justify:center');act('paint:fill:#ff5959')
  o=objects()[0]

  assert o['bold'] and o['align']=='center' and o['fill']=='#ff5959' and o['leading']==1.7 and o['size']==32 and o['underline']
  clipboard(page,'copy');clipboard(page,'paste')
  page.wait_for_timeout(250)
  data=objects()
  print('copy paste',len(data))
  assert len(data)==2 and data[0]['text']==data[1]['text'] and data[1]['bold']
  clipboard(page,'cut')
  assert len(objects())==1
  clipboard(page,'paste');page.wait_for_timeout(100)
  assert len(objects())==2
  press('Alt+ArrowRight')
  assert abs(objects()[-1]['x']-data[1]['x']-20.1)<.001
  press('Delete')
  assert len(objects())==1
  press('Escape')
  field('w',1900);field('h',2600)
  assert save()['boards'][1]['h']==2600
  act('swap');assert save()['boards'][1]['w']==2600
  act('switch:grid');assert save()['grid']
  act('plus');assert save()['boards'][1]['zoom']>0
  act('fit');assert not save()['boards'][1]['zoom']
  press('a');page.mouse.move(380,380);page.mouse.down();page.mouse.move(180,450,steps=8);page.mouse.up()
  data=objects();assert data[-1]['type']=='arrow' and data[-1]['flipX'] and data[-1]['flipY']

  page.evaluate("""native => {
    if (native) return navigator.clipboard.writeText('剪贴板测试')
    window.testClipboard = new DataTransfer()
    window.testClipboard.setData('text/plain', '剪贴板测试')
  }""", native_clipboard)
  clipboard(page,'paste');page.wait_for_timeout(180)
  assert objects()[-1]['text']=='剪贴板测试'
  page.evaluate('''async native=>{
    const canvas=document.createElement("canvas")
    canvas.width=256;canvas.height=128
    const blob=await new Promise(resolve=>canvas.toBlob(resolve))
    if (native) return navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
    window.testClipboard = new DataTransfer()
    window.testClipboard.items.add(new File([blob], 'test.png', {type: 'image/png'}))
  }''', native_clipboard)
  clipboard(page,'paste');page.locator('[data-act="replace"]').wait_for()
  assert objects()[-1]['type']=='image'
  assert not errors,errors
  print('Text and clipboard checks passed', '(system)' if native_clipboard else '(DOM events)')
if __name__=='__main__':test()
