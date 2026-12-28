"""Exercise editable function plots through the UI, project files and exported pixels."""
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
    tabs = page.locator("#tabs button")
    expect(tabs).to_have_count(1)
    submit = page.locator("dialog .primary")
    key = page.keyboard.press

    def act(action, scope="#panel"):
        page.locator(f'{scope} [data-act="{action}"]:visible').click()

    def change(name, value, kind="plot"):
        field = page.locator(f'#panel [data-{kind}="{name}"]')
        field.fill(str(value))
        field.press("Enter")

    def insert(kind, board=False):
        act("more" if board else "tool:shapes", "#dock" if board else "nav")
        page.locator("#shapeLibrary").get_by_role("button", name="函数曲线", exact=True).click()
        act("tool:" + kind, "#shapeLibrary")
        paper = page.locator("#paper").bounding_box()
        page.mouse.move(paper["x"] + 120, paper["y"] + 120)
        page.mouse.down()
        page.mouse.move(paper["x"] + 600, paper["y"] + 480, steps=6)
        page.mouse.up()

    def download(action):
        with page.expect_download() as event:
            action()
        return event.value.path().read_bytes()

    def save():
        return json.loads(download(lambda: key("Control+s")))

    def load(doc):
        page.locator("#file").set_input_files({
            "name": "函数.qinghui", "mimeType": "application/octet-stream", "buffer": json.dumps(doc).encode(),
        })

    def alpha():
        key("Control+e")
        page.check("#alpha")
        with Image.open(io.BytesIO(download(submit.click))) as png:
            return png.getchannel("A")

    def ink(image, x, y):
        return image.crop((x - 3, y - 3, x + 4, y + 4)).getbbox() is not None

    def drag(x1, y1, x2, y2):
        paper = page.locator("#paper").bounding_box()
        x, y = paper["x"], paper["y"]
        page.mouse.move(x + x1, y + y1)
        page.mouse.down()
        page.mouse.move(x + x2, y + y2, steps=6)
        page.mouse.up()

    new_finite_project(page)
    change("w", 960, "prop")
    change("h", 600, "prop")
    act("zoomMenu", "footer")
    act("zoom:1", "#menu")
    insert("fnQuadratic")
    plot = save()["boards"][0]["objects"][0]["plot"]
    assert not any(plot[k] for k in ("axes", "ticks", "numbers"))

    # y = x²/2 in [-4,4] × [-1,7] maps (x,y) to (360+60x,435-45y).
    for name, value in (("a", 0.5), ("xMin", -4), ("xMax", 4), ("yMax", 7)):
        change(name, value)
    whole = alpha()
    assert ink(whole, 240, 345) and ink(whole, 480, 345) and ink(whole, 360, 435)
    assert not whole.crop((330, 116, 390, 390)).getbbox(), "Closed or filled parabola"
    change("start", -1)
    change("end", 1)
    clipped = alpha()
    left, top, right, bottom = clipped.getbbox()
    assert abs(left - 300) < 6 and abs(right - 420) < 6 and abs(bottom - 435) < 6
    assert ink(clipped, 315, 422) and ink(clipped, 405, 422) and top > 405
    act("plot:full")
    assert alpha() == whole
    # The gold tabs sit 18 px below the frame. One drag is one undo step.
    drag(113, 498, 353, 498)
    drag(607, 498, 487, 498)
    expect(page.locator('[data-plot="start"]')).to_have_value("0")
    expect(page.locator('[data-plot="end"]')).to_have_value("2")
    key("Control+z")
    plot = save()["boards"][0]["objects"][0]["plot"]
    assert (plot["start"], plot["end"]) == (0, 4)
    key("Control+z")
    assert alpha() == whole
    page.keyboard.press("Control+a")
    print("PASS plot coefficients, visible range, open path, reversible trimming at fixed scale")

    change("start", -1.75)
    change("end", 2.5)
    act("plot:axes")
    act("axes:v-t")
    expect(page.locator('.plot-formula')).to_contain_text("v = a(t")
    expect(page.locator('[data-plot="xLabel"]')).to_have_value("t")
    expect(page.locator('[data-plot="yLabel"]')).to_have_value("v")
    act("plot:ticks")
    act("plot:numbers")
    change("xLabel", "t/s")
    change("yLabel", "v/(m/s)")
    axes = alpha()
    assert ink(axes, 360, 270) and ink(axes, 505, 435)
    doc = save()
    plot = doc["boards"][0]["objects"][0]["plot"]
    assert all(plot[k] for k in ("axes", "ticks", "numbers"))
    assert (plot["xLabel"], plot["yLabel"]) == ("t/s", "v/(m/s)")
    assert (plot["a"], plot["start"], plot["end"], plot["yMax"]) == (0.5, -1.75, 2.5, 7)
    act("plot:axes")
    assert not ink(alpha(), 360, 270)
    current = save()
    bad = deepcopy(current)
    bad["boards"][0]["objects"][0]["plot"]["xMax"] = plot["xMin"]
    load(bad)
    expect(page.locator("#toast")).to_contain_text("无法打开")
    expect(submit).to_be_hidden()
    assert save() == current
    act("add", "footer")
    expect(tabs).to_have_count(2)
    load(doc)
    submit.click()
    expect(tabs).to_have_count(1)
    assert save() == doc and alpha() == axes
    print("PASS custom physics axes, axis visibility, invalid bounds rejection and project round trip")

    # Grab the horizontal axis away from the origin to move the whole plot.
    drag(490, 435, 530, 395)
    drag(640, 260, 740, 260)
    saved, = save()["boards"][0]["objects"]
    assert (saved["x"], saved["y"], saved["w"], saved["h"]) == (160, 80, 580, 360)
    assert saved["plot"] == plot
    # A 90 degree rotation turns the horizontal trim gesture into a vertical one.
    page.locator("#panel summary").click()
    change("angle", 90, "prop")
    drag(252, 126, 252, 271)
    saved, = save()["boards"][0]["objects"]
    assert saved["plot"]["start"] == 0.25 and saved["plot"]["end"] == 2.5
    print("PASS move, stretch, rotate and trim in rotated coordinates")

    key("Control+a")
    key("Delete")
    insert("fnQuadratic")
    # With axes hidden the vertex is just part of the curve.
    drag(360, 420, 400, 380)
    moved, = save()["boards"][0]["objects"]
    assert (moved["x"], moved["y"]) == (160, 80)
    key("Control+z")
    key("Control+a")
    act("plot:axes")
    parabola, = save()["boards"][0]["objects"]
    # y = x² stays at 80 px per x unit and 60 px per y unit. Both uncut
    # endpoints follow the window when the origin snaps to the lower left.
    drag(360, 420, 124, 477)
    shifted_plot = dict(parabola["plot"], xMin=0, xMax=6, yMin=0, yMax=6, start=0, end=6)
    assert save()["boards"][0]["objects"] == [dict(parabola, plot=shifted_plot)]
    quadrant = alpha()
    assert ink(quadrant, 120, 260) and ink(quadrant, 415, 480)
    assert quadrant.crop((113, 125, 119, 136)).getbbox(), "Missing left side of vertical arrow"
    assert quadrant.crop((584, 481, 596, 487)).getbbox(), "Missing bottom side of horizontal arrow"
    assert ink(quadrant, 280, 240) and not ink(quadrant, 520, 180)
    key("Control+z")
    assert save()["boards"][0]["objects"] == [parabola]
    key("Control+y")
    key("Control+a")
    drag(120, 480, 360, 420)
    assert save()["boards"][0]["objects"] == [parabola]

    # The manual cut at zero touches the new left edge. Reopen there and
    # drag the unselected origin back to check the cut is still at zero.
    change("start", 0)
    change("end", 2)
    trimmed, = save()["boards"][0]["objects"]
    drag(360, 420, 124, 477)
    doc = save()
    plot = doc["boards"][0]["objects"][0]["plot"]
    assert (plot["xMin"], plot["xMax"], plot["start"], plot["end"]) == (0, 6, 0, 2)
    assert ink(quadrant, 300, 176) and not ink(alpha(), 300, 176)
    key("Control+z")
    load(doc)
    submit.click()
    expect(submit).to_be_hidden()
    drag(120, 480, 360, 420)
    assert save()["boards"][0]["objects"] == [trimmed]
    print("PASS curve origin snapping, fixed scale, undo and manual cuts across reload")

    # The entire [0, 2] segment is outside [-6, 0]. Don't reveal the
    # negative branch. Keep the real cuts in both the inspector and file.
    drag(360, 420, 596, 477)
    outside = save()
    expect(page.locator('[data-plot="start"]')).to_have_value("0")
    expect(page.locator('[data-plot="end"]')).to_have_value("2")
    assert not ink(alpha(), 440, 240)
    act("plot:full")
    assert ink(alpha(), 440, 240)
    load(outside)
    submit.click()
    assert save() == outside
    drag(600, 480, 360, 420)
    assert save()["boards"][0]["objects"] == [trimmed]
    print("PASS offscreen manual cuts, full curve reset and restoration after reopening")

    key("Control+a")
    key("Delete")
    insert("fnReciprocal")
    reciprocal = alpha()
    assert reciprocal.crop((120, 300, 350, 480)).getbbox()
    assert reciprocal.crop((370, 120, 600, 300)).getbbox()
    assert not reciprocal.crop((356, 120, 364, 480)).getbbox(), "Branches joined across x = 0"
    print("PASS separate reciprocal branches at the asymptote")

    key("Control+a")
    key("Delete")
    insert("fnAxes")
    frame, = save()["boards"][0]["objects"]
    assert (frame["type"], frame["fill"], frame["sw"]) == ("fnAxes", "none", 3)
    plot = frame["plot"]
    assert plot["axes"] and plot["origin"] == "O"
    assert not any(plot[k] for k in ("labels", "ticks", "numbers"))
    assert "start" not in plot and "end" not in plot
    expect(page.locator('#panel .plot-formula, #panel [data-plot="start"], #panel [data-plot="end"]')).to_have_count(0)
    expect(page.locator('#quickBar [data-act="quick:fill"]')).to_have_count(0)

    # On the 480 × 360 frame the axes meet at (360, 300). The only ink off
    # the two straight lines should be the positive arrowheads and the O.
    plain = alpha()
    for point in ((130, 300), (590, 300), (360, 130), (360, 470)):
        assert ink(plain, *point)
    assert plain.crop((580, 287, 597, 297)).getbbox()
    assert plain.crop((363, 122, 373, 140)).getbbox()
    origin = (310, 303, 357, 350)
    assert plain.crop(origin).getbbox()
    extra = plain.copy()
    for area in ((117, 297, 603, 303), (357, 117, 363, 483),
                 (570, 285, 603, 315), (345, 117, 375, 150), origin):
        extra.paste(0, area)
    assert not extra.getbbox(), "Unexpected curve, names, ticks or numbers"
    act("origin:none")
    assert not alpha().crop(origin).getbbox()
    act("origin:0")
    assert alpha().crop(origin).getbbox()
    assert save()["boards"][0]["objects"][0]["plot"]["origin"] == "0"
    act("origin:O")
    assert alpha() == plain
    # With the horizontal range strictly positive the left edge is a ruler,
    # not the origin. Changing the range back should restore the original O.
    change("xMin", 1)
    positive = alpha()
    assert ink(positive, 120, 210) and not positive.crop((123, 304, 175, 355)).getbbox()
    change("xMin", -4)
    assert alpha() == plain
    print("PASS standalone arrows and selectable O, 0 or hidden origin without curve or trim controls")

    def shifted(x_min, y_min, angle=0):
        # Keep all object and plot properties except the translated range.
        ranges = dict(xMin=x_min, xMax=x_min + 8, yMin=y_min, yMax=y_min + 6)
        return dict(frame, angle=angle, plot={**frame["plot"], **ranges})

    # Aim a few pixels inside each target. Start each subsequent drag exactly
    # on the snapped point, even where it coincides with a resize handle.
    source = (360, 300)
    for x, y in [(120, 480), (360, 480), (600, 480), (600, 300), (600, 120),
                 (360, 120), (120, 120), (120, 300), (360, 300)]:
        drag(*source, x + (4 if x < 600 else -4), y + (3 if y < 480 else -3))
        doc = save()
        obj, = doc["boards"][0]["objects"]
        assert obj == shifted((120 - x) / 60, (y - 480) / 60), ((x, y), obj)
        source = (x, y)
        if source == (120, 480):
            expect(page.locator('[data-plot="xMin"]')).to_have_value("0")
            expect(page.locator('[data-plot="yMin"]')).to_have_value("0")
            quadrant = alpha()
            assert ink(quadrant, 120, 260) and ink(quadrant, 415, 480)
            assert not ink(quadrant, 360, 300)
            key("Control+z")
            assert save()["boards"][0]["objects"] == [frame]
            key("Control+y")
            assert save() == doc
            key("Control+z")
            load(doc)
            submit.click()
            assert save() == doc and alpha() == quadrant
            key("Control+a")
    assert alpha() == plain
    print("PASS all nine origin snaps, first quadrant, undo, reload and dragging back from handles")

    # Grab the printed letter itself, then drag the handle without a label.
    drag(340, 320, 120, 480)
    assert save()["boards"][0]["objects"] == [shifted(0, 0)]
    # The displaced blue square still resizes by exactly the pointer delta.
    drag(103, 497, 73, 527)
    assert save()["boards"][0]["objects"] == [dict(shifted(0, 0), x=90, w=510, h=390)]
    key("Control+z")
    key("Control+a")
    act("origin:none")
    drag(120, 480, 360, 300)
    act("origin:O")
    assert save()["boards"][0]["objects"] == [frame]
    page.keyboard.down("Alt")
    drag(360, 300, 126, 474)
    page.keyboard.up("Alt")
    free, = save()["boards"][0]["objects"]
    assert abs(free["plot"]["xMin"] + .1) < 1e-9 and abs(free["plot"]["yMin"] + .1) < 1e-9
    drag(126, 474, 360, 300)
    assert save()["boards"][0]["objects"] == [frame]
    print("PASS origin label drag, hidden label and Alt bypass")

    # A free drag keeps the 60 pixels per unit scale in each direction.
    drag(360, 300, 450, 240)
    assert save()["boards"][0]["objects"] == [shifted(-5.5, -4)]
    drag(450, 240, 360, 300)
    page.locator("#panel summary").click()
    change("angle", 90, "prop")
    # At +90 degrees the local lower-left corner is the screen upper-left.
    drag(360, 300, 183, 64)
    assert save()["boards"][0]["objects"] == [shifted(0, 0, 90)]
    drag(180, 60, 360, 300)
    change("angle", 0, "prop")
    assert save()["boards"][0]["objects"] == [frame]
    print("PASS free origin movement and rotated origin snapping without changing the frame")

    act("plot:labels")
    act("axes:v-t")
    change("xLabel", "t/s")
    change("yLabel", "v/(m/s)")
    named = alpha()
    assert named.crop((480, 240, 600, 296)).getbbox()
    assert named.crop((220, 120, 345, 175)).getbbox()
    act("plot:labels")
    assert alpha() == plain
    act("plot:labels")
    act("plot:ticks")
    marked = alpha()
    assert marked.crop((145, 280, 300, 297)).getbbox()
    assert not marked.crop((145, 305, 300, 345)).getbbox()
    act("plot:numbers")
    assert alpha().crop((145, 305, 300, 345)).getbbox()
    change("xMin", -2)
    change("yMax", 6)
    change("sw", 7, "prop")
    axes = alpha()
    assert ink(axes, 280, 215) and ink(axes, 447, 360)
    assert all(axes.getpixel((447, y)) for y in range(357, 363))
    doc = save()
    plot = doc["boards"][0]["objects"][0]["plot"]
    assert all(plot[k] for k in ("labels", "ticks", "numbers"))
    assert (plot["xLabel"], plot["yLabel"]) == ("t/s", "v/(m/s)")
    invalid = deepcopy(doc)
    invalid["boards"][0]["objects"][0]["plot"]["origin"] = "wrong"
    load(invalid)
    expect(page.locator("#toast")).to_contain_text("无法打开")
    expect(submit).to_be_hidden()
    assert save() == doc
    key("Control+a")
    key("Delete")
    load(doc)
    submit.click()
    assert save() == doc and alpha() == axes
    # Reopened objects are unselected. Start the drag on the horizontal axis.
    drag(447, 360, 487, 320)
    moved, = save()["boards"][0]["objects"]
    assert (moved["x"], moved["y"]) == (160, 80) and moved["plot"] == plot
    print("PASS standalone range, custom axis names, ticks, numbers, width, save, reopen and axis drag")

    act("whiteboard", "header")
    act("add", "#dock")
    insert("fnHyperbola", board=True)
    act("more", "#dock")
    act("boardProps", "#menu")
    act("plot:axes")
    act("axes:v-t")
    act("paint:stroke:#ffcf45")
    act("lineSize:7")
    obj, = save()["boards"][-1]["objects"]
    assert (obj["type"], obj["stroke"], obj["sw"]) == ("fnHyperbola", "#ffcf45", 7)
    assert obj["plot"]["axes"] and obj["plot"]["yLabel"] == "v"
    print("PASS whiteboard curve insertion, axis preset, stroke color and width")

    act("add", "#dock")
    act("tool:shapes:curves", "#dock")
    act("tool:fnAxes", "#shapeLibrary")
    page.mouse.click(520, 350)
    obj, = save()["boards"][-1]["objects"]
    assert (obj["type"], obj["w"], obj["h"]) == ("fnAxes", 440, 330)
    assert (obj["stroke"], obj["sw"]) == ("#ffcf45", 7)
    assert obj["plot"]["origin"] == "O" and not obj["plot"]["labels"]
    expect(page.locator('#dock [data-act="tool:pen"]')).to_have_attribute('aria-pressed', 'true')
    key("v")
    drag(520, 350, 304, 512)
    quadrant, = save()["boards"][-1]["objects"]
    assert quadrant == dict(obj, plot={**obj["plot"], "xMin": 0, "xMax": 8, "yMin": 0, "yMax": 6})
    act("more", "#dock")
    act("boardProps", "#menu")
    act("paint:stroke:#38cf91")
    act("lineSize:4")
    act("plot:ticks")
    obj, = save()["boards"][-1]["objects"]
    assert (obj["stroke"], obj["sw"]) == ("#38cf91", 4) and obj["plot"]["ticks"]
    print("PASS whiteboard standalone axes, default dimensions, curve group style and inspector")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
