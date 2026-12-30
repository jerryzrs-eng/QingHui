"""Board navigation, pointer-driven row actions and recoverable deletions."""
import json
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch


INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"


def exercise(page):
    page.set_default_timeout(6000)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.clock.install()
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    dock, menu = find("#dock"), find("#menu")
    rows = menu.locator(".wb-list .wb-page")
    notice = find("#pageUndo")
    clock = notice.locator(".undo-count")
    touch = page.context.new_cdp_session(page)
    expect(dock).to_be_visible()

    def button(action, scope=dock):
        return scope.locator(f'[data-act="{action}"]')

    def save():
        with page.expect_download() as event:
            key("Control+s")
        return json.loads(event.value.path().read_bytes())

    def check(boards, active):
        doc = save()
        assert doc["boards"] == list(boards)
        assert doc["active"] == active["id"]

    def stroke():
        page.mouse.move(160, 130)
        page.mouse.down()
        page.mouse.move(480, 155, steps=5)
        page.mouse.up()

    def entry(index):
        return rows.nth(index).locator('[data-act^="tab:"]')

    def expanded(index, opened):
        expect(entry(index)).to_have_attribute("aria-expanded", str(opened).lower())
        rows.nth(index).evaluate("""async row => {
            await Promise.allSettled(row.getAnimations({subtree: true}).map(a => a.finished))
        }""")

    def swipe(index, left=True):
        r = rows.nth(index).bounding_box()
        x1, x2, y = r["x"] + 20, r["x"] + r["width"] - 20, r["y"] + r["height"] / 2
        if left:
            x1, x2 = x2, x1
        for step in range(9):
            point = dict(id=1, x=x1 + (x2 - x1) * step / 8, y=y)
            touch.send("Input.dispatchTouchEvent", {
                "type": "touchMove" if step else "touchStart", "touchPoints": [point]
            })
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        expanded(index, left)

    def reveal(index):
        entry(index).click(button="right")
        expanded(index, True)

    def action(index, board, command):
        button("pages").click()
        reveal(index)
        button(command + ":" + board["id"], rows.nth(index)).click()
        expect(menu).to_be_hidden()

    def remove(index, board):
        action(index, board, "removeTab")
        expect(notice).to_be_visible()
        expect(button("restorePage", notice)).to_be_enabled()
        expect(clock).to_contain_text("10")
        check_notice_position()

    def check_notice_position():
        # ResizeObserver updates the row count on the next frame. Do not
        # compare a pre-resize notice with a post-resize dock.
        page.wait_for_function("document.querySelector('#dock').dataset.fit.startsWith(innerWidth + '/' + innerHeight + '/')")
        rect = notice.bounding_box()
        assert abs(rect["x"] + rect["width"] / 2 - page.viewport_size["width"] / 2) <= 2
        gap = dock.bounding_box()["y"] - (rect["y"] + rect["height"])
        assert 8 <= gap <= 20, gap

    def restore():
        button("restorePage", notice).tap()
        expect(notice).to_be_hidden()

    # The only page must be protected, including through a swiped-open row.
    expect(button("prev")).to_be_disabled()
    expect(button("add")).to_be_enabled()
    expect(button("next")).to_have_count(0)
    key("PageDown")
    stroke()
    first, = save()["boards"]
    assert len(first["objects"]) == 1
    button("pages").tap()
    add = button("add", menu)
    row_rect, add_rect = rows.first.bounding_box(), add.bounding_box()
    assert all(abs(row_rect[k] - add_rect[k]) <= 1 for k in ["x", "width", "height"])
    assert add_rect["y"] >= row_rect["y"] + row_rect["height"]
    swipe(0)
    expect(button("removeTab:" + first["id"], menu)).to_be_disabled()
    swipe(0, left=False)
    expect(menu).to_be_visible()
    key("Escape")
    button("pages").tap()
    swipe(0)
    # Empty-canvas taps dismiss one layer at a time without leaving pen dots.
    page.touchscreen.tap(188, 260)
    expanded(0, False)
    expect(menu).to_be_visible()
    page.touchscreen.tap(188, 260)
    expect(menu).to_be_hidden()
    check([first], first)
    button("add").tap()
    button("prev").tap()
    expect(button("next")).to_be_enabled()
    expect(button("add")).to_have_count(0)
    key("Control+t")
    initial = save()
    a, b, c = initial["boards"]
    assert a == first and initial["active"] == c["id"]
    key("PageDown")
    check([a, b, c], c)
    button("prev").tap()
    button("next").tap()
    check([a, b, c], c)
    print("PASS single remaining page, bottom add row, merged next/add and keyboard navigation")

    # Neither a swipe nor a context click may activate the row under the pointer.
    button("pages").tap()
    swipe(0)
    expect(entry(2)).to_have_class(re.compile(r"\bactive\b"))
    reveal(1)
    expanded(0, False)
    key("Escape")
    expanded(1, False)
    expect(menu).to_be_visible()
    swipe(0)
    button("renameTab:" + a["id"], menu).tap()
    find("#newName").fill("受力分析")
    find("dialog .primary").click()
    a["name"] = "受力分析"
    check([a, b, c], c)
    action(0, a, "cloneTab")
    after_clone = save()
    clone = after_clone["boards"][1]
    assert clone["id"] != a["id"] and clone["name"].startswith(a["name"])
    assert clone["objects"][0]["points"] == a["objects"][0]["points"]
    assert clone["objects"][0]["id"] != a["objects"][0]["id"]
    check([a, clone, b, c], clone)
    action(1, clone, "renameTab")
    find("#newName").fill("分解力")
    find("dialog .primary").click()
    clone["name"] = "分解力"
    check([a, clone, b, c], clone)
    action(1, clone, "cloneTab")
    active_copy = save()["boards"][2]
    assert active_copy["id"] != clone["id"] and active_copy["name"].startswith(clone["name"])
    check([a, clone, active_copy, b, c], active_copy)
    key("Control+z")
    check([a, clone, b, c], clone)
    print("PASS left swipe, right click, folding, rename and independent clone of the chosen page")

    remove(0, a)
    check([clone, b, c], clone)
    # The notice should follow the dock when it wraps to two rows mid-countdown.
    original_size = page.viewport_size
    page.set_viewport_size({"width": 720, "height": 600})
    check_notice_position()
    restore()
    page.set_viewport_size(original_size)
    check([a, clone, b, c], clone)
    remove(1, clone)
    check([a, b, c], b)
    restore()
    check([a, clone, b, c], clone)
    remove(1, clone)
    stroke()
    restore()
    b["objects"] = save()["boards"][2]["objects"]
    assert len(b["objects"]) == 1 and b["objects"][0]["type"] == "pen"
    check([a, clone, b, c], b)
    button("next").click()
    remove(3, c)
    check([a, clone, b], b)
    button("prev").click()
    restore()
    check([a, clone, b, c], clone)
    print("PASS undo only the deleted page, preserving later writing and navigation")

    remove(1, clone)
    remove(1, b)
    expect(find("#pageUndo:visible")).to_have_count(1)
    restore()
    check([a, b, c], b)
    remove(0, a)
    page.clock.run_for(5100)
    expect(clock).to_have_text(re.compile(r".*[45]\D*"))
    page.clock.run_for(5200)
    expect(notice).to_be_hidden()
    check([b, c], b)
    key("Control+z")
    check([a, b, c], b)
    print("PASS latest deletion only, ten-second timeout and keyboard undo afterward")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": 960, "height": 640}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        assert not errors, errors
