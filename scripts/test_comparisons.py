"""Run with python3 scripts/test_comparisons.py (Playwright + Chromium)."""
import functools
import http.server
import json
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


class LiveGallery(unittest.TestCase):
    def setUp(self):
        handler = functools.partial(QuietServer, directory=str(build_catalog.ROOT))
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        pw = sync_playwright().start()
        self.addCleanup(pw.stop)
        chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
        browser = pw.chromium.launch(
            executable_path=str(chrome) if chrome.exists() and not os.getenv("PLAYWRIGHT_FORCE_BUNDLED") else None
        )
        self.addCleanup(browser.close)
        self.page = browser.new_page(viewport={"width": 1366, "height": 800}, reduced_motion="reduce")
        self.errors = []
        self.page.on("pageerror", lambda exc: self.errors.append(str(exc)))
        self.url = f"http://127.0.0.1:{server.server_port}/"

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def test_newest_release_and_refresh(self):
        page = self.page
        manifest = json.loads(build_catalog.MANIFEST_PATH.read_text())
        old, new = manifest["demos"][:2]
        old.update(title="Gallery fixture A", created_at="2025-02-01", published_at="2025-02-02")
        new.update(title="Gallery fixture B", created_at="2025-01-01", published_at="2025-03-01",
                   category=old["category"])
        requests = []

        def gallery(route):
            requests.append(route.request.url)
            if len(requests) == 2:
                route.fulfill(status=503)
                return
            demos = [old] if len(requests) == 1 else [old, new]
            route.fulfill(json={**manifest, "demos": demos, "comparisons": [],
                                "stats": {**manifest["stats"], "demo_count": len(demos)}})

        page.route("**/demos/manifest.json*", gallery)
        page.goto(self.url + "#catalog")
        expect(page.locator(".launch")).to_have_text(old["title"])
        expect(page.locator("#sort")).to_have_value("date")
        expect(page.locator("#filterToggle b")).to_be_hidden()
        page.click("#filterToggle")
        options = page.locator("#category option").count()
        page.select_option("#category", old["category"])
        page.fill("#searchInput", "fixture")
        page.click("#refreshGallery")
        expect(page.locator("#refreshStatus")).to_contain_text("Refresh failed")
        expect(page.locator(".launch")).to_have_text(old["title"])
        page.click("#refreshGallery")
        expect(page.locator(".launch")).to_have_text([new["title"], old["title"]])
        expect(page.locator("#searchInput")).to_have_value("fixture")
        expect(page.locator("#category")).to_have_value(old["category"])
        expect(page.locator("#category option")).to_have_count(options)
        self.assertIn("?refresh=", page.locator(".card img").first.get_attribute("data-src"))
        page.select_option("#sort", "curated")
        expect(page.locator("#filterToggle b")).to_have_text("2")
        page.click("#filters .reset")
        expect(page.locator("#sort")).to_have_value("date")
        expect(page.locator("#filterToggle b")).to_be_hidden()
        page.reload()
        expect(page.locator(".launch").first).to_have_text(new["title"])
        self.assertEqual(len(set(requests)), 4)
        self.assertTrue(all("?v=" in url for url in requests))

    def test_mobile_gallery(self):
        page = self.page
        page.set_viewport_size({"width": 360, "height": 800})
        page.goto(self.url)
        expect(page.locator(".card")).to_have_count(9)
        expect(page.locator(".buttons .btn-primary")).to_have_attribute("href", "#demo=pelagic")
        self.assertTrue(page.evaluate("document.body.scrollWidth <= innerWidth"))
        expect(page.locator(".card img[src]").first).to_be_visible()
        self.assertIsNone(page.locator(".card img").last.get_attribute("src"))
        manifest = json.loads(build_catalog.MANIFEST_PATH.read_text())
        links = []
        next_page = page.locator('#pages [aria-label="Next page"]')
        while True:
            batch = page.locator(".launch").evaluate_all("links => links.map(link => link.hash)")
            self.assertLessEqual(len(batch), 9)
            links.extend(batch)
            if not next_page.count() or next_page.is_disabled():
                break
            next_page.click()
        self.assertCountEqual(links, ["#demo=" + demo["slug"] for demo in manifest["demos"]])
        page.fill("#searchInput", "gemini pelagic")
        expect(page.locator(".launch")).to_have_attribute("href", "#demo=pelagic-gemini-helium")
        page.click("#viewTableBtn")
        page.click(".details")
        expect(page.locator("#drawerTitle")).to_have_text("Pelagic")
        page.click("#drawerClose")
        page.fill("#searchInput", "no-matches-for-this-query")
        expect(page.locator("#emptyState")).to_be_visible()
        page.click("#emptyState .reset")
        expect(page.locator(".card")).to_have_count(9)

    def test_star_invite_every_five_successful_copies(self):
        page = self.page
        page.set_viewport_size({"width": 360, "height": 800})
        page.add_init_script("""
            Object.defineProperty(navigator, "clipboard", {value: {
              async writeText(text) {
                if (window.denyCopy) throw new Error("Copy denied");
                window.copiedText = text;
              }
            }});
        """)
        page.goto(self.url + "#specs=pelagic")
        popup = page.locator("#starInvite")
        copy = page.locator("#copyPromptBtn")
        for _ in range(4):
            copy.click()
            expect(popup).to_be_hidden()
        page.evaluate("window.denyCopy = true")
        copy.click()
        expect(copy).to_have_text("Text selected")
        expect(popup).to_be_hidden()

        # Continue in a different prompt viewer after reloading the same tab.
        page.reload()
        page.goto(self.url + "#compare=reversible-machine-flash,reversible-machine-nano")
        page.click("#pairPrompt")
        page.click("#pairCopy")
        expect(popup).to_be_visible()
        self.assertEqual(page.evaluate("window.copiedText"), page.locator("#pairText").text_content())
        self.assertEqual(len(page.context.pages), 1)
        link = popup.locator("a")
        expect(link).to_have_attribute("href", "https://github.com/0xBakeer/llm-demos")
        expect(link).to_have_attribute("target", "_blank")
        popup.get_by_text("Maybe later").click()
        expect(page.locator("#sharedPrompt")).to_be_visible()
        for _ in range(4):
            page.click("#pairCopy")
            expect(popup).to_be_hidden()
        page.click("#pairCopy")
        expect(popup).to_be_visible()
        page.keyboard.press("Escape")
        expect(popup).to_be_hidden()
        expect(page.locator("#sharedPrompt")).to_be_visible()

    def test_star_link_stops_future_invitations(self):
        page = self.page
        repo = "https://github.com/0xBakeer/llm-demos"
        page.context.route(repo, lambda route: route.fulfill(status=200, body="Repository"))
        page.add_init_script("""
            Object.defineProperty(navigator, "clipboard", {value: {
              async writeText(text) { window.copiedText = text; }
            }});
        """)
        page.goto(self.url + "#specs=pelagic")
        page.evaluate("localStorage.setItem('llm-demos:prompt-copies', '4')")
        page.click("#copyPromptBtn")
        popup = page.locator("#starInvite")
        with page.expect_popup() as github:
            popup.locator("a").click()
        expect(github.value).to_have_url(repo)
        github.value.close()
        expect(popup).to_be_hidden()
        expect(page.locator("#specDrawer")).to_be_visible()
        page.reload()
        for _ in range(6):
            page.click("#copyPromptBtn")
            expect(popup).to_be_hidden()
        self.assertEqual(page.evaluate("window.copiedText"), page.locator("#drawerPromptBox").text_content())

    def test_two_independent_runs(self):
        page, url = self.page, self.url
        page.goto(url)
        group = page.locator('#compareList a[href*="reversible-machine"]')
        page.locator("#compareNav").click()
        expect(page.locator(".pair-link").first).to_be_visible()
        while group.count() == 0:
            next_page = page.locator('#comparePages [aria-label="Next page"]')
            expect(next_page).to_be_enabled()
            next_page.click()
        group.click()
        # New runs can change the default pair for a prompt.
        page.locator('[data-side="0"]').select_option("reversible-machine-nano")
        expect(page.locator('iframe[src*="reversible-machine-nano"]')).to_have_count(1)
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


if __name__ == "__main__":
    unittest.main()
