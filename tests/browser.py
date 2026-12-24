"""Run the bundled app in a fresh browser without using a personal profile."""
import json
import os
from pathlib import Path
import shutil
import sys

from playwright.sync_api import expect


def launch(playwright):
    executable = os.getenv("CHROMIUM") or shutil.which("chromium")
    if not executable and sys.platform == "win32":
        for folder in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"):
            if folder in os.environ:
                edge = Path(os.environ[folder]) / "Microsoft/Edge/Application/msedge.exe"
                if edge.is_file():
                    executable = str(edge)
                    break
    # None lets Playwright use its own downloaded Chromium.
    return playwright.chromium.launch(executable_path=executable)


def enter_editor(page):
    """Startup and draft recovery both land in the whiteboard."""
    expect(page.locator("body.whiteboard #dock")).to_be_visible()
    page.keyboard.press("F11")
    expect(page.locator("header")).to_be_visible()


def legacy_project(page):
    """Reopen the original two finite pages through the public file format."""
    enter_editor(page)
    tabs = page.locator("#tabs button")
    expect(tabs).to_have_count(1)
    page.locator('header [data-act="file"]').click()
    page.locator('#menu [data-act="sample"]').click()
    expect(tabs).to_have_count(2)
    with page.expect_download() as event:
        page.keyboard.press("Control+s")
    doc = json.loads(event.value.path().read_bytes())
    blank, sample = doc["boards"]
    assert blank["infinite"] and not blank["objects"]
    del blank["infinite"]
    doc.pop("boardDots", None)
    blank.update(name="画布 2", w=1600, h=1000, bg="#ffffff", zoom=0, ox=0, oy=0)
    doc.update(name=sample["name"], active=sample["id"], boards=[sample, blank], grid=False)
    page.locator("#file").set_input_files({
        "name": "示例.qinghui", "mimeType": "application/octet-stream", "buffer": json.dumps(doc).encode(),
    })
    page.locator("dialog .primary").click()
    expect(tabs.first).to_have_text(sample["name"])
    expect(page.locator("#tabs .active")).to_have_text(sample["name"])


def new_finite_project(page):
    """File → New now creates an infinite page. Add a finite one in the editor."""
    page.locator('header [data-act="file"]').click()
    page.locator('#menu [data-act="new"]').click()
    page.locator("dialog .primary").click()
    tabs = page.locator("#tabs button")
    expect(tabs).to_have_count(1)
    page.locator('footer [data-act="add"]').click()
    expect(tabs).to_have_count(2)
    tabs.first.click(button="right")
    page.locator('#menu [data-act="removeTab"]').click()
    expect(tabs).to_have_count(1)
    expect(page.locator('#panel [data-prop="w"]')).to_be_visible()
