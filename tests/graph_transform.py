"""Drive per-curve gestures and verify the document through public save/open."""
import json
from copy import deepcopy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(6000)
    page.goto(URL)
    expect(page.locator("body.whiteboard #dock")).to_be_visible()
    key = page.keyboard.press

    def act(name, scope="#quickBar"):
        page.locator(f'{scope} [data-act="{name}"]:visible').tap()

    def drag(x, y, dx, dy):
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=6)
        page.mouse.up()

    def save():
        with page.expect_download() as event:
            key("Control+s")
        return json.loads(event.value.path().read_bytes())

    def frame(doc):
        obj, = next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])
        assert obj["type"] == "fnAxes"
        return obj

    def curves():
        return frame(save())["plot"]["curves"]

    def load(doc):
        page.locator("#file").set_input_files({
            "name": "单条曲线.qinghui", "mimeType": "application/octet-stream", "buffer": json.dumps(doc).encode(),
        })
        page.locator("dialog .primary").click()
        act("tool:select", "#dock")

    def field(name, value, kind="transform"):
        box = page.locator(f'#panel [data-{kind}="{name}"]')
        box.fill(str(value))
        box.press("Enter")

    # 60 px per unit, origin (360, 300). The second curve, y=x², is
    # outside the visible range at the grab point on the first, y=x.
    act("more", "#dock")
    act("tool:shapes:curves", "#menu")
    act("tool:fnAxes", "#shapeLibrary")
    drag(120, 120, 480, 360)
    act("graph:add")
    act("graph:new:fnLinear", "#menu")
    act("graph:add", "#panel")
    act("graph:new:fnQuadratic", "#menu")
    key("Tab")
    original = save()
    first, second = frame(original)["plot"]["curves"]
    drag(480, 180, 300, 60)
    moved = save()
    expected = deepcopy(original)
    frame(expected)["plot"]["curves"][0]["transform"] = dict(x=5, y=-1, sx=1, sy=1)
    assert moved == expected, frame(moved)
    key("Control+z")
    assert save() == original
    key("Control+y")
    assert save() == moved
    load(moved)
    assert save() == moved
    page.touchscreen.tap(780, 240)
    expect(page.locator('#quickBar [data-act="graph:reset"]')).to_be_visible()
    drag(780, 240, -300, -60)
    assert save() == original
    print("PASS move outside, undo/redo, reopen, touch-pick and return")

    # The ink spans (180,120) to (540,480). Resize around the opposite
    # corner, including the whiteboard's 15 px + half-stroke handle gap.
    drag(557, 497, 90, 90)
    resized = dict(first, transform=dict(x=0.75, y=-0.75, sx=1.25, sy=1.25))
    assert curves() == [resized, second], curves()
    act("graph:manage")
    field("x", 2)
    field("sy", 150)
    field("end", 2, "plot")
    trimmed = dict(first, plot=dict(first["plot"], end=2))
    assert curves() == [dict(trimmed, transform=dict(x=2, y=-0.75, sx=1.25, sy=1.5)), second]
    key("Tab")
    act("graph:reset")
    assert curves() == [trimmed, second]
    key("ArrowRight")
    assert abs(curves()[0]["transform"]["x"] - 1 / 60) < 1e-8
    act("graph:reset")
    print("PASS anchored resize, editable scale and offsets, trim, nudge and reset")

    act("copy")
    drag(450, 210, 240, 120)
    copy = dict(trimmed, transform=dict(x=4, y=-2, sx=1, sy=1))
    assert curves() == [trimmed, second, copy]
    key("Delete")
    assert curves() == [trimmed, second]
    page.keyboard.down("Control")
    page.keyboard.down("Shift")
    drag(450, 210, 300, 80)
    page.keyboard.up("Shift")
    page.keyboard.up("Control")
    assert curves() == [trimmed, second, dict(trimmed, transform=dict(x=5, y=0, sx=1, sy=1))]
    key("Control+d")
    assert len(curves()) == 4
    key("Control+c")
    key("Control+v")
    key("Control+v")
    copies = curves()
    assert len(copies) == 6 and len({c["transform"]["x"] for c in copies[2:]}) == 4
    key("Control+x")
    assert curves() == copies[:-1]
    print("PASS quick copy-drag, constrained Ctrl-drag, duplicate, paste and cut")

    load(moved)
    drag(360, 300, 60, 60)
    shifted = save()
    plot = frame(shifted)["plot"]
    assert (plot["xMin"], plot["yMax"]) == (-5, 4)
    assert plot["curves"][0]["transform"] == dict(x=5, y=-1, sx=1, sy=1)
    drag(840, 300, -120, 0)
    assert curves()[0]["transform"] == dict(x=3, y=-1, sx=1, sy=1)
    rotated = deepcopy(original)
    frame(rotated)["angle"] = 90
    load(rotated)
    drag(480, 420, 120, 60)
    t = curves()[0]["transform"]
    assert abs(t["x"] - 1) < 1e-8 and abs(t["y"] - 2) < 1e-8
    act("graph:reset")
    assert save() == rotated
    print("PASS moved origin carries displaced trace and rotated parent preserves local directions")

    load(original)
    page.touchscreen.tap(480, 180)
    act("copy")
    page.mouse.move(480, 180)
    page.mouse.down()
    page.mouse.move(600, 220, steps=4)
    key("Escape")
    page.mouse.up()
    assert save() == original
    # A second finger rolls back the first finger's unfinished drag.
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [dict(id=i, x=x, y=y) for i, (x, y) in enumerate(points, 1)],
        })

    touch("Start", (480, 180))
    touch("Move", (600, 220))
    touch("Start", (600, 220), (700, 220))
    touch("End")
    assert curves() == [first, second]
    key("Control+a")
    expect(page.locator('#quickBar [data-act="delete"]')).to_be_visible()
    print("PASS escape and pinch cancel unfinished curve drags, select-all targets the parent")

    horizontal = deepcopy(original)
    line = frame(horizontal)["plot"]["curves"][0]
    line["plot"].update(a=0, b=-3)
    load(horizontal)
    page.touchscreen.tap(240, 480)
    drag(113, 520, 120, 0)
    assert curves() == [dict(line, plot=dict(line["plot"], start=-2)), second]
    print("PASS trim tab clears resize grip on a line at the lower edge")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
