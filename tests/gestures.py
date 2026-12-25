"""Pointer angle constraints, floating selection tools and one-shot drag copy."""
import json
from math import atan2, degrees
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import enter_editor, launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    # Exercise the copy button's native event path without touching the OS clipboard.
    page.add_init_script("""document.execCommand = command => {
        if (command !== 'copy') return false
        window.clip = new DataTransfer()
        return !document.dispatchEvent(new ClipboardEvent('copy', {
            clipboardData: clip, cancelable: true
        }))
    }""")
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(10000)
    page.goto(URL)
    enter_editor(page)
    key = page.keyboard.press
    mouse = page.mouse
    find = page.locator
    bar = find("#quickBar")
    copy = bar.locator('[data-act="copy"]')
    badge = find("#angleBadge")

    def objects():
        with page.expect_download() as event:
            key("Control+s")
        doc = json.loads(event.value.path().read_bytes())
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def point(x, y):
        return paper["x"] + x, paper["y"] + y

    def drag(start, end, modifier=None):
        if modifier:
            page.keyboard.down(modifier)
        mouse.move(*point(*start))
        mouse.down()
        mouse.move(*point(*end), steps=5)
        mouse.up()
        if modifier:
            page.keyboard.up(modifier)

    def check_bar(handle):
        expect(copy).to_be_visible()
        expect(bar.locator('[data-act="delete"]')).to_be_visible()
        assert bar.evaluate("""(el, [x, y]) => {
            const r = el.getBoundingClientRect()
            const s = document.querySelector('#surface').getBoundingClientRect()
            return r.left >= s.left && r.top >= s.top && r.right <= s.right && r.bottom <= s.bottom
                && document.elementFromPoint(x, y)?.id === 'surface'
        }""", point(*handle))

    find('footer [data-act="add"]').click()
    expect(find("#tabs button")).to_have_count(2)
    find("#tabs button").last.click()
    for prop, value in (("w", 960), ("h", 600)):
        field = find(f'#panel [data-prop="{prop}"]')
        field.fill(str(value))
        field.press("Enter")
    find('footer [data-act="zoomMenu"]').click()
    find('#menu [data-act="zoom:1"]').click()
    paper = find("#paper").bounding_box()

    for start, end, modifier in [
        ((80, 80), (280, 225), None), ((80, 320), (280, 465), "Alt"),
        ((400, 100), (600, 103), None), ((750, 100), (753, 300), None),
    ]:
        key("l")
        drag(start, end, modifier)
    snapped, free, horizontal, vertical = objects()
    assert abs(degrees(atan2(snapped["h"], snapped["w"])) - 37) < 0.01
    assert (free["w"], free["h"]) == (200, 145)
    assert horizontal["h"] < 0.1 and vertical["w"] < 0.1
    # Rotate the free diagonal until its visible direction is horizontal.
    mouse.click(*point(180, 392.5))
    mouse.move(*point(180, 294))
    mouse.down()
    mouse.move(*point(121, 312), steps=6)
    expect(badge).to_have_text("0°")
    mouse.up()
    line = objects()[1]
    assert abs(degrees(atan2(line["h"], line["w"])) + line["angle"] - 360) < 1e-6
    # Only the actual rotated frame is draggable, not its axis-aligned bounds.
    mouse.move(*point(286, 475))
    expect(find("#surface")).to_have_css("cursor", "default")
    mouse.move(*point(151, 352))
    expect(find("#surface")).to_have_css("cursor", "move")
    drag((151, 352), (211, 408), "Alt")
    assert objects()[1] == dict(line, x=line["x"] + 60, y=line["y"] + 56)
    print("PASS dragging in the empty interior of a rotated line frame")
    key("Control+a")
    key("Delete")

    key("r")
    drag((260, 160), (500, 280))
    check_bar((380, 134))
    mouse.move(*point(380, 134))
    mouse.down()
    # Around the center (380, 220), these two positions are 36.1° and 23.4°.
    for x, y, angle in [(474, 91, 37), (459, 37, 23)]:
        mouse.move(*point(x, y), steps=4)
        expect(badge).to_be_visible()
        expect(badge).to_have_text(f"{angle}°")
        expect(find('[data-prop="angle"]')).to_have_value(str(angle))
    mouse.up()
    expect(badge).to_be_hidden()
    assert objects()[0]["angle"] == 23
    key("Control+z")
    key("Control+a")
    print("PASS snapped and free lines, visible live angles and integer rotation")

    original, = objects()
    copy.click()
    expect(copy).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("!!(clip.getData('application/x-qinghui') && clip.getData('text/plain'))")
    copy.click()
    expect(copy).to_have_attribute("aria-pressed", "false")
    copy.click()
    key("Escape")
    expect(copy).to_be_visible()
    expect(copy).to_have_attribute("aria-pressed", "false")
    copy.click()
    mouse.move(*point(380, 220))
    mouse.down()
    mouse.move(*point(580, 320), steps=3)
    key("Escape")
    mouse.up()
    assert objects() == [original]
    expect(copy).to_have_attribute("aria-pressed", "false")
    copy.click()
    drag((380, 220), (680, 220))
    expect(copy).to_have_attribute("aria-pressed", "false")
    first, second = objects()
    assert first == original and second["id"] != original["id"] and second["x"] == 560
    expect(find('#panel [data-prop="x"]')).to_have_value("560")
    page.evaluate("""document.dispatchEvent(new ClipboardEvent('paste', {clipboardData: clip}))""")
    pasted = objects()
    assert len(pasted) == 3 and pasted[2]["x"] == original["x"] + 20
    key("Control+z")
    assert objects() == [first, second]
    key("Control+z")
    assert objects() == [original]

    key("Control+a")
    drag((380, 220), (680, 220), "Control")
    pair = objects()
    assert len(pair) == 2 and pair[0] == original and pair[1]["x"] == 560
    for grouped in (False, True):
        key("Control+a")
        if grouped:
            bar.locator('[data-act="group"]').click()
            expect(bar.locator('[data-act="ungroup"]')).to_be_visible()
        check_bar((530, 134))
        before = objects()
        copy.click()
        x = 530 if grouped else 380
        mouse.move(*point(x, 220))
        expect(find("#surface")).to_have_css("cursor", "copy")
        drag((x, 220), (x, 420))
        result = objects()
        assert result[:2] == before and [o["y"] for o in result[2:]] == [360, 360]
        assert len({o["id"] for o in result}) == 4
        if grouped:
            assert result[2]["groups"] == result[3]["groups"] != before[0]["groups"]
        bar.locator('[data-act="delete"]').click()
        assert objects() == before
    print("PASS copy toggle, clipboard, Ctrl+drag, undo, selection and independent group copies")

    page.set_viewport_size({"width": 840, "height": 540})
    find('header [data-act="whiteboard"]').click()
    find('#dock [data-act="add"]').click()
    paper = find("#paper").bounding_box()
    key("r")
    drag((684, 372), (834, 466))
    check_bar((759, 346))
    assert bar.bounding_box()["y"] + bar.bounding_box()["height"] <= find("#dock").bounding_box()["y"]
    copy.click()
    drag((759, 419), (459, 219))
    assert len(objects()) == 2
    expect(copy).to_have_attribute("aria-pressed", "false")
    find('#dock [data-act="more"]').click()
    find('#menu [data-act="boardProps"]').click()
    panel_copy = find('#panel [data-act="copy"]')
    panel_copy.click()
    expect(panel_copy).to_have_attribute("aria-pressed", "true")
    panel_copy.click()
    expect(panel_copy).to_have_attribute("aria-pressed", "false")
    print("PASS compact whiteboard tools near the lower-right edge and dock")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
