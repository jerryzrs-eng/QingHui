"""Run after npm run build with Python Playwright and a Chromium browser."""
import json
from math import dist
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"


def check_line(line, start, end, a=None, b=None):
    """Check both the saved links and the actual directed path endpoints."""
    assert line.get("startLink") == a and line.get("endLink") == b, line
    x, y, w, h = (line[k] for k in ("x", "y", "w", "h"))
    left, right = (x, y), (x + w, y + h)
    if line.get("flipY"):
        left, right = (x, y + h), (x + w, y)
    p, q = (right, left) if line.get("flipX") else (left, right)
    assert not line.get("angle") and dist(p, start) < 0.02 and dist(q, end) < 0.02, line


def exercise(page):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(15000)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    page.locator("#tabs button.active").wait_for()
    key = page.keyboard.press

    def action(name, parent=""):
        page.locator(f'{parent} [data-act="{name}"]:visible').click()

    def save():
        with page.expect_download() as event:
            key("Control+s")
        result = event.value
        data = result.path().read_bytes()
        result.delete()
        return data

    def objects(data=None):
        doc = json.loads(data or save())
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def zoom(scale):
        action("zoomMenu")
        action(f"zoom:{scale}", "#menu")
        paper = page.locator("#paper").bounding_box()
        assert paper["width"] == 960 * scale and paper["height"] == 600 * scale
        return lambda x, y: (paper["x"] + x * scale, paper["y"] + y * scale)

    def drag(start, end, modifier=None):
        if modifier:
            page.keyboard.down(modifier)
        page.mouse.move(*point(*start))
        page.mouse.down()
        page.mouse.move(*point(*end), steps=6)
        page.mouse.up()
        if modifier:
            page.keyboard.up(modifier)

    def pixel(x, y):
        return page.locator("#surface").evaluate("""(canvas, [x, y]) => {
            const r = canvas.getBoundingClientRect()
            return [...canvas.getContext('2d').getImageData(x-r.x, y-r.y, 1, 1).data]
        }""", point(x, y))

    action("add", "footer")
    for name, value in (("w", 960), ("h", 600)):
        field = page.locator(f'#panel [data-prop="{name}"]')
        field.fill(str(value))
        field.press("Enter")
    point = zoom(1)
    key("r")
    drag((100, 100), (260, 200))
    key("o")
    drag((640, 330), (800, 450))

    key("a")
    page.mouse.move(*point(265, 152))
    page.mouse.down()
    page.mouse.move(*point(500, 320))
    # Sample just above the ellipse's top site, away from the arrow and outline.
    assert pixel(720, 327)[3] == 0
    page.mouse.move(*point(635, 394))
    assert pixel(720, 327)[3] > 200, "No visible sites while approaching the ellipse"
    page.mouse.up()
    assert pixel(720, 327)[3] == 0, "Sites stayed visible after releasing the pointer"
    rect, ellipse, arrow = objects()
    east = {"id": rect["id"], "site": "e"}
    west = {"id": ellipse["id"], "site": "w"}
    north = {"id": ellipse["id"], "site": "n"}
    check_line(arrow, (260, 150), (640, 390), east, west)

    # Both ends snapping to the same site would collapse the arrow to a dot.
    drag((640, 390), (265, 148))
    check_line(objects()[2], (260, 150), (265, 148), east)
    key("Control+z")
    key("l")
    drag((253, 152), (265, 148))
    check_line(objects()[3], (260, 150), (265, 148), east)
    key("Control+z")

    # Check the live shaft on the canvas before mouseup. Esc restores both objects.
    assert pixel(500, 375)[3] == 0
    page.mouse.move(*point(180, 150))
    page.mouse.down()
    page.mouse.move(*point(280, 360), steps=6)
    assert pixel(500, 375)[0] > 200 and pixel(450, 270)[3] == 0
    key("Escape")
    page.mouse.up()
    assert pixel(500, 375)[3] == 0 and pixel(450, 270)[0] > 200
    assert objects() == [rect, ellipse, arrow]

    drag((180, 150), (220, 180))
    check_line(objects()[2], (300, 180), (640, 390), east, west)
    drag((300, 230), (340, 270))
    check_line(objects()[2], (340, 200), (640, 390), east, west)
    drag((240, 104), (336, 200), "Shift")
    check_line(objects()[2], (240, 300), (640, 390), east, west)

    # Drag the end across the fixed start's Y coordinate, then reattach it.
    page.mouse.click(*point(440, 345))
    drag((640, 390), (500, 180))
    check_line(objects()[2], (240, 300), (500, 180), east)
    key("Control+z")
    check_line(objects()[2], (240, 300), (640, 390), east, west)
    key("Control+y")
    check_line(objects()[2], (240, 300), (500, 180), east)
    page.mouse.click(*point(370, 240))
    drag((500, 180), (718, 325))
    check_line(objects()[2], (240, 300), (720, 330), east, north)

    # Draw in reverse and snap to the rotated rectangle's local west site.
    action("tool:shapes", "nav")
    action("tool:elbowArrow", "#menu")
    drag((635, 394), (238, 95))
    left = {"id": rect["id"], "site": "w"}
    elbow = objects()[3]
    assert elbow["type"] == "elbowArrow"
    check_line(elbow, (640, 390), (240, 100), west, left)
    page.mouse.move(*point(640, 390))
    page.mouse.down()
    page.mouse.move(*point(560, 220))
    assert pixel(637, 390)[3] == 0
    page.mouse.move(*point(722, 454))
    assert pixel(637, 390)[3] > 200, "Dragging an existing endpoint should reveal sites"
    key("Escape")
    page.mouse.up()
    assert objects()[3] == elbow
    drag((720, 390), (760, 430))
    _, _, arrow, elbow = objects()
    check_line(arrow, (240, 300), (760, 370), east, north)
    check_line(elbow, (680, 430), (240, 100), west, left)

    # A 16-unit offset is within the snap radius at 50% zoom. Alt bypasses it.
    point = zoom(0.5)
    key("l")
    drag((326, 200), (856, 430), "Alt")
    check_line(objects()[4], (326, 200), (856, 430))
    key("Control+z")
    key("l")
    drag((326, 200), (856, 430))
    check_line(objects()[4], (310, 200), (840, 430),
               {"id": rect["id"], "site": "n"}, {"id": ellipse["id"], "site": "e"})
    point = zoom(1)

    # Drag-copying an entire diagram must not move or rewire its source.
    originals = objects()
    key("Control+a")
    drag((240, 200), (295, 250), "Control")
    moved = objects()
    assert moved[:5] == originals and len(moved) == 10
    links = {o["id"]: n["id"] for o, n in zip(originals, moved[5:])}
    for original, cloned in zip(originals[2:], moved[7:]):
        for side in ("startLink", "endLink"):
            assert cloned[side] == {**original[side], "id": links[original[side]["id"]]}
    key("Control+z")
    assert objects() == originals

    # Duplicate via Ctrl+D to avoid changing the OS clipboard.
    key("Control+a")
    key("Control+d")
    copies = objects()
    assert len(copies) == len({o["id"] for o in copies}) == 10
    remap = {old["id"]: new["id"] for old, new in zip(copies[:5], copies[5:])}
    for old, new in zip(copies[2:5], copies[7:]):
        for side in ("startLink", "endLink"):
            assert new[side] == {**old[side], "id": remap[old[side]["id"]]}
    key("Delete")
    saved = save()
    assert objects(saved) == copies[:5]

    # Remove a target, then reload the saved project and move that target again.
    page.mouse.click(*point(760, 430))
    key("Delete")
    _, arrow, elbow, line = objects()
    check_line(arrow, (240, 300), (760, 370), east)
    check_line(elbow, (680, 430), (240, 100), None, left)
    assert not line.get("endLink")
    action("add", "footer")
    page.locator("#file").set_input_files({
        "name": "连接符.qinghui", "mimeType": "application/octet-stream", "buffer": saved
    })
    page.locator("dialog .primary").click()
    expect(page.locator("#tabs button")).to_have_count(len(json.loads(saved)["boards"]))
    page.mouse.click(*point(760, 430))
    key("Shift+ArrowRight")
    _, _, arrow, elbow, _ = objects()
    check_line(arrow, (240, 300), (770, 370), east, north)
    check_line(elbow, (690, 430), (240, 100), west, left)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = launch(playwright)
        try:
            exercise(chromium.new_page(viewport={"width": 1440, "height": 900}))
            print("Passed connection sites, transforms, relinking, history, duplicate and reload")
        finally:
            chromium.close()
