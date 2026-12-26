"""Exercise the whiteboard erasers on a graph with overlapping curves."""
import io
import json
from copy import deepcopy
from pathlib import Path
from uuid import uuid4

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(10000)
    page.goto(URL)
    expect(page.locator("body.whiteboard #dock")).to_be_visible()
    key = page.keyboard.press
    submit = page.locator("dialog .primary")

    def download(action):
        with page.expect_download() as event:
            action()
        return event.value.path().read_bytes()

    def save():
        return json.loads(download(lambda: key("Control+s")))

    def load(doc):
        page.locator("#file").set_input_files({
            "name": "graph.qinghui", "mimeType": "application/octet-stream", "buffer": json.dumps(doc).encode(),
        })
        submit.click()
        expect(submit).to_be_hidden()

    def export():
        key("Control+e")
        page.check("#alpha")
        with Image.open(io.BytesIO(download(submit.click))) as png:
            return png.convert("RGBA")

    def eraser(mode):
        page.locator('#dock [data-act="tool:select"]').click()
        button = page.locator('#dock [data-act="tool:eraser"]')
        button.click()
        button.click()
        page.locator(f'#menu [data-act="eraseMode:{mode}"]').click()

    def drag(start, end, steps=6, cancel=False):
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(*end, steps=steps)
        if cancel:
            key("Escape")
        page.mouse.up()

    def frame(doc):
        graph, = doc["boards"][0]["objects"]
        return graph

    def line(a, b, color):
        return dict(type="fnLinear", stroke=color, sw=4, dash="solid", plot=dict(a=a, b=b, start=-4, end=4))

    # At 60 px/unit the traces meet at (480, 240). Both cross the axes.
    original = save()
    red, green = line(0, 1, "#ff0000"), line(1, -1, "#00ff00")
    plot = dict(xMin=-4, xMax=4, yMin=-3, yMax=3, axes=True, ticks=False, numbers=False,
                labels=False, origin="O", xLabel="x", yLabel="y", curves=[red, green])
    graph = dict(id=str(uuid4()), type="fnAxes", x=120, y=120, w=480, h=360, angle=0, opacity=100,
                 groups=[], fill="none", stroke="#ffffff", sw=4, dash="solid", plot=plot)
    original["boards"][0]["objects"] = [graph]
    load(original)
    eraser("pixel")
    drag((180, 240), (540, 240), cancel=True)
    assert save() == original
    eraser("pixel")
    drag((180, 240), (540, 240))
    erased = save()
    first, second = frame(erased)["plot"]["curves"]
    assert second == green and "cuts" not in frame(erased)
    bounds = dict(xMin=-4, xMax=4, yMin=-3, yMax=3)
    assert first == dict(red, cuts=[dict(w=480, h=360, r=16, points=[[60, 120], [420, 120]], range=bounds)])
    image = export()
    assert image.getpixel((210, 240))[3] == 0
    assert image.getpixel((580, 240)) == (255, 0, 0, 255)
    assert image.getpixel((480, 240)) == (0, 255, 0, 255)
    assert image.getpixel((360, 240)) == (255, 255, 255, 255)
    key("Control+z")
    assert save() == original
    key("Control+y")
    assert save() == erased
    load(erased)
    assert export() == image
    print("PASS one local pixel mask, crossing trace and axis intact, cancel, undo, redo and reopen")

    page.locator('#dock [data-act="tool:select"]').click()
    page.mouse.click(210, 300)
    drag((360, 300), (420, 360))
    shifted = save()
    shifted_plot = frame(shifted)["plot"]
    assert (shifted_plot["xMin"], shifted_plot["yMax"]) == (-5, 4)
    assert shifted_plot["curves"][0]["cuts"] == first["cuts"]
    load(shifted)
    translated = export()
    assert translated.getpixel((210, 300)) == (255, 0, 0, 255)
    assert translated.getpixel((270, 300))[3] == translated.getpixel((580, 300))[3] == 0
    print("PASS local erasure follows mathematical coordinates when dragging the origin")

    load(original)
    eraser("pixel")
    page.mouse.click(210, 240)
    dotted = save()
    eraser("object")
    page.mouse.click(210, 300)
    assert save() == dotted
    # An unrelated cut on the lower line must not affect paint-order ties.
    page.mouse.click(480, 240)
    assert frame(save())["plot"]["curves"] == frame(dotted)["plot"]["curves"][:1]
    key("Control+z")
    key("Control+z")
    assert save() == original
    # One pointer move crosses the red line first and the top green line later.
    drag((330, 160), (330, 450), steps=1)
    assert frame(save())["plot"]["curves"] == [green]
    drag((360, 360), (360, 300))
    axes = frame(save())
    assert axes == dict(graph, plot={k: v for k, v in plot.items() if k != "curves"})
    page.mouse.click(210, 300)
    assert not save()["boards"][0]["objects"]
    print("PASS top trace at intersection, first trace on fast move, axes protected until next gesture")

    moved = deepcopy(original)
    frame(moved)["angle"] = 90
    frame(moved)["plot"]["curves"][0]["transform"] = dict(x=5, y=2, sx=1.5, sy=0.5)
    load(moved)
    eraser("pixel")
    # (0, 1) is now (5, 2.5), then rotated by the graph to (510, 600),
    # outside the original frame. The mask uses the child's local units.
    page.touchscreen.tap(510, 600)
    masked = save()
    first, second = frame(masked)["plot"]["curves"]
    assert second == green
    cut, = first["cuts"]
    assert (cut["w"], cut["h"], cut["r"]) == (720, 180, 16)
    (x, y), = cut["points"]
    assert abs(x - 360) < 1e-6 and abs(y - 60) < 1e-6
    load(masked)
    image = export()
    assert image.getpixel((510, 600))[3] == 0
    assert image.getpixel((510, 650)) == (255, 0, 0, 255)
    eraser("object")
    page.mouse.click(510, 600)
    assert save() == masked
    page.mouse.click(510, 650)
    assert frame(save())["plot"]["curves"] == [green]
    print("PASS scaled, shifted and rotated trace outside the axes, object eraser skips an existing hole")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
