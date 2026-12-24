"""Whiteboard page previews, camera framing and visible-only canvas lifetime."""
import base64
import io
import json
from pathlib import Path
from uuid import uuid4

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser import launch

INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"
URL = "https://qinghui.invalid/"
W, H = 1280, 800
BG = "#172435"
RED, GREEN, GOLD = "#e44751", "#40c694", "#ffcc37"


def project():
    def rect(x, y, w, h, fill, **extra):
        return dict(id=str(uuid4()), type="rect", x=x, y=y, w=w, h=h, angle=0, opacity=100,
                    fill=fill, stroke="none", sw=0, dash="solid", groups=[], **extra)

    boards = [dict(id=str(uuid4()), name=f"画布 {i + 1}", w=1600, h=1000, bg=BG, infinite=True,
                   zoom=0, ox=0, oy=0, objects=[]) for i in range(90)]
    # The marker covers the center 40% of each viewport. An extra shape at
    # the original center makes a fit-to-content or origin preview incorrect.
    for board, z, dx, dy, color in [(boards[0], 2, 6400, 3000, RED), (boards[1], .5, -4000, -2500, GREEN)]:
        cx, cy = board["w"] / 2 - dx / z, board["h"] / 2 - dy / z
        board.update(zoom=z, ox=dx, oy=dy, objects=[
            rect(cx - .2 * W / z, cy - .2 * H / z, .4 * W / z, .4 * H / z, color),
            rect(500, 300, 600, 400, GOLD),
        ])
    boards[2].update(infinite=False, w=800, h=1600, zoom=4, ox=1800, oy=-600, objects=[
        rect(0, 0, 800, 400, GREEN), rect(0, 1200, 800, 400, RED),
        rect(0, 0, 800, 1600, GOLD, hidden=True),
    ])
    image, asset = io.BytesIO(), str(uuid4())
    Image.new("RGB", (64, 40), GOLD).save(image, "PNG")
    # Even a visible row must skip images outside its own camera.
    boards[1]["objects"].append(dict(rect(14000, 400, 800, 500, "none"), type="image", src=asset))
    boards[-1]["objects"] = [dict(rect(400, 250, 800, 500, "none"), type="image", src=asset)]
    data = "data:image/png;base64," + base64.b64encode(image.getvalue()).decode()
    return dict(version=1, name="缩略图测试", active=boards[0]["id"], boards=boards,
                assets={asset: data}, snap=True, grid=False, boardDots=False, guides=True)


