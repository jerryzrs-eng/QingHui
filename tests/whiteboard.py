"""Exercise the built whiteboard in a browser and with a simulated WebView2 host."""
import io
import json
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch, legacy_project

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"
VIEWPORT = {"width": 1440, "height": 900}


def open_app(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(10000)
    page.goto(URL)
    legacy_project(page)
    expect(page.locator("#tabs button")).to_have_count(2)


def browser_fullscreen(page):
    open_app(page)
    page.locator("#tabs button").last.click()
    switch = page.get_by_role("switch", name="显示点阵")

    def check_dots(visible):
        expect(switch).to_have_attribute("aria-checked", str(visible).lower())
        sample = page.screenshot(clip={"x": 410, "y": 250, "width": 144, "height": 120})
        with Image.open(io.BytesIO(sample)) as crop:
            # A sparse pattern changes a small fraction of a blank canvas. A
            # line grid or the old permanently dotted backdrop fails this test.
            count = crop.width * crop.height - max(n for n, _ in crop.getcolors())
            assert (0 < count < crop.width * crop.height * 0.07) if visible else count == 0, count

    check_dots(False)
    switch.click()
    check_dots(True)
    page.locator('footer [data-act="zoomMenu"]').click()
    page.locator('#menu [data-act="zoom:0.25"]').click()
    expect(page.locator("#paper")).to_have_css("background-size", "12px 12px")
    switch.click()
    page.locator('header [data-act="whiteboard"]').click()
    page.wait_for_function("() => !!document.fullscreenElement")
    expect(page.locator("body.whiteboard #dock")).to_be_visible()
    expect(page.locator('#dock [data-act="minimize"]')).to_have_count(0)
    page.locator('#dock [data-act="more"]').click()
    page.locator('#menu [data-act="boardProps"]').click()
    check_dots(True)
    switch.click()
    check_dots(False)
    page.evaluate("document.exitFullscreen()")
    expect(page.locator("body.whiteboard")).to_have_count(0)
    expect(page.locator("header")).to_be_visible()
    expect(switch).to_have_attribute("aria-checked", "false")
    with page.expect_download() as event:
        page.keyboard.press("Control+s")
    doc = json.loads(event.value.path().read_bytes())
    assert doc["boardDots"] is False and doc["grid"] is False
    print("PASS toggle dots in both layouts, zoom, browser fullscreen and external exit")


def touch_controls(page):
    open_app(page)
    tap = lambda action, root="#dock": page.locator(f'{root} [data-act="{action}"]:visible').tap()
    page.locator("#tabs button").last.tap()
    tap("whiteboard", "header")
    expect(page.locator("#dock")).to_be_visible()
    tap("more")
    tap("tool:rect", "#menu")
    page.touchscreen.tap(190, 230)
    tap("more")
    tap("boardProps", "#menu")
    panel = page.locator("aside #panel")
    expect(panel.locator('[data-act^="paint:fill:"]:visible')).to_have_count(6)
    expect(panel.locator('[data-act^="paint:stroke:"]:visible')).to_have_count(6)
    expect(panel.locator("[data-hex], [data-layer], [data-act=lock], [data-act=front]")).to_have_count(0)
    tap("paint:fill:#ffcf45", "#panel")
    tap("lineSize:7", "#panel")
    expect(panel.locator('[data-prop="sw"]')).to_have_value("7")
    tap("boardProps", "#panel")
    tap("tool:eraser")
    tap("tool:eraser")
    tap("eraseSize:56", "#menu")
    page.touchscreen.tap(190, 230)
    with page.expect_download() as event:
        page.keyboard.press("Control+s")
    rect, = json.loads(event.value.path().read_bytes())["boards"][1]["objects"]
    assert rect["fill"] == "#ffcf45" and rect["sw"] == 7 and rect["cuts"][0]["r"] == 28
    tap("boardMenu")
    tap("whiteboard", "#menu")
    expect(page.locator("#dock")).to_be_hidden()
    print("PASS touch input on compact dock, color and line presets and eraser tap")


def exercise(page):
    page.add_init_script("""window.chrome ??= {}
        window.fullscreenRequests = []
        window.closeRequests = []
        window.chrome.webview = Object.assign(new EventTarget(), {
          postMessage(data) {
            if (['close', 'exit-confirmed', 'exit-cancelled'].includes(data)) closeRequests.push(data)
            if (data === 'close') this.dispatchEvent(new MessageEvent('message', {data: 'confirm-exit'}))
            if (data !== 'fullscreen-on' && data !== 'fullscreen-off') return
            fullscreenRequests.push(data)
            this.dispatchEvent(new MessageEvent('message', {data}))
          }
        })""")
    open_app(page)
    fullscreen_cycle = ["fullscreen-on", "fullscreen-off"]
    assert page.evaluate("fullscreenRequests") == fullscreen_cycle
    key = page.keyboard.press
    tabs = page.locator("#tabs button")
    menu = page.locator("#menu")
    dock = page.locator("#dock")
    submit = page.locator("dialog .primary")

    def click(action, scope="#dock"):
        page.locator(f'{scope} [data-act="{action}"]').click()

    def download(action):
        with page.expect_download() as event:
            action()
        return event.value.path().read_bytes()

    def save():
        return json.loads(download(lambda: key("Control+s")))

    def transparent_png():
        key("Control+e")
        expect(page.locator("#exportRange")).to_have_value("view")
        page.check("#alpha")
        with Image.open(io.BytesIO(download(submit.click))) as image:
            assert image.format == "PNG" and image.size == (1440, 900)
            return image.convert("RGBA")

    def drag(start, end):
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(*end, steps=12)
        page.mouse.up()

    def eraser(mode):
        click("tool:select")
        click("tool:eraser")
        expect(menu).to_be_hidden()
        click("tool:eraser")
        click("eraseMode:" + mode, "#menu")

    # A non-default editor view must survive a round trip through fullscreen.
    click("zoomMenu", "footer")
    click("zoom:0.5", "#menu")
    click("tool:hand", "nav")
    click("layers", "aside")
    original = save()
    key("F11")
    expect(page.locator("body.whiteboard")).to_have_count(1)
    expect(dock).to_be_visible()
    expect(page.locator("header:visible, nav:visible, aside:visible, footer:visible")).to_have_count(0)
    assert dock.bounding_box()["y"] > VIEWPORT["height"] * 0.8
    expect(dock.locator('[data-act="tool:pen"]')).to_have_attribute("aria-pressed", "true")
    paper = page.locator("#paper")
    fitted = paper.bounding_box()["width"]
    prompt = page.locator("#exitPrompt")
    click("close")
    expect(prompt.locator("button")).to_have_text(["返回", "退出轻绘"])
    expect(prompt.locator("button").first).to_be_focused()
    prompt.locator("button").first.click()
    expect(prompt).to_have_count(0)
    expect(dock).to_be_visible()
    assert page.evaluate("closeRequests") == ["close", "exit-cancelled"]
    click("boardMenu")
    click("plus", "#menu")
    assert paper.bounding_box()["width"] > fitted
    key("F11")
    expect(dock).to_be_hidden()
    for selector in ("header", "nav", "aside", "footer", "nav .active[data-act='tool:hand']",
                     "aside .active[data-act='layers']"):
        expect(page.locator(selector)).to_be_visible()
    expect(page.locator("#percent")).to_contain_text("50%")
    assert save() == original
    assert page.evaluate("fullscreenRequests") == fullscreen_cycle * 2
    print("PASS F11, WebView2 messages and editor view restoration")

    key("Tab")
    expect(page.locator("aside")).to_be_hidden()
    click("whiteboard", "header")
    expect(dock).to_be_visible()
    expect(dock.locator('[data-act="next"]')).to_be_enabled()
    expect(dock.locator('[data-act="add"]')).to_have_count(0)
    click("pages")
    click("add", "#menu")
    click("close")
    expect(prompt.locator("button")).to_have_text(["返回", "不保存退出"])
    prompt.locator(".danger").click()
    expect(prompt).to_have_count(0)
    assert page.evaluate("closeRequests.slice(-2)") == ["close", "exit-confirmed"]
    assert page.evaluate("fullscreenRequests.at(-1)") == "fullscreen-on"
    print("PASS whiteboard closes the app with confirmation for clean and modified projects")
    doc = save()
    board = doc["boards"][-1]
    assert doc["boards"][:-1] == original["boards"]
    assert doc["active"] == board["id"] and not board["objects"]
    assert board["infinite"]
    assert (board["w"], board["h"], board["bg"]) == (1440, 900, "#0f1b27")
    # This new page maps one project pixel to one CSS pixel.
    assert paper.bounding_box() == {"x": 0, "y": 0, **VIEWPORT}
    expect(dock.locator('[data-act="next"]')).to_have_count(0)
    expect(dock.locator('[data-act="add"]')).to_be_enabled()
    click("prev")
    # Viewing a blank white page previews the dark background. Only drawing commits it.
    assert save() == {**doc, "active": doc["boards"][-2]["id"]}
    drag((300, 300), (450, 300))
    written = save()["boards"][-2]
    stroke, = written["objects"]
    assert written["bg"] == board["bg"] and stroke["type"] == "pen" and stroke["stroke"] == "#ffffff"
    assert stroke["autoInk"]
    click("boardMenu")
    click("boardSetup", "#menu")
    click("paint:bg:#ffffff", "#panel .wb-row")
    page.keyboard.press("Escape")
    light = save()["boards"][-2]
    assert light["bg"] == "#ffffff" and light["objects"][0]["stroke"] == "#1c293b"
    click("undo")
    assert save()["boards"][-2] == written
    print("PASS auto black/white ink follows background and undo")
    click("undo")
    assert save()["boards"] == doc["boards"]
    click("next")
    assert save()["active"] == board["id"]
    click("pages")
    expect(menu.locator('[data-act^="tab:"]')).to_have_count(3)
    click("tab:" + original["active"], "#menu")
    assert save()["active"] == original["active"]
    click("more")
    expect(menu.locator('[data-act="boardSetup"]')).to_have_count(0)
    click("boardProps", "#menu")
    expect(page.locator('#panel [data-prop="w"]')).to_be_visible()
    click("boardProps", "#panel")
    click("pages")
    click("tab:" + board["id"], "#menu")
    click("more")
    click("boardProps", "#menu")
    expect(page.locator('#panel [data-act="homeView"]')).to_be_visible()
    expect(page.locator('#panel [data-prop="w"]')).to_have_count(0)
    expect(page.locator('[data-act="layers"]:visible, [data-layer]:visible, [data-hex]:visible')).to_have_count(0)
    click("boardProps", "#panel")
    expect(page.locator("#panel")).to_be_hidden()
    print("PASS fullscreen new page, unchanged existing pages, page list and simplified properties")

    # Stack a pen stroke, a rectangle, an image and text in separate horizontal bands.
    click("more")
    click("tool:rect", "#menu")
    drag((360, 180), (1080, 320))
    click("more")
    click("tool:text", "#menu")
    page.mouse.click(635, 560)
    page.fill("#editor", "MMMMMMMM")
    key("Control+Enter")
    image = io.BytesIO()
    Image.new("RGB", (200, 100), (32, 64, 220)).save(image, "PNG")
    click("more")
    with page.expect_file_chooser() as chooser:
        click("tool:image", "#menu")
    chooser.value.set_files({"name": "blue.png", "mimeType": "image/png", "buffer": image.getvalue()})
    page.wait_for_function("""() => document.querySelector('#surface').getContext('2d')
        .getImageData(720, 450, 1, 1).data[2] === 220""")
    click("tool:select")
    click("tool:pen")
    expect(menu).to_be_hidden()
    click("tool:pen")
    colors = menu.locator('[data-act^="ink:"]:visible')
    expect(colors).to_have_count(5)
    expect(colors.first).to_have_attribute("data-act", "ink:auto")
    expect(menu.locator('[data-act^="penSize:"]').first).to_be_visible()
    click("palette", "#menu")
    expect(colors.nth(6)).to_be_visible()
    color = colors.last.get_attribute("data-act").split(":")[1]
    colors.last.click()
    click("tool:pen")
    click("penSize:11", "#menu")
    drag((360, 100), (1080, 100))
    before = save()["boards"][-1]["objects"]
    assert [o["type"] for o in before] == ["rect", "text", "image", "pen"]
    assert (before[-1]["stroke"], before[-1]["sw"]) == (color, 11)
    painted = transparent_png()
    assert painted.getpixel((720, 450)) == (32, 64, 220, 255)
    assert painted.crop((700, 560, 740, 630)).getbbox(), "Missing text under eraser path"

    eraser("pixel")
    drag((720, 40), (720, 680))
    erased = transparent_png()
    for y in (100, 250):
        assert painted.getpixel((720, y))[3] > 0
        assert erased.getpixel((720, y))[3] == 0, "No transparent gap"
        for x in (500, 940):
            assert erased.getpixel((x, y)) == painted.getpixel((x, y))
            assert erased.getpixel((x, y))[3] > 0
    protected = (0, 360, 1440, 900)
    assert erased.crop(protected) == painted.crop(protected), "Erased text or image"
    click("undo")
    assert transparent_png() == painted
    click("redo")
    assert transparent_png() == erased
    print("PASS pixel eraser cuts ink and shapes only, one undo per drag, transparent PNG")

    click("tool:select")
    drag((500, 250), (560, 250))
    moved = transparent_png()
    assert moved.getpixel((720, 250))[3] and not moved.getpixel((780, 250))[3]
    click("undo")
    eraser("object")
    drag((500, 40), (500, 350))
    assert save()["boards"][-1]["objects"] == before[1:3]
    click("undo")
    assert transparent_png() == erased
    # The object eraser can also remove text and images. Their pixel content
    # survived the pixel eraser in the same location earlier in the exercise.
    drag((720, 375), (720, 670))
    assert [o["type"] for o in save()["boards"][-1]["objects"]] == ["rect", "pen"]
    click("undo")
    assert transparent_png() == erased
    click("boardMenu")
    raw = download(lambda: click("save", "#menu"))
    saved = json.loads(raw)
    assert saved["boards"][:-1] == original["boards"]
    assert saved["boards"][-1]["objects"][1:3] == before[1:3]
    key("F11")
    expect(page.locator("body.whiteboard")).to_have_count(0)
    expect(page.locator("header")).to_be_visible()
    expect(page.locator("aside")).to_be_hidden()
    assert page.evaluate("fullscreenRequests") == fullscreen_cycle * 3
    click("add", "footer")
    expect(tabs).to_have_count(4)
    page.locator("#file").set_input_files({
        "name": "白板.qinghui", "mimeType": "application/octet-stream", "buffer": raw
    })
    submit.click()
    expect(tabs).to_have_count(3)
    assert save() == saved
    # The viewport export must use the same 1440 × 900 whiteboard camera.
    key("F11")
    expect(dock).to_be_visible()
    assert transparent_png() == erased
    print("PASS moving erased shapes, object eraser, collapsed sidebar and project round trip")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        for check in (exercise, browser_fullscreen, touch_controls):
            touch = check == touch_controls
            size = {"width": 840, "height": 540} if touch else VIEWPORT
            with browser.new_page(viewport=size, has_touch=touch) as page:
                errors = []
                page.on("pageerror", lambda error: errors.append(error.stack))
                check(page)
                assert not errors, errors
