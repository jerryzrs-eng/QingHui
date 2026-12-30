"""Verify the complete picker, then save, reopen and export a grid of every shape."""
import io
import json
import math
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import enter_editor, launch, new_finite_project


URL = "https://qinghui.invalid/"
INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


def check_title(results, name, offset=0):
    title = results.locator('h4[aria-current="true"]')
    expect(title).to_have_text([name])
    expect(results.page.locator('.shape-categories [aria-pressed="true"]')).to_have_text([name])
    assert abs(title.bounding_box()["y"] - results.bounding_box()["y"] - offset) < 1


def check_push(results, current, incoming):
    first = results.get_by_role("heading", name=current, exact=True)
    second = results.get_by_role("heading", name=incoming, exact=True)
    start, height = second.evaluate("h => [h.nextElementSibling.offsetTop - 2 * h.offsetHeight, h.offsetHeight]")
    # Sample the handoff in both directions, including a reversal partway through.
    for dy in [0, 8, 16, 8, height - 8, height, height - 8, 8, 0]:
        results.evaluate("(el, y) => el.scrollTop = y", start + dy)
        if dy < height / 2:
            check_title(results, current, -dy)
        else:
            check_title(results, incoming, height - dy)
        old, new = first.bounding_box(), second.bounding_box()
        assert abs(old["y"] + old["height"] - new["y"]) < 1
        assert abs(new["y"] - results.bounding_box()["y"] - (height - dy)) < 1


