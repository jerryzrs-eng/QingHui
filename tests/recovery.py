"""Use an isolated browser profile and simulated clock. Never read a teacher's profile."""
import json
from playwright.sync_api import expect, sync_playwright
from browser import enter_editor, launch
from drafts import READ, SET
from long_class import INDEX, URL, save


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.add_init_script("""const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function(data, key) {
      if (window.failArchive && key === 'recovery:index') throw new DOMException('full','QuotaExceededError')
      return put.apply(this, arguments)
    }""")
    page.set_default_timeout(8000)
    page.goto(URL)
    find = page.locator
    panel = find('#recovery')
    dialog = find('dialog')
    primary = find('dialog .primary')
    entries = find('.recovery-item')
    create = find('#recoveryCreate')
    saved = find('#saved')
    expect(saved).to_have_text('已自动保存')
    page.clock.install()

    def menu(cmd='recovery', editor=False):
        find('header [data-act="file"]' if editor else '#dock [data-act="boardMenu"]').click()
        find(f'#menu [data-act="{cmd}"]').click()
        if cmd == 'recovery':
            expect(panel).to_be_visible()
            expect(create).to_be_enabled()
            assert panel.evaluate('p => p.scrollWidth <= p.clientWidth')

    def submit():
        primary.click()
        expect(dialog).to_be_hidden()

    def read(key):
        return page.evaluate(READ, key)

    def rows():
        return read('recovery:index') or []

    def wait_count(count):
        page.wait_for_function("async () => ((await (" + READ +
                               ")('recovery:index')) || []).length === " + str(count))

    def write(x):
        page.mouse.click(x, 165)
        page.clock.fast_forward(500)
        expect(saved).to_have_text('已自动保存')

    write(130)
    a = read('doc')
    menu()
    expect(find('.recovery-empty')).to_be_visible()
    create.tap()
    expect(entries).to_have_count(1)
    expect(entries.first).to_contain_text('手动')
    submit()

    write(175)
    page.clock.fast_forward(300_000)
    wait_count(2)
    assert rows()[0]['kind'] == 'timer'
    page.clock.fast_forward(600_000)
    assert len(rows()) == 2
    write(230)
    b = read('doc')
    menu('new')
    submit()
    page.clock.fast_forward(300_000)
    assert len(rows()) == 3 and rows()[0]['kind'] == 'switch'
    assert read('previous') == b
    page.reload()
    expect(saved).to_have_text('已自动保存')
    menu()
    expect(entries).to_have_count(3)
    entries.last.locator('[data-restore]').tap()
    expect(find('#recoveryConfirm')).to_contain_text('当前非空工程')
    preview = find('#recoveryConfirm canvas')
    expect(preview).to_be_visible()
    page.wait_for_function("() => document.querySelector('#recoveryConfirm canvas').width <= 168")
    submit()
    assert read('doc') == a and read('dirty') is True
    menu()
    entries.nth(1).locator('[data-restore]').click()
    submit()
    assert len(read('doc')['boards'][0]['objects']) == 2 and read('previous') == a
    print('PASS manual and periodic snapshots, idle/switch timer, restart and restore')

    recent = save(page)
    menu()
    expect(entries).to_have_count(1)
    expect(entries.first).to_contain_text('.qinghui')
    submit()
    assert save(page) == recent
    shot = dict(a, name='<button id="unsafe">')
    file = dict(name='例题.qinghui', mimeType='application/json', buffer=json.dumps(shot).encode())
    find('#file').set_input_files(file)
    submit()
    assert read('doc') == shot
    before = read('previous')
    menu()
    expect(entries).to_have_count(2)
    expect(entries.first).to_contain_text('例题.qinghui')
    entries.first.locator('[data-forget]').tap()
    find('dialog [data-act=cancel]').click()
    expect(entries).to_have_count(2)
    entries.first.locator('[data-forget]').click()
    primary.click()
    expect(entries).to_have_count(1)
    assert read('doc') == shot and read('previous') == before
    entries.first.locator('[data-restore]').tap()
    submit()
    assert read('doc') == recent and read('previous') == shot
    assert read('dirty') is True
    print('PASS file-open and save copies, deduplication, removal confirmation and independent rollback')

    enter_editor(page)
    menu(editor=True)
    find('[data-show=draft]').click()
    expect(entries.first).to_contain_text(shot['name'])
    expect(find('#unsafe')).to_have_count(0)
    old = rows()
    for _ in range(21):
        create.click()
        expect(create).to_be_enabled()
    expect(entries).to_have_count(20)
    assert len(rows()) == 21
    for row in old:
        if row['kind'] != 'file':
            assert read('recovery:copy:' + row['id']) is None
    submit()
    print('PASS editor access, escaped names, bounded list and storage eviction')

    # An optional archive can fail after the main transaction succeeds.
    prior = rows()
    page.evaluate('window.failArchive = true')
    menu('new', editor=True)
    submit()
    current = read('doc')
    assert current != recent and read('previous') == recent and rows() == prior
    menu(editor=True)
    expect(find('#recoveryStatus')).to_contain_text('未能写入')
    page.evaluate('window.failArchive = false')
    # Even if a payload has gone bad, no part of the live project is replaced.
    page.evaluate(SET, ['recovery:copy:' + prior[0]['id'], {}])
    find('[data-show=draft]').click()
    entries.first.locator('[data-restore]').click()
    submit()
    expect(find('#toast')).to_contain_text('保留当前工程')
    assert read('doc') == current and read('previous') == recent
    print('PASS optional archive quota failure and corrupt record leave current/previous pair intact')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True,
                                device_scale_factor=1.5)
        errors = []
        page.on('pageerror', lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
