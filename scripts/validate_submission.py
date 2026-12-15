#!/usr/bin/env python3
"""Validate demo submissions for structure, security, size, catalog sync, and runtime health."""
from __future__ import annotations

import argparse
import http.server
import json
import os
import re
import socketserver
import sys
import threading
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DEMOS_DIR = ROOT / "demos"

sys.path.insert(0, str(ROOT / "scripts"))
import build_catalog  # noqa: E402

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,62}$")
GH_HANDLE_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$")
X_HANDLE_RE = re.compile(r"^[A-Za-z0-9_]{1,15}$")

MAX_PREVIEW_BYTES = 350 * 1024
MAX_DEMO_BYTES = 5 * 1024 * 1024
MAX_APP_FILES = 60
MAX_LINE_LENGTH = 10_000

ALLOWED_APP_EXTS = {
    ".html",
    ".css",
    ".js",
    ".mjs",
    ".glsl",
    ".vert",
    ".frag",
    ".svg",
    ".json",
    ".txt",
    ".md",
    ".webp",
    ".png",
    ".jpg",
    ".jpeg",
    ".mp3",
    ".m4a",
    ".ogg",
    ".wav",
}
TEXT_EXTS = {".html", ".css", ".js", ".mjs", ".glsl", ".vert", ".frag", ".svg", ".json", ".txt", ".md"}

ALLOWED_XML_NS = (
    "http://www.w3.org/2000/svg",
    "http://www.w3.org/1999/xlink",
    "http://www.w3.org/1999/xhtml",
    "http://www.w3.org/2000/xmlns/",
)

URL_RE = re.compile(r"(?:https?|wss?)://[^\s'\"`<>)]+", re.IGNORECASE)
PROTO_REL_CDN_RE = re.compile(r"""['"`]//(?:cdn\.|fonts\.|unpkg\.|cdnjs\.|cdn\.jsdelivr\.)""", re.IGNORECASE)

DANGEROUS_APP_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("document.cookie access", re.compile(r"\bdocument\.cookie\b")),
    ("navigator.sendBeacon", re.compile(r"\bsendBeacon\s*\(")),
    ("WebSocket usage", re.compile(r"\bnew\s+WebSocket\s*\(")),
    ("EventSource usage", re.compile(r"\bnew\s+EventSource\s*\(")),
    ("parent/top DOM access", re.compile(r"\b(?:window\.)?(?:parent|top)\.document\b")),
    ("direct eval()", re.compile(r"(?<![.\w$])eval\s*\((?![^)\n]*\)\s*\{)|\b(?:window|globalThis|self)\.eval\s*\(")),
    ("new Function()", re.compile(r"\bnew\s+Function\s*\(")),
]

PRIVACY_AND_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("local macOS/Linux home path", re.compile(r"(?:/Users/|/home/)[A-Za-z0-9._-]+")),
    ("local Windows user path", re.compile(r"[A-Za-z]:\\Users\\[A-Za-z0-9._-]+")),
    ("private LAN IPv4 (192.168.x.x)", re.compile(r"\b192\.168\.\d{1,3}\.\d{1,3}\b")),
    ("API key / token pattern", re.compile(r"\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35})\b")),
]


