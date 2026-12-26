"""Fault injection only in a private browser. Never touch the normal WebView2 profile."""
import json
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import URL, INDEX, save

READ = """key => new Promise((resolve,reject) => {
 const request = indexedDB.open('qinghui')
 request.onsuccess = () => {
   const db=request.result
   const read=db.transaction('draft').objectStore('draft').get(key)
   read.onsuccess=()=>{ db.close(); resolve(read.result == null ? null : JSON.parse(JSON.stringify(read.result))) }
   read.onerror=reject
 }
})"""

SET = """([key,value]) => new Promise((resolve,reject)=>{
 const request=indexedDB.open('qinghui')
 request.onsuccess=()=>{
   const db=request.result, tx=db.transaction('draft','readwrite')
   tx.objectStore('draft').put(value,key)
   tx.oncomplete=()=>{db.close();resolve()}
   tx.onabort=reject
 }
})"""


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.add_init_script("""window.chrome ??= {}
      window.chrome.webview = Object.assign(new EventTarget(), {postMessage(data) {
        if (data==='dirty'||data==='clean') window.lastState=data
      }})
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(data,key) {
        if (key==='doc' && window.fault==='quota') throw new DOMException('full','QuotaExceededError')
        const request=put.apply(this,arguments)
        if (key==='doc' && window.fault==='abort') this.transaction.abort()
        return request
      }""")
    page.set_default_timeout(8000)
    page.goto(URL)
    find = page.locator
    saved, alert = find('#saved'), find('#saveWarning')
    expect(saved).to_have_text('已自动保存')

    def menu(action):
        find('#dock [data-act="boardMenu"]').click()
        find(f'#menu [data-act="{action}"]').click()

    def submit():
        find('dialog .primary').click()
        expect(find('dialog')).to_be_hidden()

    def backup():
        menu('previousDraft')
        expect(find('.draft-details')).to_be_visible()

    def read(key):
        return page.evaluate(READ, key)

    page.mouse.click(150, 211)
    expect(saved).to_have_text('已自动保存')
    assert page.evaluate('lastState') == 'dirty'
    find('#dock [data-act="boardMenu"]').click()
    expect(find('.save-labels')).to_contain_text('草稿已保存到本机')
    expect(find('.save-labels')).to_contain_text('工程有未保存的更改')
    page.keyboard.press('Escape')
    a = save(page)
    assert read('doc') == a
    page.evaluate("chrome.webview.dispatchEvent(new MessageEvent('message',{data:'saved:A.qinghui'}))")
    expect(saved).to_have_text('已自动保存')
    assert page.evaluate('lastState') == 'clean'
    find('#dock [data-act="boardMenu"]').click()
    expect(find('.save-labels')).to_contain_text('工程文件已保存')
    page.keyboard.press('Escape')

    page.mouse.click(451, 220)
    menu('new')
    submit()
    prior = read('previous')
    assert len(prior['boards'][0]['objects']) == 2
    # An empty new document cannot displace the last useful recovery.
    menu('new')
    submit()
    assert read('previous') == prior
    page.keyboard.press('Control+t')
    page.mouse.click(315, 280)
    b = save(page)
    backup()
    expect(find('.draft-details')).to_contain_text('1 页')
    submit()
    assert save(page) == prior
    assert read('previous') == b
    assert page.evaluate('lastState') == 'dirty'
    page.reload()
    expect(saved).to_have_text('已自动保存')
    assert save(page) == prior and page.evaluate('lastState') == 'dirty'
    backup()
    expect(find('.draft-details')).to_contain_text('2 页')
    submit()
    assert save(page) == b and read('previous') == prior
    print('PASS backup before switch, metadata, empty document, swap, dirty state and restart')

    for fault in ('quota', 'abort'):
        page.evaluate('v=>window.fault=v', fault)
        menu('new')
        submit()
        expect(alert).to_be_visible()
        assert save(page) == b and read('doc') == b and read('previous') == prior
        page.mouse.click(314, 223)
        expect(saved).to_have_text('自动保存失败')
        expect(alert).to_be_visible()
        with page.expect_download() as event:
            alert.locator('button').click()
        manual = json.loads(event.value.path().read_bytes())
        assert len(manual['boards'][1]['objects']) == 2
        assert read('doc') == b and read('previous') == prior
        # A real reload drops the unsuccessful transaction and in-memory edit.
        page.reload()
        expect(saved).to_have_text('已自动保存')
        assert save(page) == b and read('previous') == prior
        expect(alert).to_be_hidden()
    print('PASS sync quota failure, async abort, manual save and rollback to last committed draft')

    page.evaluate('window.fault="quota"')
    page.mouse.click(155, 243)
    expect(alert).to_be_visible()
    page.wait_for_timeout(2900)
    expect(alert).to_be_visible()
    page.evaluate('window.fault=null')
    page.mouse.click(166, 213)
    expect(saved).to_have_text('已自动保存')
    expect(alert).to_be_hidden()
    c = save(page)
    find('#file').set_input_files(dict(name='bad.qinghui', mimeType='application/json', buffer=b'{'))
    expect(find('#toast')).to_contain_text('无法打开')
    assert save(page) == c and read('previous') == prior
    find('#file').set_input_files(dict(name='a.qinghui', mimeType='application/json', buffer=json.dumps(a).encode()))
    submit()
    assert read('doc') == a and read('previous') == c
    print('PASS persistent warning, retry, malformed file rejection and open backup')

    page.evaluate(SET, ['doc', {'invalid': True}])
    page.reload()
    expect(alert).to_contain_text('损坏')
    page.mouse.click(222, 111)
    page.wait_for_timeout(650)
    assert read('doc') == {'invalid': True} and read('previous') == c
    backup()
    submit()
    expect(alert).to_be_hidden()
    assert save(page) == c
    backup()
    find('[data-act=forgetDraft]').click()
    page.keyboard.press('Escape')
    assert read('previous') is not None
    backup()
    find('[data-act=forgetDraft]').click()
    submit()
    assert read('previous') is None and read('previousInfo') is None
    assert read('doc') == c
    print('PASS corrupt startup protection, backup recovery and explicit removal')
    # No idle pause during the first five seconds. The debounce must still
    # save completed strokes without treating partial input as committed.
    page.clock.install()
    for _ in range(27):
        page.mouse.click(312, 442)
        page.clock.fast_forward(200)
    count = lambda doc: sum(len(board['objects']) for board in doc['boards'])
    assert count(read('doc')) > count(c)
    page.clock.fast_forward(400)
    expect(saved).to_have_text('已自动保存')
    assert read('doc') == save(page)
    print('PASS autosave during sustained writing without idle periods')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720})
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
