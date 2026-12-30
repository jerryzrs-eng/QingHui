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
    # A pinch keeps its original anchor even if the midpoint drifts.
    touch("End")
    camera(active(), 1, 30, 40)
    touch("Start", (280, 300), (520, 300))
    touch("Move", (250, 260), (490, 260))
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
    expect(tool("select")).to_have_attribute("aria-pressed", "true")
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

    expect(tool("pen")).to_have_attribute("aria-pressed", "true")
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

    # Long presses can produce a context menu event after the pen has lifted.
    # Losing pointer capture during a stroke must not change the active tool.
    key("Control+t")
    surface = find("#surface")
    stroke((250, 200), (450, 400))
    page.mouse.click(350, 300, button="right")
    assert tool("pen").get_attribute("aria-pressed") == "true"
    expect(find("#quickBar")).to_be_hidden()
    expect(find("aside.open")).to_have_count(0)
    surface.evaluate("""s => s.addEventListener("pointermove", e => {
        if (s.hasPointerCapture(e.pointerId)) s.releasePointerCapture(e.pointerId)
    }, {once:true})""")
    stylus("Pressed", 140, 410)
    stylus("Moved", 215, 410)
    stylus("Moved", 230, 410)
    stylus("Released", 230, 410)
    assert tool("pen").get_attribute("aria-pressed") == "true"
    stroke((350, 300), (500, 300))
    diagonal, second = active()["objects"]
    assert diagonal["type"] == second["type"] == "pen" and second["w"] == 150
    expect(find("#quickBar")).to_be_hidden()
    print("PASS uninterrupted writing over existing ink after context menu and lost capture")

    # Small alternating touch errors should be damped without clipping a corner.
    touch("Start", (200, 510))
    for i in range(1, 40):
        touch("Move", (200 + i * 4, 510 + (-1) ** i * 2))
    touch("Move", (360, 510))
    touch("Move", (360, 610))
    touch("End")
    mark = active()["objects"][-1]
    points = [(round(x * mark["w"], 3), round(y * mark["h"], 3)) for x, y in mark["points"]]
    assert points[-1][0] == 160 and points[-1][1] - points[0][1] == 100
    assert (160, points[0][1]) in points
    noise = [abs(y - points[0][1]) for x, y in points if 8 <= x <= 152]
    assert noise and sum(noise) / len(noise) < 0.7, noise
    print("PASS touch jitter suppressed with sharp corner, initial and final points preserved")

    tool("select").tap()
    page.touchscreen.tap(300, 250)
    expect(find("#quickBar")).to_be_visible()
    # Start well away from the diagonal, inside its otherwise empty frame.
    stroke((290, 350), (390, 390))
    moved = active()["objects"]
    assert moved[0] == dict(diagonal, x=diagonal["x"] + 100, y=diagonal["y"] + 40), moved[0]
    assert moved[1:] == [second, mark]
    key("Control+a")
    stroke((405, 480), (485, 520))
    assert active()["objects"] == [dict(o, x=o["x"] + 80, y=o["y"] + 40) for o in moved]
    print("PASS touch drag from empty space in a stroke frame and between selected objects")

    # The last pen position can be delivered on release rather than in a move.
    tool("pen").tap()
    page.touchscreen.tap(720, 370)
    ink(720, 370)
    stylus("Pressed", 880, 280)
    stylus("Moved", 850, 280)
    stylus("Released", 830, 280)
    ink(835, 280)
    dot, short = active()["objects"][-2:]
    assert dot["w"] == dot["h"] == 0.01
    assert short["w"] == 50 and short["points"][-1] == [0, 0]
    expect(tool("pen")).to_have_attribute("aria-pressed", "true")
    print("PASS touch dot and pen release at a new position")

    key("Control+t")
    dock.locator('[data-act="tool:shapes:curves"]').tap()
    find('#shapeLibrary [data-act="tool:fnAxes"]').tap()
    page.touchscreen.tap(520, 350)
    axes, = active()["objects"]
    key("v")
    stroke((520, 350), (307, 508))
    quadrant = dict(axes, plot={**axes["plot"], "xMin": 0, "xMax": 8, "yMin": 0, "yMax": 6})
    assert active()["objects"] == [quadrant]
    # The origin now overlaps the lower-left resize handle.
    ink(430, 350, False)
    touch("Start", (300, 515))
    touch("Move", (520, 350))
    ink(430, 350)
    touch("Start", (520, 350), (860, 350))
    touch("Move", (550, 370), (890, 370))
    touch("End")
    after = active()
    camera(after, 1, 30, 20)
    assert after["objects"] == [quadrant]
    expect(find("#quickBar")).to_be_visible()
    print("PASS touch origin snap and two-finger pan rollback with frame and selection preserved")

    key("Control+t")
    dock.locator('[data-act="tool:shapes:curves"]').tap()
    find('#shapeLibrary [data-act="tool:fnQuadratic"]').tap()
    page.touchscreen.tap(520, 350)
    key("Tab")
    find('#panel [data-act="plot:axes"]').tap()
    key("Tab")
    curve, = active()["objects"]
    key("v")
    stroke((520, 450), (312, 491))
    quadrant = dict(curve, plot=dict(curve["plot"], xMin=0, xMax=6, yMin=0, yMax=6, start=0, end=6))
    assert active()["objects"] == [quadrant]
    ink(447, 300)  # (2, 4) on the translated parabola
    touch("Start", (300, 500))
    touch("Move", (520, 450))
    ink(447, 300, False)
    touch("Start", (520, 450), (840, 450))
    touch("End")
    assert active()["objects"] == [quadrant]
    stroke((293, 529), (366, 529))  # lower-left trim tab, below the origin
    assert active()["objects"] == [dict(quadrant, plot=dict(quadrant["plot"], start=1))]
    stroke((300, 500), (520, 450))
    assert active()["objects"] == [dict(curve, plot=dict(curve["plot"], start=1))]
    print("PASS touch curve translation, rollback and separate origin and trim gestures")

    key("Control+t")
    touch("Start", (300, 400), (700, 400))
    for d in [3, -5, 4, -2, 5]:
        touch("Move", (300 - d, 400 + d // 2), (700 + d, 400 - d // 2))
    expect(badge).to_be_hidden()
    touch("Move", (262, 399), (738, 401))
    expect(badge).to_have_text("120%")
    for d in [9, 11, 8, 12]:
        # Fluctuate around the 125% rounding boundary.
        touch("Move", (260 - d, 402), (740 + d, 400))
        page.evaluate("() => new Promise(requestAnimationFrame)")
        expect(badge).to_have_text("120%")
    touch("Move", (240, 400), (760, 400))
    expect(badge).to_have_text("130%")
    touch("Move", (300, 460), (875, 460))
    expect(badge).to_be_hidden()
    touch("Move", (330, 480), (990, 480))
    touch("End")
    camera(active(), 1.3, 190, 80)
    print("PASS jitter rejection, coarse pinch steps, hysteresis and zoom lock while panning")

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
    # Both fingers travel right at different speeds. Changing their
    # spacing while panning must not change the scale, even by 50%.
    touch("Move", (60, 340), (660, 340))
    page.evaluate("() => new Promise(requestAnimationFrame)")
    expect(badge).to_be_hidden()
    assert abs(find("#paper").bounding_box()["width"] - origin["width"]) < 1
    touch("Move", (210, 340), (510, 340))
    expect(badge).to_be_visible()
    expect(badge).to_contain_text(str(round(50 * origin["width"] / fixed["w"])) + "%")
    touch("End")
    expect(badge).to_be_hidden()
    final = find("#paper").bounding_box()
    assert abs(final["width"] - 0.5 * origin["width"]) < 1
    assert abs(final["x"] - (360 - 0.5 * (209 - origin["x"]))) < 1
    assert abs(final["y"] - (340 - 0.5 * (300 - origin["y"]))) < 1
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
