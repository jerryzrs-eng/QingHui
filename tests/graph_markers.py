"""Drag standalone curves onto axes and edit persistent point projections."""
import io
import json
from copy import deepcopy
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(6500)
    page.goto(URL)
    expect(page.locator("body.whiteboard #dock")).to_be_visible()
    key = page.keyboard.press
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)],
        })

    def act(name, scope="#panel"):
        page.locator(f'{scope} [data-act="{name}"]:visible').tap()

    def drag(x, y, ex, ey, cancel=False):
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(ex, ey, steps=6)
        if cancel:
            key("Escape")
        page.mouse.up()

    def hold(x, y):
        page.mouse.move(x, y)
        page.mouse.down()
        page.wait_for_timeout(570)
        page.mouse.up()

    def create(kind, x, y, w, h):
        act("more", "#dock")
        act("tool:shapes:curves", "#menu")
        act("tool:" + kind, "#shapeLibrary")
        drag(x, y, x + w, y + h)

    def change(name, value):
        box = page.locator(f'#panel [data-plot="{name}"]')
        box.fill(str(value))
        box.press("Enter")

    def download(action):
        with page.expect_download() as event:
            action()
        return event.value.path().read_bytes()

    def save():
        return json.loads(download(lambda: key("Control+s")))

    def objects(doc=None):
        doc = doc or save()
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def load(doc):
        page.locator("#file").set_input_files({
            "name": "函数标点.qinghui", "mimeType": "application/octet-stream", "buffer": json.dumps(doc).encode(),
        })
        page.locator("dialog .primary").click()
        act("tool:select", "#dock")

    def export():
        key("Control+e")
        page.check("#alpha")
        with Image.open(io.BytesIO(download(page.locator("dialog .primary").click))) as png:
            return png.convert("RGBA")

    def check_dashes(image, left, top):
        horizontal = [image.getpixel((x, top))[3] for x in range(left - 66, left - 10)]
        vertical = [image.getpixel((left, y))[3] for y in range(top + 10, top + 60)]
        for stripe in (horizontal, vertical):
            assert stripe.count(0) > 10 and max(stripe) > 100

    create("fnAxes", 120, 120, 480, 360)
    key("Tab")
    change("xMin", -6)
    change("xMax", 6)
    key("Tab")
    create("fnLinear", 710, 120, 480, 360)
    key("Tab")
    change("a", 0.5)
    change("b", 1)
    change("start", -1)
    change("end", 3)
    act("plot:axes")
    act("lineSize:7")
    act("paint:stroke:#ff615f")
    page.locator('#panel select[data-prop="dash"]').select_option("dash")
    key("Tab")
    # A little infrared drift should still count as a hold. Bringing
    # down a second finger during the preview must discard the new point.
    before = save()
    touch("Start", (1070, 180))
    touch("Move", (1073, 178))
    page.wait_for_timeout(570)
    touch("Start", (1073, 178), (1170, 180))
    touch("End")
    assert objects() == objects(before)
    touch("Start", (1070, 180))
    touch("Move", (1072, 182))
    page.wait_for_timeout(570)
    touch("End")
    original = save()
    axes, line = objects(original)
    assert line["plot"]["markers"] == [{"x": 2}]
    check_dashes(export(), 1070, 180)
    print("PASS touch hold, slight drift, pinch cancellation and dashed projections")

    drag(1010, 210, 610, 295, cancel=True)
    assert save() == original
    page.keyboard.down("Alt")
    drag(1010, 210, 490, 240)
    page.keyboard.up("Alt")
    assert len(objects()) == 2
    key("Control+z")
    assert save() == original
    drag(1010, 210, 610, 295)
    joined = save()
    graph, = objects(joined)
    trace, = graph["plot"]["curves"]
    assert trace == dict(type="fnLinear", stroke="#ff615f", sw=7, dash="dash",
                         plot=dict(a=0.5, b=1, start=-1, end=3, markers=[dict(x=2)]))
    assert graph == dict(axes, plot=dict(axes["plot"], curves=[trace]))
    # The x scale changed from 60 to 40 pixels per unit.
    image = export()
    assert image.getpixel((440, 180))[:3] == (255, 97, 95)
    check_dashes(image, 440, 180)
    key("Control+z")
    assert save() == original
    key("Control+y")
    assert save() == joined
    load(joined)
    assert save() == joined and export() == image
    print("PASS edge snap, Alt bypass, Esc, scale conversion, styles, trim, save and undo")

    def markers():
        return objects()[0]["plot"]["curves"][0]["plot"].get("markers", [])

    page.touchscreen.tap(440, 180)
    assert markers() == [dict(x=2, guides=False)]
    assert not export().getpixel((440, 215))[3]
    drag(440, 180, 400, 210)
    assert markers() == [dict(x=1, guides=False)]
    page.touchscreen.tap(400, 210)
    hold(440, 180)
    assert markers() == [dict(x=1), dict(x=2)]
    hold(400, 210)
    assert markers() == [dict(x=2)]
    # Translate the trace alone. The projections still end at the shared
    # axes, and visibility tracks both the formula and the trim.
    drag(380, 225, 620, 285)
    check_dashes(export(), 680, 240)
    act("graph:manage", "#quickBar")
    change("b", 0.5)
    change("end", 1)
    assert markers() == [dict(x=2)]
    assert not export().getpixel((680, 270))[3]
    act("graph:manage", "#quickBar")
    change("end", 3)
    check_dashes(export(), 680, 270)
    act("graph:manage", "#quickBar")
    act("plot:clearMarkers")
    assert not markers()
    key("Control+z")
    assert markers() == [dict(x=2)]
    print("PASS toggle guides, slide, multiple markers, remove, trim, parameters and outside projection")

    # A manual cut outside a narrower target remains recoverable.
    narrow = deepcopy(original)
    objects(narrow)[0]["plot"].update(xMin=-2, xMax=2)
    load(narrow)
    page.keyboard.down("Control")
    drag(1010, 210, 415, 218)
    page.keyboard.up("Control")
    graph, kept = objects()
    assert kept == line
    cut = graph["plot"]["curves"][0]["plot"]
    assert cut["end"] == 2 and cut["cutEnd"] == 3
    act("graph:manage", "#quickBar")
    act("graph:pick:axis")
    change("xMax", 4)
    assert objects()[0]["plot"]["curves"][0] == trace
    print("PASS copy into narrower graph and restore hidden manual cut")

    key("Control+t")
    create("fnHyperbola", 200, 160, 600, 480)
    hold(700, 520)
    hold(700, 280)
    lower, upper = objects()[0]["plot"]["markers"]
    assert lower["branch"] == -1 and "branch" not in upper
    assert all(abs(point["x"] - 10/3) < 0.001 for point in (lower, upper))
    assert not export().getpixel((700, 400))[3]
    print("PASS upper and lower hyperbola branches, hidden axes leave only dots")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
