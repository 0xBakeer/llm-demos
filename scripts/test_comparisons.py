"""Run with python3 scripts/test_comparisons.py (Playwright + Chromium)."""
import functools
import http.server
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

import build_catalog


class PromptMatching(unittest.TestCase):
    def test_exact_prompt_groups(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(build_catalog, "DEMOS_DIR", Path(tmp)):
            demos = []
            for slug, text in zip("abcdefg", ["A\nB", "A\r\nB\r\n", "A B", "", "  ", "A\nB", None]):
                demo = {"slug": slug, "title": "Identical title"}
                if text is not None:
                    demo["prompt_file"] = "prompt.txt"
                    (Path(tmp) / slug).mkdir()
                    (Path(tmp) / slug / "prompt.txt").write_text(text, encoding="utf-8")
                demos.append(demo)
            self.assertEqual(build_catalog.comparison_groups(demos), [["a", "b", "f"]])


class QuietServer(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class LiveComparison(unittest.TestCase):
    def test_two_independent_runs(self):
        handler = functools.partial(QuietServer, directory=str(build_catalog.ROOT))
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            self.addCleanup(server.shutdown)
            chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
            browser = pw.chromium.launch(
                executable_path=str(chrome) if chrome.exists() and not os.getenv("PLAYWRIGHT_FORCE_BUNDLED") else None
            )
            page = browser.new_page(viewport={"width": 1366, "height": 800})
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.route("https://api.github.com/**", lambda route: route.abort())
            url = f"http://127.0.0.1:{server.server_port}/"
            page.goto(url)
            group = page.locator('#compareList a[href*="reversible-machine"]')
            group.click()
            shared_url = page.url
            flash = page.frame_locator('iframe[src*="reversible-machine-flash"]')
            nano = page.frame_locator('iframe[src*="reversible-machine-nano"]')
            flash.locator("#stepFwd").click()
            expect(flash.locator("#tickValue")).to_have_text("000001")
            expect(nano.locator("#tick-value")).to_have_text("000000")
            nano.locator("#btn-step-fwd").click()
            expect(nano.locator("#tick-value")).to_have_text("+000001")
            page.locator("#pairRestart").click()
            expect(flash.locator("#tickValue")).to_have_text("000000")
            expect(nano.locator("#tick-value")).to_have_text("000000")
            page.locator("#pairPrompt").click()
            prompt = (build_catalog.DEMOS_DIR / "reversible-machine-nano/prompt.txt").read_text()
            expect(page.locator("#pairText")).to_have_text(prompt)
            page.keyboard.press("Escape")
            expect(page.locator("#sharedPrompt")).not_to_be_visible()
            page.locator("#pairClose").click()
            expect(page.locator("#pairPanes iframe")).to_have_count(0)
            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(shared_url)
            page.reload()
            frames = page.locator("#pairPanes iframe")
            expect(frames).to_have_count(2)
            top, bottom = (frames.nth(n).bounding_box() for n in range(2))
            self.assertLessEqual(top["y"] + top["height"], bottom["y"])
            self.assertLessEqual(bottom["y"] + bottom["height"], 845)
            page.goto(url + "#compare=reversible-machine-flash,event-horizon-sandbox")
            expect(frames).to_have_count(0)
            page.goto(url + "#compare=reversible-machine-flash,reversible-machine-flash")
            expect(frames).to_have_count(0)
            self.assertEqual(errors, [])
            browser.close()


if __name__ == "__main__":
    unittest.main()
