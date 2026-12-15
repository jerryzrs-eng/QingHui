"""Launch a fresh headless browser without using a personal profile."""
import os
from pathlib import Path
import shutil
import sys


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
