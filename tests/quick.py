"""Touch selection menus, cross-layout shape history and mixed selections."""
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser import launch

URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(8000)
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    dock, bar, menu = find("#dock"), find("#quickBar"), find("#menu")
    picker = find("#shapeLibrary")
    expect(dock).to_be_visible()

    def tap(action, scope=dock):
        scope.locator(f'[data-act="{action}"]').tap()

    def actions(scope, prefix):
        return scope.locator(f'[data-act^="{prefix}:"]').evaluate_all(
            "buttons => buttons.map(b => b.dataset.act.split(':')[1])"
        )

    def objects():
        with page.expect_download() as event:
            key("Control+s")
        doc = json.loads(event.value.path().read_bytes())
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def check_targets(scope):
        assert scope.locator("button:visible").evaluate_all("""buttons =>
            buttons.length && buttons.every(b => b.offsetWidth >= 44 && b.offsetHeight >= 44)
        """)

    def open_style(name):
        tap("quick:" + name, bar)
        expect(menu.locator(f'.quick-menu[data-style="{name}"]')).to_be_visible()
        check_targets(menu)
        assert menu.evaluate("""el => {
            const r = el.getBoundingClientRect()
            return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
        }""")

    def choose(name, action):
        open_style(name)
        tap(action, menu)
        expect(menu).to_be_hidden()

    def place(kind, x, y):
        tap("more")
        tap("tool:" + kind, picker)
        page.touchscreen.tap(x, y)
        expect(bar).to_be_visible()

    # Picking a tool is not an insertion. The first gallery has no recent items.
    tap("more")
    assert not actions(picker, "recent")
    check_targets(picker.locator(".shapegrid").first)
    tap("tool:ellipse", picker)
    key("Escape")
    place("rect", 760, 390)
    check_targets(bar)
    assert actions(bar, "quick") == ["fill", "stroke", "sw", "dash"]
    open_style("fill")
    expect(menu.locator('[data-act^="paint:fill:"]:visible')).to_have_count(6)
    tap("palette", menu)
    check_targets(menu)
    tap("paint:fill:#9253f3", menu)
    expect(bar.locator('[data-act="quick:fill"] .quick-sample')).to_have_attribute("data-color", "#9253f3")
    choose("stroke", "paint:stroke:#ffcf45")
    choose("sw", "lineSize:7")
    choose("dash", "dash:dot")
    rect, = objects()
    assert (rect["fill"], rect["stroke"], rect["sw"], rect["dash"]) == ("#9253f3", "#ffcf45", 7, "dot")
    key("Control+z")
    key("Control+a")
    open_style("dash")
    expect(menu.locator('[data-act="dash:solid"]')).to_have_class("active")
    key("Escape")
    print("PASS touch gallery and floating fill, palette, border, weight, line style and undo")

    # The direct shortcut lands on the curves within the complete gallery.
    tap("more")
    more = menu.locator(".wb-more button")
    expect(more).to_have_text(["文本", "图片", "坐标系", "受力分析", "遮挡板", "属性"])
    check_targets(menu.locator(".wb-more"))
    assert more.evaluate_all("""buttons => {
        const pos = buttons.map(el => el.getBoundingClientRect())
        return pos.every((r, i) => Math.abs(r.width - pos[0].width) < 1 && r.height === pos[0].height &&
            r.y === pos[0].y && (!i || r.left >= pos[i-1].right))
    }""")
    tap("tool:shapes:curves")
    expect(picker.locator('.shape-categories [aria-pressed=true]')).to_have_text("函数曲线")
    expect(picker.get_by_role("heading", name="函数曲线")).to_be_in_viewport(ratio=1)
    plots = picker.locator(".shapegrid.curves button")
    expect(plots).to_have_count(13)
    expect(plots.first).to_have_attribute("data-act", "tool:fnAxes")
    expect(plots.first).to_have_text("直角坐标系")
    expect(plots.last).to_be_in_viewport(ratio=1)
    expect(picker.locator('[data-act="tool:rect"]')).to_have_count(1)
    tap("tool:fnQuadratic", picker)
    page.touchscreen.tap(260, 210)
    expect(bar).to_be_visible()
    print("PASS equal shortcuts below the gallery, direct curve category and touch insertion")
    assert actions(bar, "quick") == ["stroke", "sw", "dash"]
    open_style("stroke")
    expect(menu.locator('[data-act="none:stroke"]')).to_have_count(0)
    tap("paint:stroke:#38cf91", menu)
    choose("sw", "lineSize:5")
    choose("dash", "dash:dash")
    rect, curve = objects()
    assert (curve["stroke"], curve["sw"], curve["dash"]) == ("#38cf91", 5, "dash")
    key("Control+a")
    assert actions(bar, "quick") == ["stroke", "sw", "dash"]
    expect(bar.locator('[data-act="group"]')).to_be_visible()
    choose("dash", "dash:dot")
    assert all(o["dash"] == "dot" for o in objects())

    tap("more")
    tap("tool:text", menu)
    page.touchscreen.tap(210, 340)
    find("#editor").fill("速度")
    key("Control+Enter")
    expect(bar.locator('[data-act="edit"]')).to_be_visible()
    assert actions(bar, "quick") == ["fill", "size", "format"]
    choose("size", "typeSize:56")
    choose("fill", "paint:fill:#ff615f")
    for action in ("toggle:bold", "toggle:italic", "toggle:underline", "justify:center"):
        choose("format", action)
    text = objects()[-1]
    assert text["bold"] and text["italic"] and text["underline"]
    assert (text["size"], text["fill"], text["align"]) == (56, "#ff615f", "center")
    key("Control+a")
    expect(bar.locator('[data-act="delete"]')).to_be_visible()
    assert not actions(bar, "quick")
    # A mixed bold selection becomes uniformly bold on the first tap,
    # then uniformly normal on the second.
    tap("add")
    for x in (80, 470):
        tap("more")
        tap("tool:text", menu)
        page.touchscreen.tap(x, 205)
        find("#editor").fill(str(x))
        key("Control+Enter")
        if x == 470:
            choose("format", "toggle:bold")
    first, second = objects()
    for o in (first, second):
        assert (o["size"], o["fill"], o["align"]) == (56, "#ff615f", "center")
        assert o["italic"] and o["underline"]
    assert first["bold"] and not second["bold"]
    key("Control+a")
    choose("format", "toggle:bold")
    assert [o["bold"] for o in objects()] == [True, True]
    choose("format", "toggle:bold")
    assert [o["bold"] for o in objects()] == [False, False]
    tap("more")
    tap("tool:text", menu)
    page.touchscreen.tap(85, 375)
    find("#editor").fill("合计")
    key("Control+Enter")
    last = objects()[-1]
    assert not last["bold"] and last["italic"] and last["size"] == 56
    print("PASS curve, text and common multi-selection styles")

    tap("more")
    expect(picker.locator(".shape-results h4").first).to_have_text("最近")
    assert actions(picker, "recent") == ["fnQuadratic", "rect"]
    tap("recent:rect", picker)
    page.touchscreen.tap(530, 250)
    tap("boardMenu")
    tap("whiteboard", menu)
    expect(dock).to_be_hidden()
    tap("tool:shapes", find("nav"))
    assert actions(picker, "recent") == ["rect", "fnQuadratic"]
    kinds = [name for name in actions(picker, "tool") if name not in ("rect", "fnQuadratic")][:13]
    key("Escape")
    tap("tool:line", find("nav"))
    find("#surface").click(position={"x": 220, "y": 250})
    assert actions(bar, "quick") == ["stroke", "sw", "dash"]
    tap("quick:dash", bar)
    tap("dash:dash", menu)
    expect(find('#panel [data-prop="dash"]')).to_have_value("dash")
    assert objects()[-1]["dash"] == "dash"
    print("PASS editor line menu and synchronized inspector")

    # Insert distinct shapes through the editor and reopen the app to verify
    # the persisted order and 12-item cap without relying on storage internals.
    for kind in kinds:
        page.evaluate("""type => {
            document.querySelector('nav [data-act="tool:shapes"]').click()
            document.querySelector('#shapeLibrary [data-act="tool:' + type + '"]').click()
        }""", kind)
        page.locator("#surface").click(position={"x": 200, "y": 230})
    page.reload()
    expect(dock).to_be_visible()
    tap("more")
    assert actions(picker, "recent") == kinds[::-1][:12]
    print("PASS insert-only, deduplicated recent shapes across layouts and reload")

    # On short whiteboards the category rail has to scroll independently.
    active = picker.locator('.shape-categories button[aria-pressed="true"]')
    results = picker.locator(".shape-results")
    rail = picker.locator(".shape-categories")
    expect(rail.locator("button").first).to_have_text("最近")
    expect(rail.get_by_text("全部", exact=True)).to_have_count(0)
    expect(picker.locator(".library-head b")).to_have_text("形状库")
    expect(picker.locator('.library-head [data-act="lab:new"]')).to_have_text("实验数据")
    rail.get_by_text("箭头", exact=True).tap()
    expect(active).to_have_text(["箭头"])
    title = results.get_by_role("heading", name="箭头", exact=True)
    expect(title).to_be_in_viewport(ratio=1)
    expect(title.locator("+ .shapegrid button").first).to_be_in_viewport(ratio=1)
    assert results.evaluate("el => 0 < el.scrollTop && el.scrollTop + el.clientHeight < el.scrollHeight")
    rail.get_by_text("最近", exact=True).tap()
    expect(active).to_have_text(["最近"])
    expect(results).to_have_js_property("scrollTop", 0)
    expect(results.get_by_role("heading", name="最近")).to_be_in_viewport(ratio=1)
    recent = rail.get_by_text("最近", exact=True)
    pinned = recent.bounding_box()
    groups = rail.locator(".shape-groups")
    page.emulate_media(reduced_motion="no-preference")
    groups.evaluate("""el => {
        el.positions = []
        el.addEventListener('scroll', () => el.positions.push(el.scrollTop))
    }""")
    # Keep the same set of buttons under the pointer throughout a series of
    # jumps. The first wheel input should recenter even within the same group.
    groups.evaluate("""async el => {
        // Leave the first category in this sequence at the top, so every
        // subsequent tap fits above the new fixed tool row.
        el.scrollTop = el.children[3].offsetTop - el.children[0].offsetTop
        await new Promise(requestAnimationFrame)
        el.positions = []
    }""")
    initial_top = groups.evaluate("el => el.scrollTop")
    for name in ["函数曲线", "星与旗帜", "最近", "星与旗帜", "箭头"]:
        rail.get_by_text(name, exact=True).tap()
        expect(active).to_have_text([name])
        expect(picker.locator(".shape-results.jumping")).to_have_count(0)
        expect(groups).to_have_js_property("scrollTop", initial_top)
    assert not groups.evaluate("el => el.positions")
    results.hover()
    page.mouse.wheel(0, 48)
    page.wait_for_function("el => el.positions.length > 0", arg=groups.element_handle())
    expect(rail.locator(".shape-highlight")).to_have_count(0)
    expect(active).to_have_text(["箭头"])
    box, viewport = active.bounding_box(), groups.bounding_box()
    assert abs(box["y"] + box["height"] / 2 - viewport["y"] - viewport["height"] / 2) <= 1
    print("PASS tab taps keep the list still until the user scrolls the results")
    before_recent = results.evaluate("el => el.scrollTop")
    left_top = groups.evaluate("el => el.scrollTop")
    recent.tap()
    expect(results).to_have_js_property("scrollTop", 0)
    rail.get_by_text("箭头", exact=True).tap()
    expect(picker.locator(".shape-results.jumping")).to_have_count(0)
    expect(results).to_have_js_property("scrollTop", before_recent)
    expect(groups).to_have_js_property("scrollTop", left_top)
    for name in ["流程图", "箭头"]:
        groups.evaluate("el => el.positions = []")
        results.get_by_role("heading", name=name, exact=True).evaluate("h => h.scrollIntoView({block: 'start'})")
        expect(active).to_have_text([name])
        expect(rail.locator(".shape-highlight")).to_have_count(0)
        box, viewport = active.bounding_box(), groups.bounding_box()
        assert abs(box["y"] + box["height"] / 2 - viewport["y"] - viewport["height"] / 2) <= 1
        assert len(set(groups.evaluate("el => el.positions"))) > 2
        assert recent.bounding_box() == pinned
    print("PASS right-side scrolling smoothly centers categories below the fixed Recent row")
    results.evaluate("el => el.scrollTop = el.scrollHeight")
    expect(active).to_have_text(["符号与图示"])
    expect(results.locator('h4[aria-current="true"]')).to_have_text("符号与图示")
    expect(active).to_be_in_viewport(ratio=1)
    expect(rail.get_by_text("矩形", exact=True)).not_to_be_in_viewport()
    expect(recent).to_be_in_viewport(ratio=1)
    assert recent.bounding_box() == pinned
    expect(rail.locator(".shape-highlight")).to_have_count(0)
    manual_top = groups.evaluate("el => el.scrollTop")
    assert manual_top > 0
    last = rail.get_by_text("符号与图示", exact=True)
    last_box = last.bounding_box()
    # Tap the original screen position without Playwright scrolling it into view.
    page.touchscreen.tap(pinned["x"] + pinned["width"] / 2, pinned["y"] + pinned["height"] / 2)
    expect(results).to_have_js_property("scrollTop", 0)
    expect(active).to_have_text(["最近"])
    expect(active).to_be_in_viewport(ratio=1)
    expect(groups).to_have_js_property("scrollTop", manual_top)
    assert last.bounding_box() == last_box
    key("Escape")
    tap("more")
    expect(groups).to_have_js_property("scrollTop", manual_top)
    recent.tap()
    page.touchscreen.tap(last_box["x"] + last_box["width"] / 2, last_box["y"] + last_box["height"] / 2)
    expect(active).to_have_text(["符号与图示"])
    expect(picker.locator(".shape-results.jumping")).to_have_count(0)
    expect(groups).to_have_js_property("scrollTop", manual_top)
    assert results.evaluate("el => el.scrollTop > 0")
    print("PASS Recent returns only the results to the top and keeps the previous group in place")


