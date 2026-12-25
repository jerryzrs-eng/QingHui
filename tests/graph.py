"""Exercise multiple editable curves in a single Cartesian frame."""
import io
import json
from copy import deepcopy
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import enter_editor, launch, new_finite_project

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(10000)
    page.goto(URL)
    enter_editor(page)
    new_finite_project(page)
    submit = page.locator("dialog .primary")
    key = page.keyboard.press

    def act(action, scope="#panel"):
        page.locator(f'{scope} [data-act="{action}"]:visible').click()

    def change(name, value, kind="plot"):
        field = page.locator(f'#panel [data-{kind}="{name}"]')
        field.fill(str(value))
        field.press("Enter")

    def drag(x1, y1, x2, y2):
        paper = page.locator("#paper").bounding_box()
        page.mouse.move(paper["x"] + x1, paper["y"] + y1)
        page.mouse.down()
        page.mouse.move(paper["x"] + x2, paper["y"] + y2, steps=6)
        page.mouse.up()

    def download(action):
        with page.expect_download() as event:
            action()
        return event.value.path().read_bytes()

    def save():
        return json.loads(download(lambda: key("Control+s")))

    def frame(doc):
        obj, = next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])
        assert obj["type"] == "fnAxes"
        return obj

    def load(doc):
        page.locator("#file").set_input_files({
            "name": "多曲线.qinghui", "mimeType": "application/octet-stream", "buffer": json.dumps(doc).encode(),
        })

    def export():
        key("Control+e")
        page.check("#alpha")
        with Image.open(io.BytesIO(download(submit.click))) as png:
            return png.convert("RGBA")

    change("w", 960, "prop")
    change("h", 600, "prop")
    act("zoomMenu", "footer")
    act("zoom:1", "#menu")
    act("tool:shapes", "nav")
    page.locator("#shapeLibrary").get_by_role("button", name="函数曲线", exact=True).click()
    act("tool:fnAxes", "#shapeLibrary")
    drag(120, 120, 600, 480)
    empty = frame(save())

    act("graph:add")
    act("graph:new:fnLinear", "#menu")
    change("a", 0.5)
    change("b", 1)
    change("start", 0)
    act("quick:stroke", "#quickBar")
    act("paint:stroke:#ff615f", "#menu")
    change("sw", 4, "prop")
    dash = page.locator('#panel select[data-prop="dash"]')
    dash.select_option("dash")

    act("graph:add", "#quickBar")
    act("graph:new:fnQuadratic", "#menu")
    expect(page.locator('#panel [data-plot="xMin"], #panel [data-act="plot:axes"]')).to_have_count(0)
    change("a", 0.25)
    act("paint:stroke:#3882f6")
    change("sw", 7, "prop")
    dash.select_option("solid")
    act("graph:pick:0")
    expect(page.locator('#panel [data-plot="a"]')).to_have_value("0.5")
    expect(dash).to_have_value("dash")
    change("end", 3)
    doc = save()
    obj = frame(doc)
    line, parabola = obj["plot"]["curves"]
    assert obj == dict(empty, plot={**empty["plot"], "curves": [line, parabola]})
    assert (line["type"], line["stroke"], line["sw"], line["dash"]) == ("fnLinear", "#ff615f", 4, "dash")
    assert line["plot"] == dict(a=0.5, b=1, start=0, end=3)
    assert (parabola["type"], parabola["stroke"], parabola["sw"], parabola["dash"]) == (
        "fnQuadratic", "#3882f6", 7, "solid")
    assert parabola["plot"] == dict(a=0.25, h=0, k=0, start=-4, end=4)
    print("PASS independent coefficients, cuts and styles in one frame")

    act("graph:pick:1")
    change("a", 0)
    expect(page.locator("#toast")).to_contain_text("不能为 0")
    expect(page.locator('#panel [data-plot="a"]')).to_have_value("0.25")
    assert save() == doc
    bad = deepcopy(doc)
    frame(bad)["plot"]["curves"][1]["type"] = "fnAxes"
    load(bad)
    expect(page.locator("#toast")).to_contain_text("无法打开")
    expect(submit).to_be_hidden()
    assert save() == doc
    print("PASS invalid coefficient and nested axes rejection without changing the project")

    def check_curves(image, ox, oy):
        # Both scales are 60 px/unit. Sample along y = x/2 + 1 away from
        # intersections so the assertion doesn't depend on the dash phase.
        pixels = [image.getpixel((ox + dx, oy - 60 - dx // 2)) for dx in range(30, 150, 2)]
        assert pixels.count((255, 97, 95, 255)) > 20
        assert sum(pixel[3] == 0 for pixel in pixels) > 5
        assert not image.getpixel((ox + 210, oy - 165))[3], "Line continues past x=3"
        # The second function is y = x²/4. Its 7 px stroke covers (2, 1).
        for offset in range(-2, 3):
            assert image.getpixel((ox + 120, oy - 60 + offset)) == (56, 130, 246, 255)

    centered = export()
    check_curves(centered, 360, 300)
    assert not centered.getpixel((300, 270))[3], "Line extends left of x=0"
    assert centered.getpixel((240, 240)) == (56, 130, 246, 255)
    # Drag only the active parabola's left trim tab, then reset that curve.
    drag(113, 498, 233, 498)
    one, two = frame(save())["plot"]["curves"]
    assert one == line and two["plot"]["start"] == -2
    act("plot:full")
    assert save() == doc
    # A click on the first trace routes both style controls and the
    # inspector to that trace, without moving the shared object.
    paper = page.locator("#paper").bounding_box()
    page.mouse.click(paper["x"] + 420, paper["y"] + 210)
    expect(page.locator('#panel [data-act="graph:pick:0"]')).to_have_attribute("aria-pressed", "true")
    act("quick:dash", "#quickBar")
    act("dash:dot", "#menu")
    one, two = frame(save())["plot"]["curves"]
    assert one == dict(line, dash="dot") and two == parabola
    dash.select_option("dash")
    assert save() == doc
    act("graph:pick:axis")
    drag(360, 300, 124, 477)
    shifted = save()
    plot = frame(shifted)["plot"]
    assert (plot["xMin"], plot["xMax"], plot["yMin"], plot["yMax"]) == (0, 8, 0, 6)
    first, second = plot["curves"]
    assert first == dict(line, plot={**line["plot"], "cutStart": 0})
    assert second == dict(parabola, plot={**parabola["plot"], "start": 0, "end": 8})
    quadrant = export()
    check_curves(quadrant, 120, 480)
    # The uncut parabola extends into the newly visible interval at x=4.5.
    assert quadrant.getpixel((390, 176)) == (56, 130, 246, 255)
    assert not quadrant.getpixel((240, 240))[3]
    key("Control+z")
    assert save() == doc
    load(shifted)
    submit.click()
    assert save() == shifted and export() == quadrant
    # The cut at zero coincided with the left edge when the file was saved.
    drag(120, 480, 360, 300)
    assert save() == doc and export() == centered
    print("PASS shared origin, scale and manual cuts across drag, undo, export and reopen")

    act("graph:pick:0")
    act("graph:remove")
    assert frame(save())["plot"]["curves"] == [parabola]
    remaining = export()
    assert remaining.getpixel((240, 240)) == (56, 130, 246, 255)
    assert not remaining.crop((390, 174, 462, 232)).getbbox()
    key("Control+z")
    assert save() == doc and export() == centered
    print("PASS removal and undo of a single curve")

    # Right-clicking another trace retargets the context actions before
    # deleting, even if the previously selected curve has a large frame.
    page.mouse.click(paper["x"] + 420, paper["y"] + 210)
    page.mouse.click(paper["x"] + 240, paper["y"] + 240, button="right")
    act("graph:remove", "#menu")
    assert frame(save())["plot"]["curves"] == [line]
    key("Control+z")
    assert save() == doc
    print("PASS context menu targets only the right-clicked trace")

    act("whiteboard", "header")
    act("add", "#dock")
    act("more", "#dock")
    act("tool:shapes:curves", "#menu")
    act("tool:fnAxes", "#shapeLibrary")
    page.mouse.click(520, 350)
    act("graph:add", "#quickBar")
    act("graph:new:fnSin", "#menu")
    expect(page.locator('#panel [data-plot="w"]')).to_be_visible()
    change("w", 2)
    act("lineSize:7")
    curve, = frame(save())["plot"]["curves"]
    assert (curve["type"], curve["plot"]["w"], curve["sw"]) == ("fnSin", 2, 7)
    act("graph:add")
    act("graph:new:fnLinear", "#menu")
    first, second = frame(save())["plot"]["curves"]
    assert first == curve and first["stroke"] != second["stroke"]
    key("Tab")
    page.touchscreen.tap(630, 392)
    act("graph:manage", "#quickBar")
    expect(page.locator('#panel [data-act="graph:pick:0"]')).to_have_attribute("aria-pressed", "true")
    key("Tab")
    key("Delete")
    assert frame(save())["plot"]["curves"] == [second]
    print("PASS whiteboard insertion and automatic curve inspector")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