def check_webp_header(path: Path) -> bool:
    data = path.read_bytes()
    return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def validate_demo_static(demo_dir: Path) -> list[str]:
    errors: list[str] = []
    slug = demo_dir.name

    def fail(msg: str) -> None:
        errors.append(f"[{slug}] {msg}")

    if not SLUG_RE.match(slug):
        fail(f"invalid directory slug '{slug}' (use lowercase letters, digits, hyphens)")

    # Forbidden hidden/junk files
    for p in demo_dir.rglob("*"):
        parts = p.relative_to(demo_dir).parts
        if any(part in (".git", "node_modules", "__pycache__", ".DS_Store") for part in parts):
            fail(f"forbidden file or directory: {p.relative_to(demo_dir).as_posix()}")
        elif any(part.startswith(".") for part in parts):
            fail(f"hidden file not allowed inside demo folder: {p.relative_to(demo_dir).as_posix()}")

    # Folder size budget
    all_files = [p for p in demo_dir.rglob("*") if p.is_file()]
    total_dir_bytes = sum(p.stat().st_size for p in all_files)
    if total_dir_bytes > MAX_DEMO_BYTES:
        fail(f"demo folder exceeds {MAX_DEMO_BYTES // (1024 * 1024)} MB limit ({total_dir_bytes / (1024 * 1024):.2f} MB)")

    # Required files
    meta_path = demo_dir / "meta.json"
    prompt_path = demo_dir / "prompt.txt"
    preview_path = demo_dir / "preview.webp"
    app_dir = demo_dir / "app"

    if not meta_path.is_file():
        fail("missing meta.json")
        return errors
    if not prompt_path.is_file():
        fail("missing prompt.txt")
    elif len(prompt_path.read_text(encoding="utf-8", errors="replace").strip()) < 20:
        fail("prompt.txt is too short; include the verbatim prompt")
    if not preview_path.is_file():
        fail("missing preview.webp")
    else:
        if not check_webp_header(preview_path):
            fail("preview.webp is not a valid WebP image")
        if preview_path.stat().st_size > MAX_PREVIEW_BYTES:
            fail(f"preview.webp exceeds {MAX_PREVIEW_BYTES // 1024} KB ({preview_path.stat().st_size // 1024} KB)")
    if not app_dir.is_dir():
        fail("missing app/ directory")
        return errors

    # Parse and validate meta.json
    try:
        meta: dict[str, Any] = json.loads(meta_path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(f"invalid meta.json: {exc}")
        return errors

    for key in ("slug", "title", "summary", "created_at", "entry", "preview", "model", "hardware", "generation", "code"):
        if key not in meta:
            fail(f"meta.json missing required field '{key}'")

    if meta.get("slug") != slug:
        fail(f"meta.json slug '{meta.get('slug')}' does not match directory '{slug}'")

    entry_rel = str(meta.get("entry", ""))
    if not entry_rel.startswith("app/") or ".." in Path(entry_rel).parts:
        fail(f"meta.json entry must stay inside app/ (got '{entry_rel}')")
    elif not (demo_dir / entry_rel).is_file():
        fail(f"meta.json entry not found: {entry_rel}")

    if meta.get("preview") != "preview.webp":
        fail(f"meta.json preview must be 'preview.webp' (got '{meta.get('preview')}')")

    if meta.get("prompt_file") and meta.get("prompt_file") != "prompt.txt":
        fail(f"meta.json prompt_file must be 'prompt.txt' (got '{meta.get('prompt_file')}')")

    model = meta.get("model", {})
    if not isinstance(model, dict) or not model.get("name"):
        fail("meta.json model.name is required")
    if model.get("deployment") not in (None, "local", "cloud"):
        fail("meta.json model.deployment must be 'local' or 'cloud'")

    hw = meta.get("hardware", {})
    if not isinstance(hw, dict) or not hw.get("name"):
        fail("meta.json hardware.name is required")

    gen = meta.get("generation", {})
    if not isinstance(gen, dict) or not isinstance(gen.get("passes_count"), int) or gen["passes_count"] < 1:
        fail("meta.json generation.passes_count must be an integer >= 1")

    author = meta.get("author")
    if author is not None:
        if not isinstance(author, dict):
            fail("meta.json author must be an object")
        else:
            gh = author.get("github")
            if gh is not None and not GH_HANDLE_RE.match(str(gh)):
                fail(f"invalid author.github handle '{gh}'")
            xh = author.get("x")
            if xh is not None and not X_HANDLE_RE.match(str(xh)):
                fail(f"invalid author.x handle '{xh}'")

    # Check app/ files
    app_files = sorted(p for p in app_dir.rglob("*") if p.is_file())
    if len(app_files) > MAX_APP_FILES:
        fail(f"app/ has {len(app_files)} files (limit {MAX_APP_FILES})")

    for af in app_files:
        rel = af.relative_to(app_dir).as_posix()
        ext = af.suffix.lower()
        if ext not in ALLOWED_APP_EXTS:
            fail(f"disallowed file type in app/: {rel}")
            continue
        if ext in TEXT_EXTS:
            txt = af.read_text(encoding="utf-8", errors="replace")
            for idx, line in enumerate(txt.splitlines(), 1):
                if len(line) > MAX_LINE_LENGTH:
                    fail(f"app/{rel}:{idx} exceeds {MAX_LINE_LENGTH} chars (no minified or obfuscated blobs)")
                    break
            for m in URL_RE.finditer(txt):
                url = m.group(0)
                if any(url.startswith(ns) for ns in ALLOWED_XML_NS):
                    continue
                ln = txt[: m.start()].count("\n") + 1
                fail(f"external URL disallowed in app/{rel}:{ln}: {url[:80]}")
            if PROTO_REL_CDN_RE.search(txt):
                fail(f"protocol-relative CDN URL disallowed in app/{rel}")
            for label, rx in DANGEROUS_APP_PATTERNS:
                m = rx.search(txt)
                if m:
                    ln = txt[: m.start()].count("\n") + 1
                    fail(f"{label} disallowed in app/{rel}:{ln}")

    # Privacy & secret scan across app/, meta.json, prompt.txt
    scan_targets = [meta_path]
    if prompt_path.is_file():
        scan_targets.append(prompt_path)
    scan_targets.extend(af for af in app_files if af.suffix.lower() in TEXT_EXTS)

    for tf in scan_targets:
        txt = tf.read_text(encoding="utf-8", errors="replace")
        rel = tf.relative_to(demo_dir).as_posix()
        for label, rx in PRIVACY_AND_SECRET_PATTERNS:
            m = rx.search(txt)
            if m:
                ln = txt[: m.start()].count("\n") + 1
                fail(f"{label} found in {rel}:{ln}")

    # Verify code metrics match disk
    scanned = build_catalog.scan_app_code(app_dir)
    code_meta = meta.get("code", {})
    if (
        code_meta.get("files_count") != scanned["files_count"]
        or code_meta.get("total_lines") != scanned["total_lines"]
        or code_meta.get("total_bytes") != scanned["total_bytes"]
        or code_meta.get("files") != scanned["files"]
    ):
        fail("meta.json code metrics do not match app/ on disk (run `python3 scripts/build_catalog.py --sync-code`)")

    return errors


def validate_demos_browser(slugs: list[str]) -> list[str]:
    from playwright.sync_api import sync_playwright

    errors: list[str] = []

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(ROOT), **kwargs)

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    launch_kwargs: dict[str, Any] = {
        "headless": True,
        "args": [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--disable-dev-shm-usage",
            "--no-sandbox",
        ],
    }
    mac_chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    if sys.platform == "darwin" and mac_chrome.is_file() and not os.environ.get("PLAYWRIGHT_FORCE_BUNDLED"):
        launch_kwargs["executable_path"] = str(mac_chrome)

    init_script = """
    (() => {
      window.__smoke = { frames: 0, glContexts: [], maxFrames: 3 };
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, attrs) {
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
          attrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
        }
        const ctx = origGetContext.call(this, type, attrs);
        if (ctx && (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl')) {
          window.__smoke.glContexts.push({ canvas: this, gl: ctx });
        }
        return ctx;
      };
      const origRAF = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = function(cb) {
        if (window.__smoke.frames >= window.__smoke.maxFrames) {
          return 0;
        }
        return origRAF((ts) => {
          window.__smoke.frames += 1;
          cb(ts);
        });
      };
    })();
    """

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(**launch_kwargs)
            for slug in slugs:
                meta = json.loads((DEMOS_DIR / slug / "meta.json").read_text(encoding="utf-8"))
                entry = meta["entry"]
                url = f"http://127.0.0.1:{port}/demos/{slug}/{entry}"
                # Use 640x360 (16:9) so heavy raymarched WebGL2 shaders render fast on CPU-only CI runners.
                ctx = browser.new_context(viewport={"width": 640, "height": 360}, device_scale_factor=1)
                ctx.add_init_script(init_script)
                page = ctx.new_page()

                demo_errs: list[str] = []
                ext_reqs: list[str] = []

                def handle_route(route: Any) -> None:
                    req_url = route.request.url
                    parsed = urlparse(req_url)
                    if parsed.scheme in ("data", "blob", "about"):
                        route.continue_()
                        return
                    if parsed.hostname in ("127.0.0.1", "localhost"):
                        route.continue_()
                        return
                    ext_reqs.append(req_url)
                    route.abort("blockedbyclient")

                page.route("**/*", handle_route)
                page.on("console", lambda m: demo_errs.append(f"console.error: {m.text}") if m.type == "error" else None)
                page.on("pageerror", lambda e: demo_errs.append(f"pageerror: {e}"))
                page.on("response", lambda r: demo_errs.append(f"HTTP {r.status}: {r.url}") if r.status >= 400 else None)

                page.goto(url, wait_until="networkidle", timeout=45000)
                try:
                    page.wait_for_function("() => window.__smoke.frames >= 2", timeout=45000)
                except Exception:
                    page.wait_for_timeout(800)

                render_check = page.evaluate(
                    """() => {
                        const res = { kind: 'none', maxStd: 0, nonZeroAlpha: 0, width: 0, height: 0, frames: window.__smoke.frames };
                        const calcStd = (pixels) => {
                            let n = 0;
                            let sr = 0, sg = 0, sb = 0;
                            let sr2 = 0, sg2 = 0, sb2 = 0;
                            let nz = 0;
                            const step = Math.max(1, Math.floor((pixels.length / 4) / 4096));
                            for (let i = 0; i < pixels.length; i += 4 * step) {
                                const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], a = pixels[i + 3];
                                sr += r; sg += g; sb += b;
                                sr2 += r * r; sg2 += g * g; sb2 += b * b;
                                if (a > 0) nz += 1;
                                n += 1;
                            }
                            if (!n) return { maxStd: 0, nz: 0 };
                            const vr = Math.max(0, sr2 / n - (sr / n) ** 2);
                            const vg = Math.max(0, sg2 / n - (sg / n) ** 2);
                            const vb = Math.max(0, sb2 / n - (sb / n) ** 2);
                            return { maxStd: Math.max(Math.sqrt(vr), Math.sqrt(vg), Math.sqrt(vb)), nz };
                        };

                        for (const item of window.__smoke.glContexts) {
                            const gl = item.gl;
                            const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
                            if (w > 0 && h > 0) {
                                const buf = new Uint8Array(w * h * 4);
                                gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
                                const st = calcStd(buf);
                                if (st.maxStd >= res.maxStd) {
                                    res.kind = 'webgl';
                                    res.maxStd = st.maxStd;
                                    res.nonZeroAlpha = st.nz;
                                    res.width = w;
                                    res.height = h;
                                }
                            }
                        }
                        if (res.kind !== 'none') return res;

                        const canvases = Array.from(document.querySelectorAll('canvas'));
                        for (const c of canvases) {
                            if (c.width > 0 && c.height > 0) {
                                const c2d = c.getContext('2d');
                                if (c2d) {
                                    const img = c2d.getImageData(0, 0, c.width, c.height);
                                    const st = calcStd(img.data);
                                    if (st.maxStd >= res.maxStd) {
                                        res.kind = 'canvas2d';
                                        res.maxStd = st.maxStd;
                                        res.nonZeroAlpha = st.nz;
                                        res.width = c.width;
                                        res.height = c.height;
                                    }
                                }
                            }
                        }
                        if (res.kind !== 'none') return res;

                        const textLen = (document.body?.innerText || '').trim().length;
                        const svgCount = document.querySelectorAll('svg').length;
                        if (textLen > 0 || svgCount > 0) {
                            res.kind = 'dom';
                            res.maxStd = 10;
                            res.nonZeroAlpha = textLen + svgCount;
                        }
                        return res;
                    }"""
                )

                blank_msg = None
                if render_check["kind"] == "none":
                    blank_msg = "page rendered no visible canvas, SVG, or DOM content"
                elif render_check["kind"] in ("webgl", "canvas2d") and render_check["maxStd"] < 1.5:
                    blank_msg = f"rendered {render_check['kind']} frame appears blank/uniform (rgb max_stddev={render_check['maxStd']:.2f})"

                if ext_reqs:
                    errors.append(f"[{slug}] blocked external network request(s): {', '.join(ext_reqs[:5])}")
                for de in demo_errs:
                    errors.append(f"[{slug}] {de}")
                if blank_msg:
                    errors.append(f"[{slug}] {blank_msg}")

                status = "PASS" if not (ext_reqs or demo_errs or blank_msg) else "FAIL"
                print(
                    f"Browser smoke [{slug}]: {status} "
                    f"({render_check['kind']} {render_check['width']}x{render_check['height']}, "
                    f"frames={render_check['frames']}, stddev={render_check['maxStd']:.1f})",
                    flush=True,
                )
                ctx.close()
            browser.close()
    finally:
        httpd.shutdown()

    return errors


