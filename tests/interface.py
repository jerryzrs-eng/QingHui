"""Regression checks for selection frames, plain canvas tabs and the exit dialog."""
import io
import json
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import enter_editor, launch


def exercise(page):
    page.add_init_script("""window.chrome ??= {}
        window.hostMessages = []
        window.chrome.webview = Object.assign(new EventTarget(), {
          postMessage(value) {
            hostMessages.push(value)
            if (value.startsWith('fullscreen-')) this.dispatchEvent(new MessageEvent('message', {data: value}))
          }
        })""")
    url = "https://qinghui.invalid/"
    index = Path(__file__).resolve().parents[1] / "dist" / "index.html"
    page.route(url, lambda route: route.fulfill(path=index, content_type="text/html"))
    page.goto(url)
    page.set_default_timeout(8000)
    enter_editor(page)
    page.locator('footer [data-act="add"]').click()
    key = page.keyboard.press
    tabs = page.locator("#tabs button")
    expect(tabs).to_have_count(2)
    expect(page.locator("#tabs svg, #tabs .dots")).to_have_count(0)
    tabs.last.click()
    tabs.last.dblclick()
    page.fill("#newName", "文字排版")
    key("Enter")
    expect(tabs.last).to_have_text("文字排版")
    tabs.last.click(button="right")
    expect(page.locator('#menu [data-act="cloneTab"]')).to_be_visible()
    key("Escape")
    print("PASS name-only tabs, double-click rename and right-click menu")

    def field(prop, value):
        el = page.locator(f'#panel [data-prop="{prop}"]')
        el.fill(str(value))
        el.press("Enter")

    def drag(x1, y1, x2, y2):
        page.mouse.move(x + x1, y + y1)
        page.mouse.down()
        page.mouse.move(x + x2, y + y2, steps=6)
        page.mouse.up()

    def download(action):
        with page.expect_download() as event:
            action()
        return event.value.path().read_bytes()

    def text_object():
        doc = json.loads(download(lambda: key("Control+s")))
        return doc["boards"][1]["objects"][0]

    def ink():
        key("Control+e")
        page.check("#alpha")
        image = Image.open(io.BytesIO(download(page.locator("dialog .primary").click)))
        return image.getchannel("A").getbbox()

    field("w", 960)
    field("h", 600)
    page.locator('[data-act="zoomMenu"]').click()
    page.locator('[data-act="zoom:1"]').click()
    paper = page.locator("#paper").bounding_box()
    x, y = paper["x"], paper["y"]
    key("t")
    drag(100, 80, 480, 100)
    editor = page.locator("#editor")
    editor.fill("轻绘图文自动换行")
    key("Control+Enter")
    field("spacing", 2)
    wide = text_object()
    assert (wide["w"], wide["h"], wide["size"]) == (380, 20, 40)
    left, top, right, bottom = ink()
    assert 100 <= left < right <= 480 and 100 < bottom < 150
    # A corner drag used to scale the font and expand the frame to the text.
    drag(480, 100, 240, 110)
    narrow = text_object()
    assert (narrow["w"], narrow["h"], narrow["size"], narrow["spacing"]) == (140, 30, 40, 2)
    left, top, right, bottom = ink()
    assert 100 <= left < right <= 240 and bottom > 210, (left, top, right, bottom)
    key("Escape")
    page.mouse.dblclick(x + 115, y + 210)
    expect(editor).to_have_value(wide["text"])
    assert editor.bounding_box()["height"] > 140
    key("Control+Enter")
    field("h", 8)
    assert text_object()["h"] == 8
    field("w", 380)
    assert ink()[3] < 150 and text_object()["size"] == 40
    # Scale the text and a second object together from a group corner.
    key("r")
    drag(500, 200, 600, 300)
    key("Control+a")
    key("Control+g")
    drag(600, 300, 350, 190)
    grouped = text_object()
    assert grouped["groups"] and grouped["w"] == 190 and grouped["h"] == 4
    assert (grouped["size"], grouped["spacing"]) == (40, 2)
    print("PASS text frame and group scaling, vertical overflow editing and horizontal wrap in PNG")

    def request_exit():
        page.evaluate("""chrome.webview.dispatchEvent(
          new MessageEvent('message', {data:'confirm-exit'}))""")

    prompt = page.locator("#exitPrompt")
    def closed(value):
        expect(prompt).to_have_count(0)
        assert page.evaluate("hostMessages.at(-1)") == value

    key("Control+e")
    request_exit()
    request_exit()
    expect(prompt).to_have_count(1)
    expect(prompt.locator("button")).to_have_text(["返回", "不保存退出"])
    expect(prompt.locator("button").first).to_be_focused()
    key("Enter")
    closed("exit-cancelled")
    expect(page.locator("#format")).to_be_visible()
    key("Escape")
    request_exit()
    key("Delete")
    key("Escape")
    closed("exit-cancelled")
    assert text_object()["text"] == wide["text"]
    request_exit()
    prompt.locator(".danger").click()
    closed("exit-confirmed")
    print("PASS exit confirmation, cancel by default, Escape, modal isolation and discard")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda exc: errors.append(exc.stack))
        exercise(page)
        assert not errors, errors