def picker(page):
    page.locator('nav [data-act="tool:shapes"]').click()
    menu = page.locator("#shapeLibrary")
    search = menu.locator("#shapeSearch")
    buttons = menu.locator('.shapegrid [data-act^="tool:"]:visible')
    expect(search).to_be_visible()
    groups = menu.locator(".shapegrid:visible").count()
    assert groups > 1, "Expected multiple categories"

    # Decode the actual SVG previews, including off-screen rows. A path element
    # with empty geometry or coordinates outside its viewBox paints no pixels.
    types = buttons.evaluate_all("""async buttons => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 32
        const ctx = canvas.getContext('2d', {willReadFrequently: true})
        const types = []
        for (const button of buttons) {
            const type = button.dataset.act.slice(5)
            const svg = button.querySelector('svg')
            if (!svg || !button.title.trim()) throw Error('Missing icon or title: ' + type)
            const markup = new XMLSerializer().serializeToString(svg)
            const image = new Image()
            image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)
            await image.decode()
            ctx.clearRect(0, 0, 32, 32)
            ctx.drawImage(image, 0, 0, 32, 32)
            const pixels = ctx.getImageData(0, 0, 32, 32).data
            if (!pixels.some((v, i) => i % 4 === 3 && v)) throw Error('Blank icon: ' + type)
            types.push(type)
        }
        return types
    }""")
    assert len(types) == len(set(types)), "Repeated shape identifier"

    # Scrolling highlights one category without filtering or stealing search focus.
    results = menu.locator(".shape-results")
    active = menu.locator('.shape-categories button[aria-pressed="true"]')
    first = buttons.first.element_handle()
    # Without recent shapes the first real group is Rectangles.
    check_title(results, "矩形")
    expect(menu.locator(".shape-categories button").first).to_have_text("最近")
    expect(menu.get_by_role("button", name="全部", exact=True)).to_have_count(0)
    expect(menu.locator(".library-head b")).to_have_text("形状库")
    expect(menu.locator('.library-head [data-act="shortcut:force"]')).to_be_visible()
    expect(results.locator("h4").first).to_have_text("矩形")
    curves = results.get_by_role("heading", name="函数曲线")
    curves.evaluate("h => h.scrollIntoView({block: 'start'})")
    check_title(results, "函数曲线")
    results.evaluate("el => el.scrollTop += 100")
    check_title(results, "函数曲线")
    check_push(results, "函数曲线", "物理")
    check_push(results, "物理", "箭头")
    expect(buttons.last).not_to_be_in_viewport()
    results.evaluate("el => el.scrollTop = el.scrollHeight")
    expect(buttons.last).to_be_in_viewport()
    check_title(results, "符号与图示")
    results.evaluate("el => el.scrollTop = 0")
    check_title(results, "矩形")
    expect(search).to_be_focused()
    assert first.evaluate("el => el.isConnected")

    # Sample every scroll event, including the events generated on the way
    # back to Recent. No intermediate heading should take over the highlight.
    page.emulate_media(reduced_motion="no-preference")
    results.evaluate("""el => {
        el.samples = []
        const selected = '.shape-categories button[aria-pressed="true"]'
        el.addEventListener('scroll', () => {
            const h = el.querySelector('h4[aria-current="true"]')
            el.samples.push([el.scrollTop, el.parentNode.querySelector(selected)?.textContent,
                h?.textContent, h?.getBoundingClientRect().top - el.getBoundingClientRect().top])
        })
    }""")
    rail = menu.locator(".shape-categories")
    for target, at_top in [("符号与图示", False), ("最近", True)]:
        results.evaluate("el => el.samples.length = 0")
        rail.get_by_text(target, exact=True).click()
        label = "矩形" if at_top else target
        check_title(results, label)
        page.wait_for_function("""([el, top]) => {
            const y = el.samples.at(-1)?.[0]
            return top ? y === 0 : y >= el.scrollHeight - el.clientHeight - 1
        }""", arg=[results.element_handle(), at_top])
        samples = results.evaluate("el => el.samples")
        assert len({row[0] for row in samples}) > 2, samples
        assert all(tab == title == label and abs(top) < 1 for _, tab, title, top in samples), samples
    print("PASS pinned titles follow the active tab on scroll, smooth jumps and return to top")

    # Wait for the actual tiles to arrive, since the title is pinned immediately.
    def jump(name):
        menu.locator(".shape-categories").get_by_role("button", name=name, exact=True).click()
        check_title(results, "矩形" if name == "最近" else name)
        expect(buttons).to_have_count(len(types))
        page.wait_for_function("""s => {
            const h = s.querySelector('h4[aria-current="true"]')
            return Math.abs(h.nextElementSibling.getBoundingClientRect().top - h.getBoundingClientRect().bottom) < 1
        }""", arg=results.element_handle())

    jump("流程图")
    expect(menu.locator('[data-act="flow:diamond"]')).to_be_in_viewport()
    expect(menu.locator('[data-act="tool:flowTerminator"]')).to_be_in_viewport()
    expect(menu.locator('[data-act="tool:heart"]')).to_have_count(1)
    expect(menu.locator('.library-head [role="status"]')).to_have_count(0)
    jump("动作按钮")
    jump("符号与图示")
    jump("矩形")
    jump("最近")
    assert first.evaluate("el => el.isConnected")
    search.fill("圆角矩形")
    expect(menu.locator('[data-act="tool:roundRect"]')).to_be_visible()
    expect(menu.locator('[data-act="tool:ellipse"]')).not_to_be_visible()
    assert results.evaluate("el => el.scrollHeight === el.clientHeight")
    search.fill("没有这种图形xyz")
    expect(buttons).to_have_count(0)
    expect(results.locator('h4[aria-current]')).to_have_count(0)
    expect(active).to_have_count(0)
    jump("函数曲线")
    expect(search).to_have_value("")
    search.fill("直角坐标系")
    expect(menu.locator('[data-act="tool:fnAxes"]')).to_be_visible()
    check_title(results, "函数曲线")
    search.fill("齿轮")
    check_title(results, "符号与图示")
    expect(menu.locator(".library-head b")).to_have_text("形状库")
    jump("最近")
    expect(search).to_have_value("")
    search.fill("圆角矩形")
    search.clear()
    expect(buttons).to_have_count(len(types))
    buttons.last.click()
    expect(menu).not_to_be_visible()
    page.keyboard.press("Escape")
    page.locator('nav [data-act="tool:shapes"]').click()
    search.fill("齿轮")
    page.keyboard.press("ArrowDown")
    expect(buttons.first).to_be_focused()
    page.keyboard.press("ArrowRight")
    expect(buttons.nth(1)).to_be_focused()
    page.keyboard.press("Enter")
    expect(menu).not_to_be_visible()
    page.keyboard.press("Escape")
    print(f"PASS {groups} categories, {len(types)} previews, scrolling and search")
    return types


