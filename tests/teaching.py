"""Exercise held strokes, freeform selection and physics diagrams on the built whiteboard."""
import json
import math
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(8000)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    dock, bar = find("#dock"), find("#quickBar")
    expect(dock).to_be_visible()
    pen = dock.locator('[data-act="tool:pen"]')
    pick = dock.locator('[data-act="tool:select"]')
    toggle = find('#menu [data-act="inkOption:smart"]')
    session = page.context.new_cdp_session(page)

    def act(cmd, scope="#dock"):
        find(f'{scope} [data-act="{cmd}"]').tap()

    def save():
        with page.expect_download() as event:
            key("Control+s")
        data = event.value.path().read_bytes()
        event.value.delete()
        return data

    def objects(data=None):
        doc = json.loads(data or save())
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def types():
        return [o["type"] for o in objects()]

    def trace(points, hold=False, up=True):
        mouse.move(*points[0])
        mouse.down()
        for point in points[1:]:
            mouse.move(*point)
        if hold:
            page.wait_for_timeout(640)
        if up:
            mouse.up()

    def touch(event, *points):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [{"id": i, "x": x, "y": y} for i, (x, y) in enumerate(points, 1)],
        })

    line = [(150, 150), (270, 153), (320, 152), (380, 154)]
    rect = [(400, 300), (600, 300), (605, 448), (397, 452), (400, 300)]
    circle = [(800 + 80 * math.cos(i * math.pi / 16), 320 + 80 * math.sin(i * math.pi / 16))
              for i in range(33)]
    for points in (line, rect, circle):
        trace(points, hold=True)
    expect(pen).to_have_attribute("aria-pressed", "true")
    expect(bar).to_be_hidden()
    shapes = objects()
    assert [o["type"] for o in shapes] == ["line", "rect", "ellipse"], shapes
    assert shapes[0]["h"] < 0.02 and shapes[2]["w"] == shapes[2]["h"]
    assert all(o["fill"] == "none" and o["sw"] == 4 and o["stroke"] == shapes[0]["stroke"]
               and "points" not in o for o in shapes)
    key("Control+z")
    assert types() == ["line", "rect"]
    key("Control+y")
    assert objects() == shapes
    print("PASS held strokes become editable geometry in one undo step and keep the pen active")

    # The circle is inside the bounding rectangle but outside the concave lasso.
    act("tool:select")
    act("tool:select")
    act("tool:lasso", "#menu")
    expect(pick).to_have_text("套索")
    trace([(80, 200), (100, 60), (960, 50), (960, 195), (660, 207), (644, 525),
           (334, 518), (260, 286), (88, 205)])
    expect(pick).to_have_text("选择")
    expect(bar).to_be_visible()
    key("Delete")
    assert types() == ["ellipse"]
    key("Control+z")
    mouse.click(100, 580)
    key("q")
    trace([(685, 202), (910, 200), (925, 450), (683, 453)])
    key("q")
    page.keyboard.down("Shift")
    trace([(95, 110), (445, 105), (440, 190), (90, 215)])
    page.keyboard.up("Shift")
    key("Delete")
    assert types() == ["rect"]
    key("Control+z")
    print("PASS freeform selection excludes the notch, returns to select and supports Shift addition")

    key("Control+t")
    key("p")
    trace(line)
    trace([(200, 300), (460, 300)], hold=True, up=False)
    mouse.move(470, 412)
    mouse.up()
    trace([(550, 400), (575, 405)], hold=True)
    assert types() == ["pen"] * 3
    touch("Start", (240, 530))
    touch("Move", (580, 530))
    page.wait_for_timeout(640)
    touch("Start", (580, 530), (770, 550))
    touch("End")
    assert types() == ["pen"] * 3
    touch("Start", (240, 530))
    touch("Move", (580, 530))
    page.wait_for_timeout(640)
    touch("End")
    assert types()[-1] == "line"
    act("tool:pen")
    expect(toggle).to_have_attribute("aria-checked", "true")
    toggle.tap()
    trace(line, hold=True)
    assert types()[-1] == "pen"
    page.reload()
    expect(dock).to_be_visible()
    act("tool:pen")
    expect(toggle).to_have_attribute("aria-checked", "false")
    toggle.tap()
    print("PASS quick release, resuming a stroke, short marks, touch takeover and local opt-out")

    key("Control+t")
    act("tool:shapes")
    find(".shape-categories").get_by_text("物理", exact=True).tap()
    expect(find(".physics button")).to_have_count(60)
    assert find(".physics h5").all_text_contents() == ["力学", "受力分析", "电学", "电磁学", "光学", "波动"]
    find("#shapeSearch").fill("胡克定律")
    expect(find(".physics button")).to_have_count(1)
    act("tool:phySpring", "#shapeLibrary")
    mouse.click(780, 200)
    key("Tab")
    field = find('#panel [data-prop="coils"]')
    field.fill("12")
    field.press("Enter")
    field.blur()
    key("Tab")
    assert objects()[0]["coils"] == 12

    act("tool:shapes")
    find("#shapeSearch").fill("滑动变阻器")
    act("tool:phyRheostat", "#shapeLibrary")
    mouse.click(520, 415)
    resistor = objects()[1]
    assert resistor["stroke"] == "#ecf4ff" and resistor["fill"] == "none"
    x, y = resistor["x"], resistor["y"]
    for start, end in [((x, y + 0.7 * resistor["h"]), (180, y + 0.7 * resistor["h"])),
                       ((x + resistor["w"] / 2, y), (520, 200))]:
        key("l")
        trace([start, end])
    data = save()
    saved = objects(data)
    assert [o["startLink"] for o in saved[2:]] == [
        {"id": resistor["id"], "site": site} for site in ("w", "n")]
    # Move the body, leaving the connected ends at their named terminals.
    trace([(520, y + resistor["h"] * 0.96), (605, y + resistor["h"] * 0.96 + 50)])
    data = save()
    saved = objects(data)
    moved, west, north = saved[1:]
    assert moved["x"] > x + 75 and moved["y"] > y + 40
    assert abs(west["x"] + west["w"] - moved["x"]) < 0.02
    assert abs(north["y"] + north["h"] - moved["y"]) < 0.02
    find("#file").set_input_files({"name": "physics.qinghui", "mimeType": "application/json", "buffer": data})
    find("dialog .primary").click()
    assert objects() == saved
    key("F11")
    expect(dock).to_be_hidden()
    act("tool:lasso", "nav")
    expect(find('nav .active[data-act="tool:lasso"]')).to_be_visible()
    print("PASS 60 physics symbols, parameter editing, terminal snapping, file round trip and editor tools")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1240, "height": 820}, has_touch=True, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
