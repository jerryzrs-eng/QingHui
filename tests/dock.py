"""Exercise the native dock across monitor changes, fractional DPI and long page counters."""
import json
import uuid
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.add_init_script("""window.chrome ??= {}
        window.chrome.webview = Object.assign(new EventTarget(), {postMessage() {}})""")
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(7000)
    page.goto(URL)
    dock = page.locator("#dock")
    expect(dock.locator('[data-act="minimize"]')).to_be_visible()
    expect(dock.locator(".wb-center .wb-group:first-child button")).to_have_text(["书写", "擦除", "选择", "抓手", "撤销", "恢复"])
    tools = dock.locator(".wb-center .wb-group:last-child button")
    expect(tools).to_have_text(["线条", "箭头", "函数", "更多"])
    cdp = page.context.new_cdp_session(page)

    def resize(w, h, dpi):
        same_size = page.evaluate("([w,h]) => innerWidth === w && innerHeight === h", [w, h])
        cdp.send("Emulation.setDeviceMetricsOverride", {
            "width": w, "height": h, "deviceScaleFactor": dpi, "mobile": False,
        })
        if same_size:
            # CDP changes DPR silently at fixed viewport size. Simulate the
            # corresponding WM_DPICHANGED notification from the native host.
            page.evaluate("chrome.webview.dispatchEvent(new MessageEvent('message', {data:'scale-changed'}))")
        page.wait_for_function("""([w,h,d]) => innerWidth === w && innerHeight === h &&
            devicePixelRatio === d && document.querySelector('#surface').width === Math.round(w*d) &&
            document.querySelector('#dock').dataset.fit.startsWith([w,h,d].join('/')+'/')""", arg=[w, h, dpi])
        return measure()

    def measure():
        return dock.evaluate("""el => {
            const buttons = [...el.querySelectorAll('button')]
            const tile = el.querySelector('.wb-tile')
            const rect = node => node.getBoundingClientRect()
            const overlaps = (a,b) => a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top
            const r = rect(el)
            const base = parseFloat(getComputedStyle(document.body).getPropertyValue('--dock-base'))
            if (Math.abs(innerHeight - r.top + 8 - base) > 1) throw Error('stale reserved height')
            for (const group of [buttons, [...el.querySelectorAll('.wb-group')]]) {
                group.forEach((node, i) => {
                    const box = rect(node)
                    const minWidth = Math.max(38, Math.min(44, Math.ceil(55/devicePixelRatio)))
                    if (box.x<0 || box.y<0 || box.right>innerWidth || box.bottom>innerHeight ||
                        box.width<minWidth || box.height<44 || group.slice(i+1).some(n=>overlaps(rect(n),box)))
                        throw Error(innerWidth + ' overlap or small target ' + node.outerHTML.slice(0,100))
                    const title = node.querySelector('span')
                    if (title && title.scrollWidth > title.clientWidth) throw Error('truncated '+title.textContent)
                })
            }
            return [+el.dataset.rows, rect(tile).width, rect(tile).height, parseFloat(getComputedStyle(tile).fontSize),
                rect(tile.querySelector('svg')).width]
        }""")

    wide = resize(1440, 900, 1)
    assert wide[:2] == [1, 64]
    for w, h, dpi in [(1093, 614, 1.25), (960, 540, 1.5), (878, 494, 1.75), (800, 600, 2)]:
        small = resize(w, h, dpi)
        assert small[0] == 1 and all(a < b for a, b in zip(small[1:], wide[1:])), small
    compact = resize(1280, 720, 1.5)
    assert compact[:2] == [1, 54] and compact[2] < wide[2], compact
    assert resize(768, 512, 2)[0] == 1
    assert resize(720, 480, 1.5)[0] == 1
    assert resize(768, 512, 1)[0] == 2
    for w in [786, 785, 780, 680, 512, 490, 488, 487, 420, 360, 320]:
        resize(w, 640, 1)
    assert resize(1024, 680, 1.25) == resize(1024, 680, 1.5)
    assert resize(1440, 900, 1) == wide
    print("PASS regrouped dock tools, shrinking labels/icons/targets, wrap and live DPI transitions")

    # Force the page counter to grow without a resize or reopening the app.
    resize(800, 600, 1)
    with page.expect_download() as event:
        page.keyboard.press("Control+s")
    doc = json.loads(event.value.path().read_bytes())
    event.value.delete()
    page1 = doc["boards"][0]
    doc["boards"] = [dict(page1, id=str(uuid.uuid4())) for _ in range(1000)]
    doc["active"] = doc["boards"][-1]["id"]
    page.locator("#file").set_input_files({"name": "pages.qinghui", "mimeType": "application/json",
                                           "buffer": json.dumps(doc).encode()})
    page.locator("dialog .primary").click()
    expect(dock.locator(".wb-pages")).to_have_text("1000 / 1000")
    assert measure()[0] == 2
    assert resize(1280, 720, 1.5) == compact
    for w in [840, 818, 546, 448, 375, 320, 720, 1280]:
        resize(w, 660, 1)
        tools.last.tap()
        menu = page.locator("#menu")
        expect(menu.locator(".wb-more")).to_be_visible()
        box, base = menu.bounding_box(), dock.bounding_box()
        assert box["x"] >= 0 and box["x"] + box["width"] <= w
        assert 0 <= box["y"] and box["y"] + box["height"] <= base["y"]
        page.keyboard.press("Escape")
    print("PASS four-digit page numbers and gallery clearance on narrow and wide displays")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1280, "height": 800}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
