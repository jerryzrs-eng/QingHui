"""Exercise the bundled editor with real Chromium pointer and keyboard events.

Run npm run build, then python tests/shapes.py. Requires Playwright for Python
and either Chromium on PATH or a Playwright-installed Chromium.
"""
import json
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"


def exercise(page):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(15000)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    page.locator("#tabs button.active").wait_for()
    locate = page.locator
    key = page.keyboard.press

    def action(name, parent=""):
        locate(f'{parent} [data-act="{name}"]:visible').click()

    def change(name, value, kind="prop"):
        el = locate(f'#panel [data-{kind}="{name}"]')
        el.fill(str(value))
        el.press("Enter")

    def expect_props(**values):
        for name, value in values.items():
            actual = float(locate(f'#panel [data-prop="{name}"]').input_value())
            assert abs(actual - value) < 0.02, (name, actual, value)

    def objects():
        # Read the public saved project rather than any editor internals.
        with page.expect_download() as event:
            key("Control+s")
        download = event.value
        assert download.suggested_filename.endswith(".qinghui")
        doc = json.loads(download.path().read_text(encoding="utf-8"))
        download.delete()
        board = next(b for b in doc["boards"] if b["id"] == doc["active"])
        return {o["type"]: o for o in board["objects"]}

    # A new tab at 100% zoom makes each mouse step one canvas pixel.
    action("add", "footer")
    change("w", 960)
    change("h", 600)
    action("zoomMenu")
    action("zoom:1", "#menu")
    paper = locate("#paper").bounding_box()
    assert paper["width"] == 960 and paper["height"] == 600
    ox, oy = paper["x"], paper["y"]

    def click(x, y, shift=False):
        if shift:
            page.keyboard.down("Shift")
        page.mouse.click(ox + x, oy + y)
        if shift:
            page.keyboard.up("Shift")

    def drag(a, b, modifier=None, check=None):
        if modifier:
            page.keyboard.down(modifier)
        page.mouse.move(ox + a[0], oy + a[1])
        page.mouse.down()
        page.mouse.move(ox + b[0], oy + b[1], steps=6)
        if check:
            check()
        page.mouse.up()
        if modifier:
            page.keyboard.up(modifier)

    def pixel(x, y):
        return locate("#surface").evaluate("""(canvas, pt) => {
            const r = canvas.getBoundingClientRect()
            return [...canvas.getContext('2d').getImageData(pt[0]-r.x, pt[1]-r.y, 1, 1).data]
        }""", [ox + x, oy + y])

    def shape(name, start, end):
        action("tool:shapes", "nav")
        assert locate("#menu .shapegrid button").count() >= 24
        action("tool:" + name, "#menu")
        drag(start, end)

    shape("roundRect", (70, 50), (190, 130))
    expect_props(x=70, y=50, w=120, h=80, radius=20)
    change("radius", 26)
    change("fill", "#ffc14f", "hex")
    change("stroke", "#001d99", "hex")
    change("sw", 4)
    locate('#panel [data-prop="dash"]').select_option("dash")
    click(900, 550)
    assert pixel(130, 90) == [255, 193, 79, 255]
    assert pixel(71, 51)[3] == 0
    drag((130, 90), (160, 120))
    expect_props(x=100, y=80, w=120, h=80)
    drag((220, 160), (260, 200))
    expect_props(x=100, y=80, w=160, h=120)
    drag((180, 54), (266, 140), "Shift")
    expect_props(angle=90)
    key("Control+z")
    click(180, 140)
    expect_props(angle=0)
    drag((260, 200), (340, 260), "Shift")
    expect_props(x=100, y=80, w=240, h=180)
    key("Control+z")
    shape("star", (370, 230), (490, 350))
    change("points", 7)
    change("inner", 51)

    def guide():
        # Sample between the objects, away from blue selection outlines.
        r, g, b, a = pixel(315, 80)
        assert a > 90 and r > 200 and g < 60 and b > 100, (r, g, b, a)

    drag((430, 290), (430, 144), check=guide)
    expect_props(x=370, y=80, points=7, inner=51)
    assert pixel(315, 80)[3] == 0
    drag((430, 140), (430, 144), "Alt")
    expect_props(y=84)
    key("Alt+ArrowRight")
    expect_props(x=370.1)
    key("Control+z")
    shape("ellipse", (690, 300), (830, 400))
    drag((50, 25), (875, 425))
    action("align:top")
    action("align:distX")
    data = objects()
    assert list(data) == ["roundRect", "star", "ellipse"]
    assert [o["y"] for o in data.values()] == [80, 80, 80]
    assert [o["x"] for o in data.values()] == [100, 415, 690]
    assert data["roundRect"]["stroke"].lower() == "#001d99"
    assert data["roundRect"]["dash"] == "dash"
    key("Control+g")
    data = objects()
    assert len({o["groups"][0] for o in data.values()}) == 1
    key("Control+Shift+g")
    assert all(not o["groups"] for o in objects().values())
    click(180, 140)
    click(475, 140, shift=True)
    action("group", "#panel")
    drag((180, 140), (210, 180))
    data = objects()
    a, b, c = data.values()
    assert a["groups"] and a["groups"] == b["groups"] and not c["groups"]
    assert [(o["x"], o["y"]) for o in data.values()] == [(130, 120), (445, 120), (690, 80)]
    action("align:cx")
    action("align:cy")
    data = objects()
    assert (data["roundRect"]["x"], data["roundRect"]["y"]) == (262.5, 240)
    assert data["star"]["x"] == 577.5
    action("front")
    action("layers")

    def labels():
        return locate("#panel .layer span").all_text_contents()

    assert labels() == ["组合 · 2", "椭圆"]
    key("Control+Shift+BracketLeft")
    assert labels() == ["椭圆", "组合 · 2"]
    key("Control+BracketRight")
    assert labels() == ["组合 · 2", "椭圆"]
    group = locate("#panel .layer").first
    group.locator('[data-act^="hide:"]').click()
    assert pixel(330, 290)[3] == 0
    group.locator('[data-act^="hide:"]').click()
    assert pixel(330, 290) == [255, 193, 79, 255]
    group.locator('[data-act^="freeze:"]').click()
    drag((330, 290), (290, 230))
    data = objects()
    assert data["roundRect"]["locked"] and data["star"]["locked"]
    assert data["roundRect"]["x"] == 262.5
    group.locator('[data-act^="freeze:"]').click()
    group.locator("span").click()
    assert group.evaluate("(e) => e.classList.contains('chosen')")
    action("props")
    action("ungroup", "#panel")
    shape("arrow", (120, 420), (270, 500))
    drag((270, 500), (70, 365))
    expect_props(x=70, y=365, w=50, h=55)
    arrow = objects()["arrow"]
    assert arrow["flipX"] and not arrow["flipY"]
    drag((70, 365), (145, 335), check=lambda: key("Escape"))
    assert objects()["arrow"] == arrow
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=which("chromium"))
        try:
            exercise(chromium.new_page(viewport={"width": 1440, "height": 900}))
            print("Passed shape, pointer, alignment, grouping and layer tests")
        finally:
            chromium.close()
