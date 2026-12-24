"""Offline integration tests for the built app.
Run npm run build, then python tests/files.py with Python packages playwright,
Pillow, PyMuPDF and Edge on Windows, Chromium on PATH or Playwright Chromium.
"""
import base64
import io
import json
from pathlib import Path

import pymupdf
from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import enter_editor, launch, legacy_project

URL = "https://qinghui.invalid/"
APP = Path(__file__).resolve().parents[1] / "dist" / "index.html"
BLUE = (32, 64, 220)
BG = (255, 175, 55)


def png(color):
    data = io.BytesIO()
    Image.new("RGB", (100, 60), color).save(data, "PNG")
    return data.getvalue()


def check_color(actual, expected):
    assert max(abs(a-b) for a, b in zip(actual, expected)) < 6, (actual, expected)


def run(page):
    def act(key, scope=""):
        return page.locator(f'{scope} [data-act="{key}"]:visible')

    def menu(key):
        act("file").click()
        act(key, "#menu").click()

    def tab_menu(key):
        page.locator("#tabs .active").click(button="right")
        act(key, "#menu").click()

    def submit():
        page.locator("dialog .primary").click()

    def download(click):
        with page.expect_download() as context:
            click()
        result = context.value
        return result.suggested_filename, result.path().read_bytes()

    def save():
        name, data = download(act("save", "header").click)
        assert name == "测试工程.qinghui", name
        return json.loads(data)

    def open_doc(doc):
        payload = doc if isinstance(doc, bytes) else json.dumps(doc).encode()
        page.locator("#file").set_input_files({
            "name": "导入.qinghui", "mimeType": "application/octet-stream", "buffer": payload
        })

    def export(fmt, scale, transparent=False):
        print("testing",fmt,scale)
        act("export", "header").click()
        page.select_option("#format", fmt)
        page.select_option("#scale", str(scale))
        if transparent:
            page.check("#alpha")
        name, data = download(submit)
        assert name == f"图文标注.{fmt}", name
        return data

    def wait_saved():
        expect(page.locator("#saved")).to_contain_text("已自动保存")

    page.set_default_timeout(15000)
    page.goto(URL)
    legacy_project(page)
    tabs = page.locator("#tabs button")
    active = page.locator("#tabs .active")
    expect(tabs).to_have_count(2)
    wait_saved()
    act("renameDoc", "header").click()
    page.fill("#newName", "测试工程")
    submit()
    tabs.nth(1).click()
    tab_menu("renameTab")
    page.fill("#newName", "图文标注")
    submit()
    expect(active).to_have_text("图文标注")
    act("paint:bg:#ffaf37").click()
    page.locator("#picture").set_input_files({
        "name": "色块.png", "mimeType": "image/png", "buffer": png(BLUE)
    })
    expect(act("replace")).to_be_visible()
    doc = save()
    board = doc["boards"][1]
    assert doc["active"] == board["id"]
    assert board["bg"] == "#ffaf37"
    assert len(board["objects"]) == 1
    key = board["objects"][0]["src"]
    assert base64.b64decode(doc["assets"][key].split(",")[1]) == png(BLUE)

    for fmt, scale in [("png", 0.5), ("jpg", 2), ("pdf", 1)]:
        data = export(fmt, scale)
        if fmt == "pdf":
            with pymupdf.open(stream=data, filetype="pdf") as pdf:
                assert len(pdf) == 1
                assert tuple(pdf[0].rect) == (0, 0, 1200, 750)
                pix = pdf[0].get_pixmap(dpi=96)
                im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        else:
            im = Image.open(io.BytesIO(data))
            assert im.format == ("PNG" if fmt == "png" else "JPEG")
        assert im.size == (1600*scale, 1000*scale)
        check_color(im.getpixel((5, 5)), BG)
        check_color(im.getpixel((im.width//2, im.height//2)), BLUE)
    im = Image.open(io.BytesIO(export("png", 1, transparent=True))).convert("RGBA")
    assert im.getpixel((0, 0))[3] == 0
    assert im.getpixel((800, 500)) == (*BLUE, 255)
    print("PASS PNG transparency, JPG and PDF page size, colors and scale")

    tab_menu("cloneTab")
    expect(tabs).to_have_count(3)
    clone = save()["boards"][2]
    assert clone["id"] != board["id"]
    assert clone["objects"][0]["id"] != board["objects"][0]["id"]
    page.keyboard.press("Control+a")
    page.keyboard.press("Delete")
    changed = save()
    assert not changed["boards"][2]["objects"]
    assert changed["boards"][1] == board
    tab_menu("removeTab")
    expect(tabs).to_have_count(2)
    page.keyboard.press("Control+z")
    expect(tabs).to_have_count(3)
    page.keyboard.press("Control+y")
    expect(tabs).to_have_count(2)
    act("add", "footer").click()
    expect(tabs).to_have_count(3)

    # Pending inspector edits must reach the project and export before blur.
    width = page.locator('[data-prop="w"]')
    width.fill("1200")
    expect(width).to_be_focused()
    name, data = download(lambda: page.keyboard.press("Control+s"))
    assert name == "测试工程.qinghui"
    assert json.loads(data)["boards"][-1]["w"] == 1200
    height = page.locator('[data-prop="h"]')
    height.fill("750")
    expect(height).to_be_focused()
    page.keyboard.press("Control+e")
    expect(page.locator("#dimension")).to_contain_text("1200 × 750")
    name, data = download(submit)
    assert name.endswith(".png") and Image.open(io.BytesIO(data)).size == (1200, 750)
    print("PASS Ctrl+S and Ctrl+E commit focused canvas size edits")

    page.locator('[data-prop="w"]').fill("20000")
    page.keyboard.press("Enter")
    act("export", "header").click()
    page.select_option("#scale", "2")
    expect(page.locator("dialog .primary")).to_be_disabled()
    page.keyboard.press("Escape")
    print("PASS independent tabs, duplicate, delete, undo/redo and export bounds")

    menu("new")
    submit()
    expect(tabs).to_have_count(1)
    open_doc(doc)
    submit()
    expect(active).to_have_text("图文标注")
    assert save() == doc
    wait_saved()
    page.reload()
    enter_editor(page)
    expect(active).to_have_text("图文标注")
    wait_saved()
    assert save() == doc

    # A rejected import must preserve both the project and its decoded image cache.
    toast = page.locator("#toast")
    open_doc(b"{")
    expect(toast).to_contain_text("无法打开")
    bad = {**doc, "assets": {**doc["assets"], key: "data:image/svg+xml;base64,PHN2Zy8+"}}
    open_doc(bad)
    expect(page.locator("dialog")).not_to_be_visible()
    assert save() == doc
    broken = "data:image/png;base64," + base64.b64encode(png(BLUE)[:24]).decode()
    open_doc({**doc, "assets": {**doc["assets"], key: broken}})
    submit()
    expect(toast).to_contain_text("图片解码失败")
    assert save() == doc
    page.locator("#picture").set_input_files({
        "name": "视频.mp4", "mimeType": "video/mp4", "buffer": b"video"
    })
    expect(toast).to_contain_text("PNG")
    assert save() == doc
    print("PASS project reload, autosave, corrupt file rejection and video rejection")

    red = (220, 26, 30)
    replacement = "data:image/png;base64," + base64.b64encode(png(red)).decode()
    open_doc({**doc, "assets": {**doc["assets"], key: replacement}})
    submit()
    wait_saved()
    result = Image.open(io.BytesIO(export("png", 1)))
    check_color(result.getpixel((800, 500)), red)
    print("PASS project with reused asset ID and changed content")

    # Subtracting near-equal coordinates must never shrink pen strokes below
    # the minimum valid dimension and make the draft impossible to reopen.
    r = page.locator("#paper").bounding_box()
    x, y = r["x"]+80, r["y"]+100
    act("tool:pen").click()
    for dx, dy in [(100, 0), (0, 100)]:
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx, y+dy, steps=5)
        page.mouse.up()
    wait_saved()
    expected = save()
    assert [o["type"] for o in expected["boards"][1]["objects"]] == ["image", "pen", "pen"]
    page.reload()
    enter_editor(page)
    expect(active).to_have_text("图文标注")
    assert save() == expected
    print("PASS horizontal and vertical pen stroke roundtrip")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = launch(p)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        page.route(URL, lambda route: route.fulfill(path=APP, content_type="text/html"))
        try:
            run(page)
            assert not errors, errors
        finally:
            if errors:
                print(*errors, sep="\n")
            browser.close()
