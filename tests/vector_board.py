"""Operate the vector models on the bundled whiteboard and check exported pixels."""
import io
import json
import math
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(8000)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    dock, bar, panel = find("#dock"), find("#quickBar"), find(".model-panel")
    expect(dock).to_be_visible()

    def download(action):
        with page.expect_download() as event:
            action()
        data = event.value.path().read_bytes()
        event.value.delete()
        return data

    def save():
        return download(lambda: key("Control+s"))

    def current(data=None, kind="phyResultant"):
        doc = json.loads(data or save())
        board = next(b for b in doc["boards"] if b["id"] == doc["active"])
        obj, = board["objects"]
        assert obj["type"] == kind
        return obj

    def export():
        key("Control+e")
        expect(find("#exportRange")).to_have_value("view")
        find("#alpha").check()
        data = download(find("dialog .primary").click)
        return Image.open(io.BytesIO(data)).convert("RGBA")

    def has_ink(image, x, y, radius=3):
        x, y = round(x), round(y)
        return image.getchannel("A").crop((x-radius, y-radius, x+radius+1, y+radius+1)).getbbox() is not None

    def open_panel():
        bar.locator('[data-act="modelPanel"]').tap()
        expect(panel).to_be_visible()

    def close_panel():
        panel.locator("[data-close]").tap()
        expect(panel).to_be_hidden()

    def field(name):
        return panel.locator(f'[data-model="{name}"]')

    def exact(name, value):
        panel.locator(f'[data-number="{name}"]').tap()
        entry = panel.locator(f'[data-exact="{name}"]')
        entry.fill(str(value))
        entry.press("Enter")

    def mode(name):
        button = panel.locator(f'[data-mode="{name}"]')
        button.tap()
        expect(button).to_have_attribute("aria-pressed", "true")

    def drag(start, target):
        mouse.move(*start)
        mouse.down()
        mouse.move(*target, steps=9)
        mouse.up()
        expect(bar).to_be_visible()

    dock.locator('[data-act="more"]').tap()
    find("#shapeSearch").fill("合成矢量")
    find('#shapeLibrary [data-act="tool:phyResultant"]').tap()
    mouse.click(565, 375)
    first = current()
    assert (first["w"], first["h"]) == (290, 200)
    p = first["physics"]
    assert p["mode"] == "sum" and p["showR"] and not p["labels"]
    unit = first["h"] / 100
    x, y = first["x"] + p["ox"] * unit, first["y"] + p["oy"] * unit

    def point(length, direction):
        a = math.radians(direction)
        return x + length * math.cos(a), y - length * math.sin(a)

    # The first component points right and is initially free to move.
    drag(point(p["aLen"] * unit, 0), point(2 * p["bLen"] * unit / 3, 30))
    moved = current()["physics"]
    assert abs(moved["aDir"] - 30) < 0.01 and abs(moved["aLen"] / p["bLen"] - 2 / 3) < 0.001
    assert moved["bLen"] == p["bLen"] and moved["bDir"] == p["bDir"]
    key("Control+z")
    assert current() == first
    key("Control+y")
    assert current()["physics"] == moved
    key("v")
    mouse.click(*point(90, 30))
    open_panel()
    panel.locator('[data-lock="lockALen"]').tap()
    expect(field("aLen")).to_be_disabled()
    expect(field("rLen")).to_have_count(0)
    close_panel()
    drag(point(moved["aLen"] * unit, 30), point(218, 0))
    locked = current()["physics"]
    assert locked["aLen"] == moved["aLen"] and locked["aDir"] == 0
    drag(point(42, locked["bDir"]), point(42, 90))
    turned = current()["physics"]
    assert turned["bDir"] == 90 and turned["bLen"] == p["bLen"]
    assert turned["aLen"] == locked["aLen"] and turned["aDir"] == 0
    print("PASS endpoint drag, independent ratio and angle snapping, undo, length lock and angle grip")

    open_panel()
    panel.locator('[data-lock="lockALen"]').tap()
    mode("equal")
    exact("aLen", 90)
    exact("angle", 180)
    close_panel()
    opposite = current()["physics"]
    assert opposite["showR"] and opposite["aLen"] == opposite["bLen"] == 90
    assert abs(opposite["bDir"]) == 180
    image = export()
    assert has_ink(image, x - 130, y) and has_ink(image, x + 130, y)
    assert not has_ink(image, x + 90, y - 90)
    open_panel()
    exact("angle", 89)
    panel.locator('[data-row="angle"] [data-step="1"]').tap()
    expect(panel.locator('[data-number="angle"]')).to_have_text("90°")
    close_panel()
    assert has_ink(export(), x + 90, y - 90)
    print("PASS equal opposite vectors cancel, plus step restores the resultant in exported PNG")

    # A grab halfway along the arc must use the change in direction, not
    # replace the included angle with the direction under the pointer.
    open_panel()
    panel.locator('[data-tab="显示"]').tap()
    field("arc").tap()
    close_panel()
    right_angle = current()
    drag(point(42, 45), point(42, 75))
    widened = current()["physics"]
    assert widened["bDir"] == 120 and widened["aDir"] == 0
    assert widened["aLen"] == widened["bLen"] == 90
    key("Control+z")
    assert current() == right_angle
    mouse.click(*point(90, 0))
    open_panel()
    panel.locator('[data-tab="显示"]').tap()
    field("arc").tap()
    close_panel()
    print("PASS mid-arc drag changes only the angle, one undo restores it")

    open_panel()
    mode("orthogonal")
    expect(field("angle")).to_be_disabled()
    expect(field("aLen")).to_have_count(0)
    exact("rLen", 160)
    exact("rDir", 0)
    close_panel()
    image = export()
    assert has_ink(image, x + 120, y) and not has_ink(image, x, y + 80)
    open_panel()
    exact("rDir", -30)
    close_panel()
    assert has_ink(export(), x, y + 80)
    open_panel()
    mode("oblique")
    exact("bDir", 1)
    expect(panel.locator('[data-row="angle"]')).to_contain_text("平行")
    exact("bDir", 0)
    expect(panel.locator('[data-row="angle"]')).to_contain_text("共线")
    exact("bDir", 90)
    exact("rDir", 45)
    panel.locator('[data-lock="lockAngle"]').tap()
    expect(field("angle")).to_be_disabled()
    print("PASS orthogonal component crosses zero, oblique axes warn near and at coincidence")

    panel.locator('[data-tab="显示"]').tap()
    for name in ["showR", "labels", "rightMark", "equalMark", "arc", "degrees"]:
        field(name).tap()
        expect(field(name)).to_have_attribute("aria-pressed", "false" if name == "showR" else "true")
    panel.locator('[data-tab="样式"]').tap()
    field("aName").fill("速度")
    field("aName").press("Enter")
    field("bDash").select_option("dash")
    close_panel()
    data = save()
    saved = current(data)
    params = saved["physics"]
    assert params["aName"] == "速度" and params["bDash"] == "dash" and params["lockAngle"]
    assert not params["showR"] and params["labels"] and params["rightMark"]
    before = export()
    assert not has_ink(before, x + 110, y - 110)
    find("#file").set_input_files({"name": "vector.qinghui", "mimeType": "application/json", "buffer": data})
    find("dialog .primary").click()
    assert current() == saved
    after = export()
    assert before.tobytes() == after.tobytes()
    assert not has_ink(after, x + 110, y - 110)
    print("PASS custom labels, styles and lock persist, hidden resultant stays hidden on reopen and export")

    # Insert the separate gallery entry. Its known endpoint is very close to
    # the blue corner grip, and should edit the vector rather than the frame.
    key("Control+t")
    dock.locator('[data-act="more"]').tap()
    find("#shapeSearch").fill("正交分解")
    find('#shapeLibrary [data-act="tool:phyComponents"]').tap()
    mouse.click(580, 380)
    obj = current(kind="phyComponents")
    q = obj["physics"]
    assert q["mode"] == "orthogonal"
    unit = obj["h"] / 100
    x, y = obj["x"] + q["ox"] * unit, obj["y"] + q["oy"] * unit
    session = page.context.new_cdp_session(page)

    def touch(event, pos=None):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [{"id": 1, "x": pos[0], "y": pos[1]}] if pos else [],
        })

    touch("Start", point(q["rLen"] * unit, q["rDir"]))
    touch("Move", point(220, 3))
    touch("Move", point(200, -30))
    touch("End")
    changed = current(kind="phyComponents")
    for name in ["x", "y", "w", "h", "angle"]:
        assert changed[name] == obj[name]
    assert abs(changed["physics"]["rLen"] * unit - 200) < 2
    assert changed["physics"]["rDir"] == -30
    assert has_ink(export(), x, y + 60)
    key("Control+z")
    assert current(kind="phyComponents") == obj
    print("PASS direct orthogonal preset, one-contact resultant drag, unchanged frame and single undo")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1240, "height": 820}, has_touch=True, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
