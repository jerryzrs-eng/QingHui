"""Exercise whiteboard page ordering with native mouse and touch input."""
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"


def exercise(page):
    page.set_default_timeout(6000)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    key, mouse = page.keyboard.press, page.mouse
    pages = page.locator('#dock [data-act="pages"]')
    picker = page.locator("#menu .wb-list")
    names = picker.locator(".wb-page .wb-page-name")
    moving = page.locator("#menu .wb-list.reordering")
    cdp = page.context.new_cdp_session(page)
    expect(pages).to_be_visible()

    def touch(event, point=None):
        cdp.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [] if point is None else [{"id": 1, "x": point[0], "y": point[1]}],
        })

    def slide(start, end):
        for i in range(1, 9):
            touch("Move", tuple(a + (b - a) * i / 8 for a, b in zip(start, end)))

    def center(index):
        rect = names.nth(index).bounding_box()
        return rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2

    def save():
        with page.expect_download() as event:
            key("Control+s")
        return json.loads(event.value.path().read_bytes())

    def check(boards, current):
        doc = save()
        assert doc["boards"] == boards, [b["name"] for b in doc["boards"]]
        assert doc["active"] == current["id"]

    def check_picker(boards, current):
        expect(picker).to_be_visible()
        expect(moving).to_have_count(0)
        expect(picker.locator(".wb-page-name span")).to_have_text([b["name"] for b in boards])
        expect(picker.locator(".wb-page-name b")).to_have_text([str(i + 1) for i in range(len(boards))])
        expect(picker.locator(".wb-page-name.active")).to_have_attribute("data-act", "tab:" + current["id"])
        expect(picker.locator('.wb-page-name[aria-expanded="true"]')).to_have_count(0)
        expect(pages).to_have_text(f"{boards.index(current) + 1} / {len(boards)}")

    # Keep a stroke on the first page to check that moving a page also moves
    # its content. Other pages have distinct IDs and default names.
    mouse.move(120, 160)
    mouse.down()
    mouse.move(290, 160, steps=5)
    mouse.up()
    for _ in range(4):
        key("Control+t")
    original = save()["boards"]
    a, b, c, d, e = original
    assert a["objects"] and not e["objects"]
    pages.click()
    start, target = center(4), center(1)
    mouse.move(*start)
    mouse.down()
    mouse.move(*target, steps=10)
    expect(moving).to_be_visible()
    mouse.up()
    by_mouse = [a, e, b, c, d]
    check_picker(by_mouse, e)
    expect(page.locator('#dock [data-act="next"]')).to_be_enabled()
    mouse.move(*center(0))
    mouse.down()
    mouse.move(*center(3), steps=8)
    expect(moving).to_be_visible()
    key("Escape")
    expect(moving).to_have_count(0)
    mouse.up()
    check_picker(by_mouse, e)
    check(by_mouse, e)
    key("Control+z")
    check(original, e)
    key("Control+y")
    check(by_mouse, e)
    print("PASS direct mouse reorder, active page, numbering, Escape, undo and redo")

    # A vertical move after a stationary hold sorts. An early horizontal
    # movement must still reveal the existing slide actions.
    pages.tap()
    start, target = center(0), center(3)
    # Holding in place neither navigates nor opens the native context menu.
    touch("Start", start)
    expect(moving).to_be_visible()
    page.wait_for_timeout(250)
    touch("End")
    check_picker(by_mouse, e)
    touch("Start", start)
    expect(moving).to_be_visible()
    slide(start, target)
    touch("End")
    by_touch = [e, b, c, a, d]
    check_picker(by_touch, e)
    expect(page.locator('#dock [data-act="prev"]')).to_be_disabled()
    x, y = center(2)
    touch("Start", (x + 125, y))
    slide((x + 125, y), (x - 100, y + 5))
    touch("End")
    expect(names.nth(2)).to_have_attribute("aria-expanded", "true")
    names.nth(1).click(button="right")
    expect(names.nth(2)).to_have_attribute("aria-expanded", "false")
    expect(names.nth(1)).to_have_attribute("aria-expanded", "true")
    # The revealed controls must not become reorder handles or trigger their
    # destructive action if the pointer moves away while pressed.
    remove = picker.locator('.wb-page.open [data-act^="removeTab:"]')
    remove.hover()
    rect = remove.bounding_box()
    mouse.down()
    mouse.move(rect["x"] + rect["width"] / 2, center(3)[1], steps=10)
    expect(moving).to_have_count(0)
    mouse.up()
    check_picker(by_touch, e)
    names.nth(1).click(button="right")
    key("Escape")
    check_picker(by_touch, e)
    check(by_touch, e)
    print("PASS long-press reorder without navigation, left swipe and right click")

    # System cancellation must leave both the order and current page alone.
    pages.tap()
    start, target = center(3), center(0)
    touch("Start", start)
    expect(moving).to_be_visible()
    slide(start, target)
    touch("Cancel")
    check_picker(by_touch, e)
    names.nth(3).tap()
    expect(picker).to_be_hidden()
    check(by_touch, a)
    expect(page.locator("#saved")).to_have_text("已自动保存")
    page.reload()
    expect(pages).to_be_visible()
    check(by_touch, a)
    print("PASS touch cancellation, short tap, saved order and draft recovery")

    for _ in range(9):
        key("Control+t")
    many = save()["boards"]
    pages.tap()
    initial = picker.evaluate("el => el.scrollTop")
    assert initial > 100
    box = picker.bounding_box()
    x, y = box["x"] + 96, box["y"] + 58
    touch("Start", (x, y))
    slide((x, y), (x + 5, y + 165))
    # Holding after the scroll has started must not take ownership of it.
    page.wait_for_timeout(550)
    expect(moving).to_have_count(0)
    touch("End")
    assert picker.evaluate("el => el.scrollTop") < initial - 50
    check_picker(many, many[-1])
    check(many, many[-1])
    print("PASS early vertical swipe scrolls a long list without sorting or switching pages")

    # Leave the pointer still at the edge. The target must follow the list as
    # it scrolls, including when no new pointermove arrives before release.
    pages.click()
    box = picker.bounding_box()
    x, y = center(-1)
    mouse.move(x, y)
    mouse.down()
    mouse.move(x, box["y"] + 5, steps=10)
    expect(moving).to_be_visible()
    page.wait_for_function("el => el.scrollTop <= 1", arg=picker.element_handle())
    mouse.up()
    check_picker([many[-1], *many[:-1]], many[-1])
    start = center(0)
    touch("Start", start)
    expect(moving).to_be_visible()
    slide(start, (start[0], box["y"] + box["height"] - 5))
    page.wait_for_function("el => el.scrollTop + el.clientHeight >= el.scrollHeight - 1",
                           arg=picker.element_handle())
    touch("End")
    check_picker(many, many[-1])
    check(many, many[-1])
    print("PASS mouse and touch edge scrolling to both ends of a long list")

    # The picker has focus during a mouse drag. F11 must still reach the
    # layout switch, and releasing after that must not commit the preview.
    pages.click()
    mouse.move(*center(-1))
    mouse.down()
    mouse.move(*center(-3), steps=8)
    expect(moving).to_be_visible()
    key("F11")
    mouse.up()
    expect(page.locator("#tabs")).to_be_visible()
    expect(page.locator("#tabs button span")).to_have_text([b["name"] for b in many])
    expect(page.locator("#tabs .active")).to_have_attribute("data-act", "tab:" + many[-1]["id"])
    print("PASS switch layouts mid-drag without committing or changing the active page")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 1024, "height": 720}, has_touch=True)
        errors = []
        page.on("pageerror", lambda exc: errors.append(exc.stack))
        exercise(page)
        assert not errors, errors