def remember_position(page):
    page.set_default_timeout(6000)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    find, key = page.locator, page.keyboard.press
    open_board = find('#dock [data-act="more"]').tap
    open_editor = find('nav [data-act="tool:shapes"]').click
    rail, results = find(".shape-categories"), find(".shape-results")
    active = rail.locator('[aria-pressed="true"]')
    tiles = results.locator("h4", has_text="流程图").locator("+ .shapegrid button")

    def top_of_tile():
        return tiles.nth(6).bounding_box()["y"] - results.bounding_box()["y"]

    open_board()
    check_push(results, "矩形", "基本形状")
    results.evaluate("el => el.scrollTop += 10")
    key("Escape")
    open_board()
    check_title(results, "矩形", -10)
    find("#shapeSearch").fill("箭头")
    check_push(results, "线条与连接符", "箭头")
    results.evaluate("el => el.scrollTop = el.scrollHeight")
    check_title(results, "箭头")
    rail.get_by_text("流程图", exact=True).tap()
    # Reduced motion uses the button's own background immediately.
    expect(rail.locator(".shape-highlight")).to_have_count(0)
    results.evaluate("el => el.scrollTop += 100")
    check_title(results, "流程图")
    start = top_of_tile()
    # Even with no history, repeated taps on Recent must keep the return point.
    for _ in range(2):
        rail.get_by_text("最近", exact=True).tap()
        expect(results).to_have_js_property("scrollTop", 0)
    rail.get_by_text("流程图", exact=True).tap()
    assert abs(top_of_tile() - start) <= 1
    # Recent appears after the first placement, then grows to a second row.
    for i in range(7):
        # Tap the visible part directly. A locator tap auto-scrolls a clipped
        # tile into full view, changing the offset before the picker closes.
        box = tiles.nth(6 + i).bounding_box()
        page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.touchscreen.tap(160 + 60 * i, 180)
        open_board()
        expect(results.locator('[data-act^="recent:"]')).to_have_count(i + 1)
        check_title(results, "流程图")
        assert abs(top_of_tile() - start) <= 1
    print("PASS repeated insertion keeps the same row in place as Recent grows")

    before = results.evaluate("el => el.scrollTop")
    rail.get_by_text("最近", exact=True).tap()
    results.locator('[data-act^="recent:"]').nth(1).tap()
    page.touchscreen.tap(480, 260)
    open_board()
    check_title(results, "最近")
    rail.get_by_text("流程图", exact=True).tap()
    check_title(results, "流程图")
    expect(results).to_have_js_property("scrollTop", before)
    assert abs(top_of_tile() - start) <= 1
    print("PASS returning from Recent restores the same row after a recent shape is inserted")
    find("#shapeSearch").fill("圆角矩形")
    key("Escape")
    find('#dock [data-act="tool:shapes:curves"]').tap()
    check_title(results, "函数曲线")
    key("Escape")
    open_board()
    expect(find("#shapeSearch")).to_have_value("")
    expect(results).to_have_js_property("scrollTop", before)
    expect(active).to_have_text("流程图")
    key("Escape")
    key("F11")
    open_editor()
    expect(active).to_have_text("最近")
    rail.get_by_text("动作按钮", exact=True).click()
    editor_top = results.evaluate("el => el.scrollTop")
    find("#surface").click(position={"x": 600, "y": 260})
    open_editor()
    expect(results).to_have_js_property("scrollTop", editor_top)
    expect(active).to_have_text("动作按钮")
    page.reload()
    open_board()
    expect(active).to_have_text("流程图")
    expect(results).to_have_js_property("scrollTop", before)
    rail.get_by_text("最近", exact=True).tap()
    key("Escape")
    open_board()
    check_title(results, "最近")
    expect(results).to_have_js_property("scrollTop", 0)
    print("PASS independent layouts, temporary search, curve shortcut, reload and return to Recent")

    # Inspect an in-flight slide without relying on wall-clock timing.
    page.emulate_media(reduced_motion="no-preference")
    rail.evaluate("""pane => {
        const top = el => el.getBoundingClientRect().top
        const recent = pane.querySelector('.shape-recent button')
        const target = [...pane.querySelectorAll('button')].find(b => b.textContent === '流程图')
        const marker = () => pane.querySelector('.shape-highlight')
        target.click()
        const slide = marker().getAnimations()[0]
        slide.pause()
        slide.currentTime = slide.effect.getTiming().duration * 0.25
        const y = top(marker())
        if (!(top(recent) < y && y < top(target))) throw Error('Missing intermediate position')
        recent.click()
        if (Math.abs(top(marker()) - y) > 1) throw Error('Highlight jumped during reversal')
    }""")
    check_title(results, "最近")
    expect(rail.locator(".shape-highlight")).to_have_count(0)
    expect(results).to_have_js_property("scrollTop", 0)
    print("PASS sliding category highlight reverses smoothly across the pinned Recent row")


