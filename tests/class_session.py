"""Optional 45-minute real-time session on an isolated browser profile.
Pass --fast to execute the same sequence without waiting between batches.
"""
import sys
import time
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import URL, INDEX, STROKES, save


def session(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    expect(page.locator('#dock')).to_be_visible()
    cdp = page.context.new_cdp_session(page)
    start = time.monotonic()
    pace = 0 if '--fast' in sys.argv else 10
    for i in range(270):
        if i and i % 54 == 0:
            page.keyboard.press('Control+t')
        # 20 strokes with 20 samples each, interleaved with rest, autosaves,
        # navigation, view changes and history. Five pages, 5,400 strokes.
        page.evaluate(STROKES, 20)
        if i % 9 == 0:
            page.keyboard.press('Control+z')
            page.keyboard.press('Control+y')
            page.mouse.move(600, 240)
            page.mouse.wheel(0, 28 if i % 18 == 0 else -28)
        if i > 54 and i % 18 == 1:
            page.keyboard.press('PageUp')
            page.keyboard.press('PageDown')
        expect(page.locator('#saved')).to_have_text('已自动保存')
        expect(page.locator('#saveWarning')).to_be_hidden()
        if (i+1) % 30 == 0:
            doc = save(page)
            n = sum(len(b['objects']) for b in doc['boards'])
            assert n == (i+1)*20, n
            cdp.send('HeapProfiler.collectGarbage')
            heap = round(cdp.send('Runtime.getHeapUsage')['usedSize']/1048576, 1)
            print(f'{time.monotonic()-start:.1f}s {n} strokes, JS heap {heap} MiB', flush=True)
        assert not errors, errors
        time.sleep(max(0, start+(i+1)*pace-time.monotonic()))
    page.reload()
    expect(page.locator('#dock')).to_be_visible()
    assert save(page) == doc
    assert not errors, errors
    print(f'PASS {time.monotonic()-start:.1f}s, 5400 strokes, 5 pages and final restart')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        session(browser.new_page(viewport={'width': 1280, 'height': 720}, device_scale_factor=1.5))
