"""Drawing aids and editable forces on a real bundled whiteboard."""
import io
import json
from math import dist
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def ends(o):
    x, y, w, h = (o[k] for k in ("x", "y", "w", "h"))
    a, b = (x, y), (x + w, y + h)
    if o.get("flipY"):
        a, b = (x, y + h), (x + w, y)
    return (b, a) if o.get("flipX") else (a, b)


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(7000)
    page.goto(URL)
    mouse, key, find = page.mouse, page.keyboard.press, page.locator
    expect(find("#dock")).to_be_visible()

    def act(cmd, scope="#dock"):
        find(f'{scope} [data-act="{cmd}"]').tap()

    def drag(a, b, alt=False):
        if alt:
            page.keyboard.down("Alt")
        mouse.move(*a)
        mouse.down()
        mouse.move(*b, steps=7)
        mouse.up()
        if alt:
            page.keyboard.up("Alt")

    def data(action):
        with page.expect_download() as event:
            action()
        content = event.value.path().read_bytes()
        event.value.delete()
        return content

    def save():
        return data(lambda: key("Control+s"))

    def objects(content=None):
        doc = json.loads(content or save())
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def line(a, b, tool="line", alt=False):
        act("tool:" + tool)
        drag(a, b, alt)

    line((100, 160), (600, 160))
    line((300, 60), (300, 430))
    line((303, 163), (604, 162), "arrow")
    a, b = ends(objects()[-1])
    assert dist(a, (300, 160)) < 0.02 and dist(b, (600, 160)) < 0.02, (a, b)
    line((351, 156), (420, 425))
    assert dist(ends(objects()[-1])[0], (350, 160)) < 0.02
    line((304, 163), (631, 169), alt=True)
    assert ends(objects()[-1]) == ((304, 163), (631, 169))
    key("o")
    drag((760, 200), (920, 360))
    line((808, 501), (844, 284))
    assert dist(ends(objects()[-1])[1], (840, 280)) < 0.02
    drag((840, 280), (298, 432))
    assert dist(ends(objects()[-1])[1], (300, 430)) < 0.02
    print("PASS intersections, endpoints, midpoint, circle center, Alt override and endpoint editing")

    act("add")
    line((200, 170), (440, 260))
    line((220, 290), (461, 384))
    line((720, 220), (634, 460))
    _, parallel, perpendicular = objects()
    assert abs(parallel["h"] / parallel["w"] - 90 / 240) < 1e-5, parallel
    assert abs(perpendicular["w"] / perpendicular["h"] - 90 / 240) < 1e-5, perpendicular
    act("add")
    for x in (110, 320, 700):
        key("r")
        drag((x, 240), (x + 100, 340))
    drag((750, 290), (585, 290))
    assert objects()[-1]["x"] == 530
    key("Control+z")
    drag((750, 290), (585, 290), alt=True)
    assert objects()[-1]["x"] == 535
    print("PASS oblique parallel and perpendicular constraints, equal spacing and bypass")

    act("add")
    key("r")
    drag((400, 360), (600, 500))
    act("more")
    act("tool:force", "#menu")
    drag((503, 434), (813, 221))
    act("toggle:components", "#quickBar")
    act("quick:force", "#quickBar")
    act("paint:force:T", "#menu")
    rect, f = objects()
    link = {"id": rect["id"], "site": "center"}
    assert f["force"] == "T" and f["components"] and f["startLink"] == link
    act("quick:force", "#quickBar")
    field = find('#menu [data-prop="force"]')
    field.fill("F₁")
    field.press("Enter")
    act("more")
    act("tool:force", "#menu")
    drag((500, 430), (500, 662))
    key("Tab")
    act("paint:force:G", "#panel")
    key("Tab")
    rect, f, g = objects()
    assert f["force"] == "F₁" and g["force"] == "G" and g["startLink"] == link
    mouse.click(1040, 200)
    drag((425, 479), (485, 445))
    moved = save()
    body, pull, weight = objects(moved)
    assert (body["x"], body["y"]) == (460, 326), body
    for orig, updated in [(f, pull), (g, weight)]:
        assert dist(ends(updated)[0], (560, 396)) < 0.02
        assert (orig["w"], orig["h"]) == (updated["w"], updated["h"])
    key("Control+z")
    assert objects() == [rect, f, g]
    find("#file").set_input_files({"name": "force.qinghui", "mimeType": "application/json", "buffer": moved})
    find("dialog .primary").click()
    assert objects() == [body, pull, weight]
    key("Control+e")
    page.check("#alpha")
    with Image.open(io.BytesIO(data(find("dialog .primary").click))) as image:
        alpha = image.convert("RGBA").getchannel("A")
        assert alpha.getpixel((746, 396)) > 100
        assert alpha.getpixel((560, 280)) > 100
        assert alpha.crop((875, 160, 940, 220)).getbbox()
    print("PASS multiple forces share an origin, preserve magnitude, labels, projections and file/export output")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1240, "height": 820}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
