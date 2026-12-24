"""Drive independent touch contacts and a stylus in the bundled whiteboard."""
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import enter_editor, launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(7000)
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    dock, badge = find("#dock"), find("#zoomBadge")
    expect(dock).to_be_visible()
    session = page.context.new_cdp_session(page)

    def touch(event, *contacts):
        # End with one ID lifts only that finger. None keeps a slot free so
        # the remaining finger keeps the same ID on subsequent moves.
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [{"id": i, "x": xy[0], "y": xy[1]}
                            for i, xy in enumerate(contacts, 1) if xy is not None],
        })

    def stylus(event, x, y):
        session.send("Input.dispatchMouseEvent", {
            "type": "mouse" + event, "pointerType": "pen", "x": x, "y": y,
            "button": "left", "buttons": 0 if event == "Released" else 1, "force": 0.5,
        })

    def stroke(start, end):
        touch("Start", start)
        touch("Move", end)
        touch("End")

    def tool(name):
        return dock.locator(f'[data-act="tool:{name}"]')

    def active():
        with page.expect_download() as event:
            key("Control+s")
        doc = json.loads(event.value.path().read_bytes())
        return next(board for board in doc["boards"] if board["id"] == doc["active"])

    def ink(x, y, visible=True):
        page.wait_for_function("""([x, y, visible]) => {
            const ctx = document.querySelector('#surface').getContext('2d')
            return (ctx.getImageData(x, y, 1, 1).data[3] > 0) === visible
        }""", arg=[x, y, visible])

    def camera(board, zoom, x, y):
        assert abs((board["zoom"] or 1) - zoom) < 0.001, board
        assert abs(board["ox"] - x) < 1 and abs(board["oy"] - y) < 1, board

    expect(tool("pen")).to_have_attribute("aria-pressed", "true")
    stroke((330, 240), (430, 240))
    ink(380, 240)
    line, = active()["objects"]
    assert line["type"] == "pen" and line["w"] == 100
    # The second finger arrives after the first has already left ink.
    touch("Start", (240, 300))
    touch("Move", (280, 300))
    ink(260, 300)
    touch("Start", (280, 300), (520, 300))
    touch("Move", (310, 340), (550, 340))
    ink(410, 280)
    ink(290, 340, False)
    touch("Move", (190, 340), (670, 340))
    expect(badge).to_be_visible()
    expect(badge).to_contain_text("200%")
    ink(390, 220)
    touch("End", (190, 340))
    expect(badge).to_be_hidden()
    touch("Move", None, (830, 510))
    touch("End")
    first = active()
    camera(first, 2, 230, 140)
    assert first["objects"] == [line]
    expect(tool("pen")).to_have_attribute("aria-pressed", "true")
    key("Control+z")
    undone = active()
    assert not undone["objects"]
    camera(undone, 2, 230, 140)
    key("Control+y")
    assert active() == first
    touch("Start", (190, 340), (670, 340))
    touch("Move", (280, 300), (520, 300))
    expect(badge).to_contain_text("100%")
    touch("End")
    camera(active(), 1, 0, 0)
    ink(380, 240)
    stroke((140, 150), (250, 150))
    objects = active()["objects"]
    assert len(objects) == 2 and objects[0] == line and objects[1]["type"] == "pen"
    print("PASS one-finger ink, two-finger takeover, pinch anchor, release and undo history")

    tool("eraser").tap()
    touch("Start", (360, 240))
    touch("Move", (380, 240))
    ink(370, 240, False)
    touch("Start", (380, 240), (780, 240))
    touch("Move", (420, 260), (820, 260))
    touch("End")
    ink(410, 260)
    after = active()
    assert after["objects"] == objects
    camera(after, 1, 40, 20)
    expect(tool("eraser")).to_have_attribute("aria-pressed", "true")

    key("r")
    stroke((500, 305), (690, 485))
    expect(find("#quickBar")).to_be_visible()
    shapes = active()["objects"]
    assert shapes[-1]["type"] == "rect"
    touch("Start", (590, 390))
    touch("Move", (660, 460))
    touch("Start", (660, 460), (860, 460))
    touch("Move", (620, 420), (820, 420))
    touch("End")
    after = active()
    assert after["objects"] == shapes
    camera(after, 1, 0, -20)
    expect(tool("select")).to_have_attribute("aria-pressed", "true")
    expect(find('#quickBar [data-act="quick:fill"]')).to_be_visible()
    key("Control+z")
    assert active()["objects"] == objects
    print("PASS rollback of erasure and object move, selected object and tool preserved")

    tool("pen").tap()
    stylus("Pressed", 180, 390)
    stylus("Moved", 220, 390)
    touch("Start", (400, 400), (610, 400))
    touch("Move", (330, 400), (760, 400))
    expect(badge).to_be_hidden()
    stylus("Moved", 270, 390)
    touch("End")
    stylus("Released", 270, 390)
    pen = active()
    camera(pen, 1, 0, -20)
    strokes = pen["objects"]
    assert strokes[:-1] == objects and strokes[-1]["type"] == "pen" and strokes[-1]["w"] == 90
    ink(245, 390)
    # A resting hand may have touched the board before the nib lands.
    touch("Start", (385, 470))
    touch("Move", (425, 470))
    ink(410, 470)
    stylus("Pressed", 195, 520)
    stylus("Moved", 290, 520)
    ink(410, 470, False)
    touch("Move", (505, 470))
    stylus("Released", 290, 520)
    touch("End")
    ink(250, 520)
    strokes = active()["objects"]
    assert strokes[:-1] == pen["objects"] and strokes[-1]["w"] == 95
    touch("Start", (370, 550))
    touch("Move", (545, 550))
    touch("Cancel")
    assert active()["objects"] == strokes
    expect(tool("pen")).to_have_attribute("aria-pressed", "true")
    for cancel in ("cancel", "blur"):
        touch("Start", (315, 340), (515, 340))
        touch("Move", (265, 340), (565, 340))
        expect(badge).to_be_visible()
        if cancel == "cancel":
            touch("Cancel")
        else:
            page.evaluate("window.dispatchEvent(new Event('blur'))")
            expect(badge).to_be_hidden()
            touch("End")
        expect(badge).to_be_hidden()
        assert active()["objects"] == strokes
        expect(tool("pen")).to_have_attribute("aria-pressed", "true")
    stroke((640, 410), (780, 410))
    assert len(active()["objects"]) == len(strokes) + 1
    print("PASS stylus priority, system cancellation, window blur and next single-finger stroke")

    # Start on the margin of a fixed sheet. Its initial fit reserves dock
    # space and therefore has a different origin than an explicit zoom.
    enter_editor(page)
    find('footer [data-act="add"]').click()
    key("r")
    find("#surface").click(position={"x": 370, "y": 240})
    fixed = active()
    assert not fixed.get("infinite")
    editor_view = find("#paper").bounding_box()
    key("F11")
    expect(dock).to_be_visible()
    origin = find("#paper").bounding_box()
    assert origin["x"] > 9
    touch("Start", (9, 300), (409, 300))
    touch("Move", (60, 340), (660, 340))
    expect(badge).to_be_visible()
    expect(badge).to_contain_text(str(round(150 * origin["width"] / fixed["w"])) + "%")
    touch("End")
    expect(badge).to_be_hidden()
    final = find("#paper").bounding_box()
    assert abs(final["width"] - 1.5 * origin["width"]) < 1
    assert abs(final["x"] - (360 - 1.5 * (209 - origin["x"]))) < 1
    assert abs(final["y"] - (340 - 1.5 * (300 - origin["y"]))) < 1
    assert active() == fixed
    enter_editor(page)
    assert find("#paper").bounding_box() == editor_view
    print("PASS fixed page pinch from margin, dock inset correction and independent editor view")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1200, "height": 800}, has_touch=True)
        errors = []
        page.on("pageerror", lambda exc: errors.append(exc.stack))
        exercise(page)
        assert not errors, errors
