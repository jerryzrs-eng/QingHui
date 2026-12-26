"""Check the second (adjustment) hold of a recognized freehand stroke."""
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
    mouse, key = page.mouse, page.keyboard.press
    pen = page.locator('#dock [data-act="tool:pen"]')
    expect(pen).to_have_attribute("aria-pressed", "true")
    session = page.context.new_cdp_session(page)

    def objects():
        with page.expect_download() as event:
            key("Control+s")
        doc = json.loads(event.value.path().read_bytes())
        event.value.delete()
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def touch(event, *points):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [{"id": i, "x": x, "y": y} for i, (x, y) in enumerate(points, 1)],
        })

    def adjust(points, end, shift=False):
        mouse.move(*points[0])
        mouse.down()
        for point in points[1:]:
            mouse.move(*point)
        page.wait_for_timeout(1100)
        if shift:
            page.keyboard.down("Shift")
        mouse.move(*end, steps=8)
        mouse.up()
        if shift:
            page.keyboard.up("Shift")
        expect(pen).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#quickBar")).to_be_hidden()

    def frame(o):
        return o["x"] + o["w"] / 2, o["y"] + o["h"] / 2

    # Moving past the original starting point must preserve direction and anchor.
    adjust([(260, 160), (445, 158)], (96, 324))
    line, = objects()
    assert line["type"] == "line" and line["flipX"] and line["flipY"], line
    assert math.dist((line["x"], line["y"] + line["h"]), (96, 324)) < 0.1
    assert math.dist((line["x"] + line["w"], line["y"]), (260, 160)) < 0.1
    key("Control+z")
    assert objects() == []
    key("Control+y")
    assert objects() == [line]
    print("PASS held line pivots around its first point and commits once")

    adjust([(440, 300), (640, 300), (640, 440), (440, 440), (440, 300)], (395, 284))
    rect = objects()[-1]
    assert rect["type"] == "rect" and math.dist(frame(rect), (540, 370)) < 1, rect
    assert abs(rect["w"] - 290) < 2 and abs(rect["h"] - 172) < 2, rect

    circle = [(920 + 76 * math.cos(i * math.pi / 16), 315 + 76 * math.sin(i * math.pi / 16))
              for i in range(33)]
    adjust(circle, (1035, 315))
    ring = objects()[-1]
    assert ring["type"] == "ellipse" and math.dist(frame(ring), (920, 315)) < 2, ring
    assert ring["w"] == ring["h"] and abs(ring["w"] - 230) < 4, ring

    ellipse = [(835 + 106 * math.cos(i * math.pi / 16), 570 + 61 * math.sin(i * math.pi / 16))
               for i in range(33)]
    adjust(ellipse, (995, 577))
    stretched = objects()[-1]
    assert stretched["type"] == "ellipse" and math.dist(frame(stretched), (835, 570)) < 2, stretched
    assert abs(stretched["w"] - 320) < 4 and abs(stretched["h"] - 122) < 4, stretched

    theta = math.radians(28)
    c, s = math.cos(theta), math.sin(theta)
    tilted = [(350 + x * c - y * s, 550 + y * c + x * s) for x, y in
              [(-110, -55), (110, -55), (110, 55), (-110, 55), (-110, -55)]]
    adjust(tilted, (tilted[0][0] - 66, tilted[0][1] + 8), shift=True)
    rotated = objects()[-1]
    assert rotated["type"] == "rect" and math.dist(frame(rotated), (350, 550)) < 2, rotated
    assert abs(rotated["angle"] - 28) <= 1 and rotated["w"] > 250, rotated
    assert abs(rotated["w"] / rotated["h"] - 2) < 0.04, rotated
    print("PASS centered stretch, circular scaling and Shift proportions on rotated frames")

    # Screen deltas must be divided by the current zoom, including on touch release.
    touch("Start", (500, 410), (740, 410))
    touch("Move", (380, 410), (860, 410))
    touch("End")
    touch("Start", (680, 520))
    touch("Move", (880, 520))
    page.wait_for_timeout(1100)
    touch("Move", (966, 519))
    touch("End")
    saved = objects()
    scaled = saved[-1]
    assert scaled["type"] == "line" and abs(scaled["w"] - 143) < 0.1, scaled
    assert scaled["h"] < 0.02

    touch("Start", (200, 570))
    touch("Move", (440, 570))
    page.wait_for_timeout(1100)
    touch("Move", (485, 520))
    touch("Start", (485, 520), (780, 520))
    touch("End")
    assert objects() == saved
    touch("Start", (210, 585))
    touch("Move", (445, 585))
    touch("End")
    resumed = objects()
    assert resumed[:-1] == saved and resumed[-1]["type"] == "pen"
    expect(pen).to_have_attribute("aria-pressed", "true")
    print("PASS 2x touch adjustment, second-finger rollback and immediate next stroke")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1240, "height": 820}, has_touch=True, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