def check_group_styles(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.set_default_timeout(5000)
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    expect(find("#dock")).to_be_visible()

    def press(scope, action):
        find(f'{scope} [data-act="{action}"]').tap()

    def place(kind, x, y, entry="tool"):
        if find("#dock").is_visible():
            press("#dock", "more")
        else:
            press("nav", "tool:shapes")
        press("#shapeLibrary", f"{entry}:{kind}")
        find("#surface").tap(position={"x": x, "y": y})

    def style(name, action):
        press("#quickBar", "quick:" + name)
        press("#menu", action)

    def change(name, value):
        field = find(f'#panel [data-prop="{name}"]')
        field.fill(str(value))
        field.press("Enter")

    def objects():
        with page.expect_download() as event:
            key("Control+s")
        doc = json.loads(event.value.path().read_bytes())
        return next(b["objects"] for b in doc["boards"] if b["id"] == doc["active"])

    def colors(o):
        return o["fill"], o["stroke"], o["sw"]

    default = ("#6596ff", "#255edc", 2)
    red, yellow, green = "#ff615f", "#ffcf45", "#38cf91"
    place("rect", 210, 280)
    place("roundRect", 550, 280)
    style("stroke", "paint:stroke:" + red)
    style("sw", "lineSize:7")
    style("dash", "dash:dot")
    key("v")
    page.touchscreen.tap(210, 280)
    style("fill", "paint:fill:" + yellow)
    key("Control+z")
    place("rect", 880, 280, "recent")
    a, b, new = objects()
    assert colors(a) == default and colors(b) == (default[0], red, 7)
    assert colors(new) == (yellow, red, 7) and new["dash"] == "solid", new
    page.touchscreen.tap(210, 280)
    key("Control+d")
    assert colors(objects()[-1]) == default
    print("PASS per-field shape styles across objects and undo without inheriting dash")

    key("Control+t")
    place("rect", 220, 280, "flow")
    place("ellipse", 550, 280)
    rect, ellipse = objects()
    assert colors(rect) == (yellow, red, 7) and colors(ellipse) == default
    key("Control+a")
    style("stroke", "paint:stroke:" + green)
    key("F11")
    expect(find("header")).to_be_visible()
    place("triangle", 240, 250)
    assert colors(objects()[-1]) == (default[0], green, 2)
    change("opacity", 43)
    change("sw", 9)
    place("diamond", 520, 250)
    diamond = objects()[-1]
    assert colors(diamond) == (default[0], green, 9) and diamond["opacity"] == 100
    place("roundRect", 650, 420)
    assert colors(objects()[-1]) == (yellow, green, 7)
    print("PASS flowchart shortcuts, separate groups, mixed selection, inspector and layout switch")

    style("fill", "none:fill")
    place("rect", 430, 340)
    assert colors(objects()[-1]) == ("none", green, 7)
    style("stroke", "none:stroke")
    place("roundRect", 440, 345)
    assert colors(objects()[-1]) == (default[0], "none", 7)
    style("fill", "none:fill")
    place("rect", 450, 350)
    assert colors(objects()[-1]) == ("none", default[1], 7)
    change("sw", 0)
    place("rect", 460, 355)
    assert colors(objects()[-1]) == (default[0], default[1], 0)
    print("PASS last setting wins when no fill, no border or zero width would hide a shape")

    key("Control+t")
    key("l")
    find("#surface").click(position={"x": 270, "y": 200})
    place("star", 520, 250)
    key("Control+a")
    change("sw", 0)
    assert [o["sw"] for o in objects()] == [1, 0]
    place("star4", 560, 270)
    place("arrow", 420, 320)
    assert [o["sw"] for o in objects()[-2:]] == [0, 1]
    print("PASS mixed zero width respects the minimum width of lines only")

    style("stroke", "paint:stroke:" + green)
    change("sw", 8)
    press("header", "file")
    press("#menu", "new")
    find("dialog .primary").click()
    key("F11")
    expect(find("#dock")).to_be_visible()
    press("#dock", "tool:arrow")
    page.touchscreen.tap(260, 150)
    place("elbowConnector", 600, 210)
    place("blockArrow", 850, 170)
    place("fnLinear", 320, 460)
    style("stroke", "paint:stroke:" + red)
    style("sw", "lineSize:4")
    place("fnSin", 820, 460)
    saved = objects()
    assert [colors(o) for o in saved] == [
        ("none", green, 8), ("none", green, 8), default, ("none", red, 4), ("none", red, 4)]
    print("PASS new project, direct arrow, connectors, independent block arrows and curves")

    expect(find("#saved")).to_contain_text("已自动保存")
    page.reload()
    expect(find("#dock")).to_be_visible()
    place("arrow", 700, 290)
    restored = objects()
    assert restored[:-1] == saved and colors(restored[-1]) == ("none", "#fc523d", 5)
    print("PASS restarting keeps the drawing but clears group styles")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 920, "height": 620}, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        page.close()
        page = browser.new_page(viewport={"width": 1200, "height": 800}, has_touch=True)
        page.on("pageerror", lambda error: errors.append(error.stack))
        check_group_styles(page)
        assert not errors, errors
