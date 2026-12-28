"""Exercise the pendulum through the bundled whiteboard, including genuine two-contact input."""
import json
import math
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(7000)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    session = page.context.new_cdp_session(page)
    dock, bar, panel = find("#dock"), find("#quickBar"), find(".model-panel")
    expect(dock).to_be_visible()

    def save():
        with page.expect_download() as event:
            key("Control+s")
        data = event.value.path().read_bytes()
        event.value.delete()
        return data

    def current(data=None):
        doc = json.loads(data or save())
        board = next(b for b in doc["boards"] if b["id"] == doc["active"])
        obj, = board["objects"]
        assert obj["type"] == "phyPendulum"
        return obj

    def touch(event, *contacts):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [{"id": i, "x": x, "y": y} for i, (x, y) in enumerate(contacts, 1)],
        })

    def check_grip(pos, snapped=False):
        # Probe the painted control, not an internal selection or test hook.
        color = [39, 216, 159] if snapped else [255, 202, 73]
        page.wait_for_function("""([x, y, r, g, b]) => {
            const ctx = document.querySelector('#surface').getContext('2d')
            const data = ctx.getImageData(x - 10, y - 10, 20, 20).data
            for (let i = 0; i < data.length; i += 4)
              if (data[i] === r && data[i+1] === g && data[i+2] === b) return true
            return false
        }""", arg=[*pos, *color])

    def drag(start, target, snapped=None):
        check_grip(start)
        mouse.move(*start)
        mouse.down()
        mouse.move(*target, steps=8)
        if snapped:
            check_grip(snapped, True)
        mouse.up()
        expect(bar).to_be_visible()

    def open_panel():
        expect(bar).to_be_visible()
        bar.locator('[data-act="modelPanel"]').tap()
        expect(panel).to_be_visible()

    def close_panel():
        panel.locator("[data-close]").tap()
        expect(panel).to_be_hidden()

    dock.locator('[data-act="more"]').tap()
    find("#shapeSearch").fill("单摆")
    find('#shapeLibrary [data-act="tool:phyPendulum"]').tap()
    mouse.click(570, 330)
    expect(bar).to_be_visible()
    first = current()
    assert (first["w"], first["h"]) == (162.5, 250), first
    params = first["physics"]
    assert params["swing"] == 20 and params["length"] == 100 and params["radius"] == 11
    origin = first["x"] + 0.35 * first["w"], first["y"]
    drag(origin, (origin[0] + 36, origin[1] + 25))
    moved = current()
    assert moved["physics"] == params
    assert abs(moved["x"] - first["x"] - 36) < 1 and abs(moved["y"] - first["y"] - 25) < 1
    pivot = moved["x"] + 0.35 * moved["w"], moved["y"]

    def position(degrees, ratio=1):
        length = moved["h"] * 0.945 * ratio
        angle = math.radians(degrees)
        return pivot[0] + length * math.sin(angle), pivot[1] + length * math.cos(angle)

    drag(position(20), position(44.1), position(45))
    swung = current()
    assert swung["physics"] == {**params, "swing": 45}, swung
    drag(position(45, 0.5), position(45, 0.75), position(45, 0.75))
    stretched = current()
    assert stretched["physics"] == {**params, "swing": 45, "length": 150}, stretched
    print("PASS standard insertion, pivot move, angle and length grips, green snapping and unchanged radius")

    # Verify that the first contact really changed the preview before the second takes over.
    start, target = position(45, 1.5), position(-30, 1.5)
    check_grip(start)
    touch("Start", start)
    touch("Move", target)
    check_grip(target, True)
    touch("Start", target, (1050, 490))
    touch("End")
    expect(bar).to_be_visible()
    assert current() == stretched
    key("Control+z")
    assert current() == swung
    key("Control+y")
    assert current() == stretched
    print("PASS second contact rewinds a live pendulum drag and leaves undo/redo unchanged")

    # Restoring a checkpoint clears the selection. Tap the support to select again.
    key("v")
    mouse.click(pivot[0] - 30, pivot[1])
    open_panel()
    slider = panel.locator('input[data-model="swing"]')
    slider.scroll_into_view_if_needed()
    box = slider.bounding_box()
    x, y = box["x"], box["y"] + box["height"] / 2
    mouse.move(x + 0.625 * box["width"], y)
    mouse.down()
    mouse.move(x + 0.43 * box["width"], y, steps=8)
    mouse.up()
    assert float(slider.input_value()) < 0
    close_panel()
    changed = current()
    assert changed["physics"]["swing"] < 0
    key("Control+z")
    assert current() == stretched
    key("Control+y")
    assert current() == changed
    key("v")
    mouse.click(pivot[0] - 30, pivot[1])
    open_panel()
    panel.locator('[data-number="swing"]').tap()
    exact = panel.locator('[data-exact="swing"]')
    exact.fill("32.5")
    exact.press("Enter")
    expect(panel.locator('[data-number="swing"]')).to_have_text("32.5°")
    panel.locator('[data-lock="lockAngle"]').tap()
    expect(slider).to_be_disabled()
    radius = panel.locator('[data-row="radius"]')
    radius.locator('[data-step="1"]').tap()
    expect(radius.locator("[data-number]")).to_have_text("11.5")
    radius.locator('[data-step="-1"]').tap()
    expect(radius.locator("[data-number]")).to_have_text("11")
    radius.locator('[data-step="1"]').tap()
    panel.locator('[data-tab="显示"]').tap()
    toggles = ["showArc", "showAngle", "showGhost", "showGravity", "showTangential", "showRadial"]
    for name in toggles:
        button = panel.locator(f'[data-model="{name}"]')
        button.tap()
        expect(button).to_have_attribute("aria-pressed", "false" if name == "showArc" else "true")
    close_panel()
    data = save()
    updated = current(data)
    physics = updated["physics"]
    assert physics["lockAngle"] and physics["swing"] == 32.5
    assert physics["radius"] == 11.5 and physics["length"] == 150
    assert not physics["showArc"] and all(physics[k] for k in toggles[1:])
    print("PASS slider undo, exact angle, lock, radius steps and separate teaching overlays")

    find("#file").set_input_files({"name": "pendulum.qinghui", "mimeType": "application/json", "buffer": data})
    find("dialog .primary").click()
    assert current() == updated
    dock.locator('[data-act="tool:select"]').tap()
    mouse.click(*position(32.5, 1.5))
    open_panel()
    expect(slider).to_be_disabled()
    panel.locator('[data-tab="显示"]').tap()
    expect(panel.locator('[data-model="showArc"]')).to_have_attribute("aria-pressed", "false")
    expect(panel.locator('[data-model="showGhost"]')).to_have_attribute("aria-pressed", "true")
    close_panel()
    print("PASS reopen, pick by touching the bob and preserve hidden, locked and visible components")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1240, "height": 820}, has_touch=True, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