def exercise(page):
    page.set_default_timeout(6500)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type="text/html"))
    page.goto(URL)
    find, mouse = page.locator, page.mouse
    pages = find('#dock [data-act="pages"]')
    picker = find("#menu .wb-list")
    names = picker.locator(".wb-page-name")
    doc = project()
    expect(pages).to_be_visible()
    find("#file").set_input_files({"name": "预览.qinghui", "mimeType": "application/octet-stream",
                                   "buffer": json.dumps(doc).encode()})
    find("dialog .primary").click()
    expect(find("#doc")).to_have_text(doc["name"])
    # Instrument after import, since opening a file validates every raster.
    # Keep references to the real bitmaps to verify their backing stores close.
    page.evaluate("""() => {
        const load = window.fetch.bind(window), decode = window.createImageBitmap.bind(window)
        window.reads = 0
        window.bitmaps = []
        window.fetch = (src, ...args) => {
            if (typeof src === 'string' && src.startsWith('data:image/')) window.reads++
            return load(src, ...args)
        }
        window.createImageBitmap = async (...args) => {
            const bitmap = await decode(...args)
            window.bitmaps.push(bitmap)
            if (window.delayBitmap) await new Promise(resolve => window.resumeBitmap = resolve)
            return bitmap
        }
    }""")

    def visible_only():
        # Compare to actual clipped rows, including partially visible ones.
        page.wait_for_function("""list => {
            const {top, bottom} = list.getBoundingClientRect()
            return [...list.children].every(row => {
                const r = row.getBoundingClientRect()
                const visible = r.top < bottom && r.bottom > top
                const previews = row.querySelectorAll('.wb-page-name canvas.wb-thumbnail')
                return previews.length === Number(visible) &&
                    (!visible || (previews[0].width <= 168 && previews[0].height <= 96))
            })
        }""", arg=picker.element_handle())

    def pixels(index, samples, ratio=W / H):
        # Use positions within the fitted page, independent of DPR or the size
        # of the letterbox around a portrait sheet.
        page.wait_for_function("""([button, ratio, samples]) => {
            const c = button.querySelector('canvas.wb-thumbnail')
            if (!c?.width || !c.height) return false
            const w = Math.min(c.width, c.height * ratio), h = w / ratio
            return samples.every(([x,y,hex]) => {
                const [r,g,b,a] = c.getContext('2d').getImageData(
                    c.width/2 + (x-.5)*w, c.height/2 + (y-.5)*h, 1, 1).data
                return a === 255 && ((r << 16) | (g << 8) | b) === parseInt(hex.slice(1),16)
            })
        }""", arg=[names.nth(index).element_handle(), ratio, samples])

    pages.click()
    visible_only()
    assert names.first.evaluate("""button => {
        const preview = button.querySelector('canvas').getBoundingClientRect()
        const title = button.querySelector('span').getBoundingClientRect()
        return preview.width > 0 && preview.height > 0 && preview.right <= title.left
    }""")
    pixels(0, [(.5, .5, RED), (.85, .5, BG)])
    pixels(1, [(.5, .5, GREEN), (.5, .85, BG)])
    pixels(2, [(.5, .12, GREEN), (.5, .88, RED), (.5, .5, BG)], ratio=.5)
    print("PASS distinct active and inactive infinite views and entire fixed portrait sheet")

    def scroll(fraction):
        picker.evaluate("(el, f) => el.scrollTop = f * el.scrollHeight", fraction)
        visible_only()

    scroll(.45)
    pixels(44, [(.5, .5, BG)])
    assert page.evaluate("[reads, bitmaps.length]") == [0, 0]
    scroll(1)
    pixels(-1, [(.5, .5, GOLD)])
    assert page.evaluate("[reads, bitmaps.length, bitmaps[0].width]") == [1, 1, 0]
    scroll(0)
    pixels(0, [(.5, .5, RED)])
    print("PASS visible-only canvases, no off-camera image loads, temporary bitmap released")

    # Simulate a decode completing after its row has fallen out of view.
    page.evaluate("window.delayBitmap = true")
    scroll(1)
    page.wait_for_function("() => !!window.resumeBitmap")
    old_image = names.last.locator("canvas").element_handle()
    scroll(0)
    assert old_image.evaluate("c => !c.isConnected && !c.width && !c.height")
    page.evaluate("window.resumeBitmap()")
    page.wait_for_function("() => bitmaps.length === 2 && bitmaps[1].width === 0")
    pixels(0, [(.5, .5, RED)])
    print("PASS late bitmap completion after a scroll releases both bitmap and canvas")

    # Start on the preview itself and drag the inactive page over the next.
    src = names.nth(1).locator("canvas.wb-thumbnail").bounding_box()
    dest = names.nth(2).bounding_box()
    x = src["x"] + src["width"] / 2
    mouse.move(x, src["y"] + src["height"] / 2)
    mouse.down()
    mouse.move(x, dest["y"] + dest["height"] / 2, steps=8)
    mouse.up()
    expect(names.nth(2)).to_have_attribute("data-act", "tab:" + doc["boards"][1]["id"])
    visible_only()
    pixels(2, [(.5, .5, GREEN)])
    pixels(1, [(.5, .12, GREEN), (.5, .88, RED)], ratio=.5)
    print("PASS dragging by thumbnail keeps preview, name and board together")

    old_list = picker.element_handle()
    page.keyboard.press("Escape")
    expect(picker).to_have_count(0)
    assert old_list.evaluate("""list => [...list.querySelectorAll('canvas')].every(c => !c.width || !c.height)""")
    find('#dock [data-act="tool:hand"]').click()
    mouse.move(340, 200)
    mouse.down()
    mouse.move(740, 200, steps=8)
    mouse.up()
    pages.click()
    visible_only()
    pixels(0, [(.5, .5, BG), (.8125, .5, RED)])
    print("PASS closing releases old previews and reopening reflects the new pan")


if __name__ == "__main__":
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=2)
        errors = []
        page.on("pageerror", lambda err: errors.append(err.stack))
        exercise(page)
        assert not errors, errors