def main() -> None:
    ap = argparse.ArgumentParser(description="Validate demo submissions in demos/<slug>/.")
    ap.add_argument("demos", nargs="*", help="Demo slugs or paths (e.g. event-horizon-sandbox or demos/event-horizon-sandbox).")
    ap.add_argument("--all", action="store_true", help="Validate every demo under demos/.")
    ap.add_argument("--check-catalog", action="store_true", help="Verify manifest.json and README files match meta.json.")
    ap.add_argument("--browser", action="store_true", help="Run headless Chromium smoke test with external network blocked.")
    args = ap.parse_args()

    if args.all or not args.demos:
        demo_dirs = sorted(p for p in DEMOS_DIR.iterdir() if p.is_dir() and not p.name.startswith("."))
    else:
        demo_dirs = []
        for raw in args.demos:
            p = Path(raw)
            if p.is_dir():
                demo_dirs.append(p.resolve())
            elif (DEMOS_DIR / raw).is_dir():
                demo_dirs.append(DEMOS_DIR / raw)
            else:
                print(f"ERROR: demo directory not found: {raw}", file=sys.stderr)
                raise SystemExit(1)

    all_errors: list[str] = []
    for ddir in demo_dirs:
        errs = validate_demo_static(ddir)
        if errs:
            all_errors.extend(errs)
        else:
            print(f"Static check [{ddir.name}]: PASS")

    if args.check_catalog:
        if not build_catalog.build(sync_code=False, check_only=True):
            all_errors.append("[catalog] generated manifest.json or README files are out of sync")

    if args.browser and not all_errors:
        all_errors.extend(validate_demos_browser([d.name for d in demo_dirs]))

    if all_errors:
        print("\nValidation FAILED:", file=sys.stderr)
        for e in all_errors:
            print(f"  - {e}", file=sys.stderr)
        raise SystemExit(1)

    print(f"\nValidation PASSED ({len(demo_dirs)} demos checked).")


if __name__ == "__main__":
    main()