def exercise(page):
    page.set_default_timeout(15000)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    enter_editor(page)
    tabs = page.locator("#tabs button")
    expect(tabs).to_have_count(1)
    types = picker(page)

    # A finite page with one cell per default-size object keeps pixels
    # independent, so a blank shape cannot hide behind a different object.
    page.set_viewport_size({"width": 1440, "height": 900})
    new_finite_project(page)
    submit = page.locator("dialog .primary")
    columns = math.ceil(math.sqrt(1.5 * len(types)))
    rows = math.ceil(len(types) / columns)
    width, height = 256 * columns, 224 * rows
    for prop, value in (("w", width), ("h", height)):
        field = page.locator(f'#panel [data-prop="{prop}"]')
        field.fill(str(value))
        field.press("Enter")
    paper = page.locator("#paper").bounding_box()
    for i, kind in enumerate(types):
        # Use DOM activation for repeated menu picks to skip scrolling over
        # hundreds of buttons. Insert each object with a real pointer click.
        page.evaluate("""kind => {
            document.querySelector('nav [data-act="tool:shapes"]').click()
            document.querySelector('#shapeLibrary [data-act="tool:' + kind + '"]').click()
        }""", kind)
        x = paper["x"] + (i % columns + 0.5) * paper["width"] / columns
        y = paper["y"] + (i // columns + 0.5) * paper["height"] / rows
        if kind.startswith("fn"):
            # Plots default to a larger teaching size. Drag them into one cell.
            scale = paper["width"] / width
            page.mouse.move(x - 100 * scale, y - 80 * scale)
            page.mouse.down()
            page.mouse.move(x + 100 * scale, y + 80 * scale)
            page.mouse.up()
        else:
            page.mouse.click(x, y)

    def download(action):
        with page.expect_download() as event:
            action()
        return event.value.path().read_bytes()

    save = page.locator('header [data-act="save"]').click
    raw = download(save)
    doc = json.loads(raw)
    objects = doc["boards"][0]["objects"]
    circular = {'arcConnector': ('line', 0), 'arcArrow': ('arrow', 1), 'arcDoubleArrow': ('arrow', 2)}
    assert len(objects) == len(types)
    for kind, obj in zip(types, objects):
        if kind in circular:
            base, heads = circular[kind]
            assert obj['type'] == base and obj.get('heads', 0) == heads
            assert obj['trace']['kind'] == ('arcArrow' if heads else 'arc')
        else:
            assert obj['type'] == kind
    page.locator('footer [data-act="add"]').click()
    expect(tabs).to_have_count(2)
    page.locator("#file").set_input_files({
        "name": "形状库.qinghui", "mimeType": "application/octet-stream", "buffer": raw,
    })
    submit.click()
    expect(tabs).to_have_count(1)
    assert json.loads(download(save)) == doc

    page.locator('header [data-act="export"]').click()
    page.select_option("#scale", "0.5")
    page.check("#alpha")
    with Image.open(io.BytesIO(download(submit.click))) as png:
        assert png.size == (width // 2, height // 2)
        alpha = png.getchannel("A")
        assert alpha.getpixel((0, 0)) == 0
        for i, kind in enumerate(types):
            x, y = (i % columns) * 128, (i // columns) * 112
            assert alpha.crop((x, y, x + 128, y + 112)).getbbox(), f"Blank shape: {kind}"
    print(f"PASS {len(types)} shapes inserted, saved, reopened and rendered to PNG")


if __name__ == "__main__":
    with sync_playwright() as p, launch(p) as browser:
        page = browser.new_page(viewport={"width": 960, "height": 560})
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        exercise(page)
        page.close()
        page = browser.new_page(viewport={"width": 920, "height": 620}, has_touch=True,
                                reduced_motion="reduce")
        page.on("pageerror", lambda error: errors.append(error.stack))
        remember_position(page)
        assert not errors, errors
