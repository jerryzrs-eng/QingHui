"""Infinite pages, offscreen asset lifetime and export through the public UI."""
import io
import json
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import enter_editor, launch

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"


def exercise(page):
    page.set_default_timeout(6500)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    # Count actual decodes. A distant bitmap should be decoded again on return,
    # while staying in the same tiles should not trigger any new decoding.
    page.add_init_script("""window.decodes = 0
        const decode = HTMLImageElement.prototype.decode
        HTMLImageElement.prototype.decode = function () {
            window.decodes++
            return decode.call(this)
        }""")
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    expect(find("body.whiteboard #dock")).to_be_visible()
    expect(find("#paper")).to_have_class("dotted")
    expect(find('#dock [data-act="tool:pen"]')).to_have_attribute("aria-pressed", "true")

    def click(action, root="#dock"):
        find(f'{root} [data-act="{action}"]').click()

    def drag(x, y, dx, dy):
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=5)
        page.mouse.up()

    def save():
        with page.expect_download() as event:
            key("Control+s")
        return json.loads(event.value.path().read_bytes())

    def export(entire=False, fmt="png"):
        key("Control+e")
        expect(find("#exportRange")).to_have_value("view")
        if entire:
            find("#exportRange").select_option("all")
        find("#format").select_option(fmt)
        if fmt == "png":
            find("#alpha").check()
        with page.expect_download() as event:
            find("dialog .primary").click()
        data = event.value.path().read_bytes()
        return data if fmt == "pdf" else Image.open(io.BytesIO(data))

    def pixel(x, y, color):
        page.wait_for_function("""([x,y,rgba]) => {
            const ctx = document.querySelector('#surface').getContext('2d')
            return ctx.getImageData(x,y,1,1).data.join(',') === rgba
        }""", arg=[x, y, color])

    def home():
        click("boardMenu")
        click("boardSetup", "#menu")
        click("homeView", "#panel")
        key("Escape")

    origin, = save()["boards"]
    assert origin["infinite"] and not origin["objects"] and origin["bg"] == "#0f1b27"
    image = io.BytesIO()
    Image.new("RGB", (80, 62), "#f5096b").save(image, format="PNG")
    find("#picture").set_input_files({"name": "spot.png", "mimeType": "image/png", "buffer": image.getvalue()})
    pixel(609, 411, "245,9,107,255")
    click("tool:hand")
    for i in range(6):
        drag(152, 145, 820, 130)
    pixel(609, 411, "0,0,0,0")
    assert page.evaluate("decodes") == 1
    assert page.evaluate("""() => {
        const paper = document.querySelector('#paper').getBoundingClientRect()
        const canvas = document.querySelector('#surface')
        return paper.x === 0 && paper.y === 0 && paper.width === canvas.width &&
            paper.height === canvas.height && canvas.width === 1200 && canvas.height === 800
    }""")
    click("tool:pen")
    drag(210, 135, 240, 0)
    key("r")
    drag(575, 205, 190, 170)
    first, = save()["boards"]
    img, line, rect = first["objects"]
    assert line["x"] == -4710 and line["y"] == -645
    assert rect["x"] < -4000 and rect["y"] < 0
    assert img["x"] == 560 and first["ox"] == 4920 and first["oy"] == 780
    current = export()
    assert current.size == (1200, 800) and current.getpixel((322, 135)) == (255, 255, 255, 255)
    assert current.getpixel((600, 400))[-1] == 0
    whole = export(True)
    assert whole.width > 5300 and whole.height > 1000
    assert whole.getpixel((whole.width - 56, whole.height - 47)) == (245, 9, 107, 255)
    assert whole.getpixel((128, 19)) == (255, 255, 255, 255)
    assert export(True, "pdf").startswith(b"%PDF")
    print("PASS bounded surface, negative world coordinates, viewport and all-content PNG/PDF with distant images")

    key("Control+=")
    assert export().size == (1200, 800)
    click("tool:hand")
    drag(450, 235, -110, 40)
    before, = save()["boards"]
    assert before["zoom"] > 1
    key("Control+z")
    undo, = save()["boards"]
    assert len(undo["objects"]) == 2 and (undo["ox"], undo["oy"]) == (before["ox"], before["oy"])
    key("Control+y")
    assert save()["boards"] == [before]
    # Wait for autosave and reload at the distant location without decoding
    # the image at the origin until its tile becomes visible again.
    expect(find("#saved")).to_have_text("已自动保存")
    page.reload()
    expect(find("#dock")).to_be_visible()
    assert save()["boards"] == [before] and page.evaluate("decodes") == 0
    enter_editor(page)
    assert save()["boards"] == [before]
    key("F11")
    expect(find("#dock")).to_be_visible()
    home()
    pixel(609, 411, "245,9,107,255")
    assert page.evaluate("decodes") == 1
    click("tool:hand")
    for dx in [800, -800]:
        for i in range(6):
            drag(150 if dx > 0 else 950, 230, dx, 0)
    pixel(609, 411, "245,9,107,255")
    assert page.evaluate("decodes") == 2
    assert export().getpixel((609, 411)) == (245, 9, 107, 255)
    assert page.evaluate("decodes") == 2
    key("Control+0")
    fit, = save()["boards"]
    assert 0 < fit["zoom"] < 0.25
    assert export().getbbox()[2] > 1100
    print("PASS shared view, zoom, undo, draft recovery, bitmap eviction, origin and fit")

    home()
    click("tool:hand")
    drag(955, 581, -815, -510)
    key("o")
    page.mouse.click(855, 514)
    far, = save()["boards"]
    assert far["objects"][-1]["x"] > 1200 and far["objects"][-1]["y"] > 800
    # Exercise the same file path as a real open, with a thin panorama.
    doc = save()
    doc["boards"][0]["objects"][-1]["x"] = 1_000_000
    find("#file").set_input_files({"name": "long.qinghui", "mimeType": "application/octet-stream",
                                   "buffer": json.dumps(doc).encode()})
    find("dialog .primary").click()
    expect(find("#saved")).to_have_text("已自动保存")
    key("Control+e")
    find("#exportRange").select_option("all")
    expect(find("#dimension")).to_contain_text("已等比缩小")
    find("#format").select_option("jpg")
    with page.expect_download() as event:
        find("dialog .primary").click()
    pano = Image.open(event.value.path())
    assert pano.width == 32767 and pano.width * pano.height <= 32_000_000
    enter_editor(page)
    click("add", "footer")
    first, fixed = save()["boards"]
    assert first["infinite"] and not fixed.get("infinite") and fixed["w"] == 1600 and fixed["h"] == 1000
    key("r")
    find("#surface").click(position={"x": 370, "y": 240})
    click("zoomMenu", "footer")
    click("zoom:0.5", "#menu")
    expect(find("#saved")).to_have_text("已自动保存")
    page.reload()
    expect(find("#dock")).to_be_visible()
    expect(find("#paper")).to_have_css("width", "800px")
    click("tool:hand")
    drag(519, 310, 65, 55)
    expect(find("#saved")).to_have_text("已自动保存")
    page.reload()
    expect(find("#dock")).to_be_visible()
    expect(find("#paper")).to_have_css("left", "265px")
    assert save()["boards"][1]["ox"] == 0
    click("add")
    assert [bool(b.get("infinite")) for b in save()["boards"]] == [True, False, True]
    enter_editor(page)
    click("file", "header")
    click("new", "#menu")
    find("dialog .primary").click()
    fresh, = save()["boards"]
    assert fresh["infinite"] and not fresh["objects"]
    print("PASS positive coordinates, capped JPG, fixed and infinite page creation, new project")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1200, "height": 800})
        errors = []
        page.on("pageerror", lambda err: errors.append(err.stack))
        exercise(page)
        assert not errors, errors
