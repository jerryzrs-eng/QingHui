"""Text, clipboard, object creation and view keyboard smoke test."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, tempfile, os

def test():
 with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
  browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
  page=browser.new_page(viewport={'width':1280,'height':720},permissions=['clipboard-read','clipboard-write'])
  page.set_default_timeout(10000)
  errors=[]
  page.on("pageerror",lambda e: errors.append(str(e)))
  page.route("https://qinghui.invalid/",lambda route: route.fulfill(path=str(Path(__file__).resolve().parents[1]/'dist/index.html'),content_type='text/html'))
  page.goto("https://qinghui.invalid/")
  page.wait_for_selector('#tabs .active')
  def act(name):page.locator('[data-act="'+name+'"]').first.click()
  def save():
   with page.expect_download() as dl:act('save')
   return json.loads(Path(dl.value.path()).read_text())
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
  page.locator('#tabs button').last.click()
  press('t')
  page.mouse.click(276,220)
  page.locator('#editor').fill('欢迎\nHello world!')
  press('Control+Enter')
  field('size',32);field('leading',1.7);field('spacing',2)
  act('toggle:bold');act('toggle:underline');act('justify:center');act('paint:fill:#ff5959')
  o=objects()[0]

  assert o['bold'] and o['align']=='center' and o['fill']=='#ff5959' and o['leading']==1.7 and o['size']==32 and o['underline']
  press('Control+c');press('Control+v')
  page.wait_for_timeout(250)
  data=objects()
  print('copy paste',len(data))
  assert len(data)==2 and data[0]['text']==data[1]['text'] and data[1]['bold']
  press('Control+x')
  assert len(objects())==1
  press('Control+v');page.wait_for_timeout(100)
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

  page.evaluate("navigator.clipboard.writeText('剪贴板测试')")
  press('Control+v');page.wait_for_timeout(180)
  assert objects()[-1]['text']=='剪贴板测试'
  page.evaluate('''async()=>{
    const canvas=document.createElement("canvas")
    canvas.width=256;canvas.height=128
    const blob=await new Promise(resolve=>canvas.toBlob(resolve))
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
  }''')
  press('Control+v');page.locator('[data-act="replace"]').wait_for()
  assert objects()[-1]['type']=='image'
  assert not errors,errors
  print('Text and clipboard checks passed')
  browser.close()
if __name__=='__main__':test()
