# Contributing a demo

Pull requests adding new interactive HTML demos from local or cloud language models are welcome. Every accepted demo runs directly on `demos.0xbakeer.com`, so submissions pass automated static, privacy, and browser checks before merge.

If you use a coding agent to prepare your PR, point it to [AGENTS.md](AGENTS.md).

## Acceptance rules

1. Zero external dependencies. Everything inside `demos/<slug>/app/` must run offline on a static HTTP server with no remote scripts or CDN assets.
2. Readable source. Keep HTML, CSS, and JS files unminified, with no bundled blobs or `node_modules`.
3. Honest prompt and metrics. Include the exact prompt in `prompt.txt` and report the real `passes_count` in `meta.json` (including fix passes). Omit any unmeasured cloud metric instead of guessing.
4. Size limits. Keep `preview.webp` under 350 KB (`1280×720` recommended) and the whole `demos/<slug>/` directory under 5 MB and 60 files.
5. Clean browser run. The demo must render a non-blank scene in headless Chromium with zero console errors, zero page errors, and zero external requests.
6. No secrets or private paths. Remove local home paths (`/Users/...`, `/home/...`), private LAN addresses, and API keys from every submitted file.
7. Narrow PR scope. Demo PRs should only add `demos/<slug>/` plus the regenerated updates in `demos/manifest.json` and `README.md`.

## Submitting a demo

1. Fork this repository and create a branch matching your demo slug (lowercase alphanumeric and hyphens, such as `fluid-caustics`).
2. Create `demos/<slug>/` containing:
   - `app/index.html` plus local JS/CSS assets
   - `prompt.txt` with the verbatim prompt
   - `preview.webp` (`1280×720` WebP thumbnail)
   - `meta.json` matching [schema/demo-meta.schema.json](schema/demo-meta.schema.json)
3. Add `"author": { "github": "your-handle" }` in `meta.json` if you want attribution shown on the card.
4. Sync code metrics and rebuild the catalog files:

```bash
python3 scripts/build_catalog.py --sync-code
```

5. Run the validation script (pass `--browser` when you have Playwright and Chromium locally):

```bash
python3 scripts/validate_submission.py demos/<slug> --check-catalog --browser
```

6. Open a pull request. GitHub Actions runs the same static, catalog-sync, and headless Chromium checks automatically.

For a demo released after its generation date, include the UTC release timestamp in `published_at` for newest-first sorting. Keep `created_at` as the actual generation finish time.

## Minimal cloud model meta.json example

Omit any field your cloud provider does not expose instead of inventing a value:

```json
{
  "slug": "example-fluid-lab",
  "title": "Example Fluid Lab",
  "subtitle": "Interactive 2D Navier-Stokes smoke canvas",
  "summary": "Real-time WebGL2 Eulerian fluid simulation with interactive dye injection and vorticity sliders.",
  "featured": false,
  "created_at": "2026-12-09",
  "category": "Fluid Simulation",
  "tags": ["WebGL2", "Zero Dependencies"],
  "entry": "app/index.html",
  "preview": "preview.webp",
  "prompt_file": "prompt.txt",
  "author": {
    "github": "your-github-handle"
  },
  "model": {
    "name": "Example-Model",
    "deployment": "cloud",
    "provider": "Example Provider",
    "quantization": "Cloud API"
  },
  "hardware": {
    "name": "Cloud API"
  },
  "generation": {
    "passes_count": 1,
    "wall_time_s": 95.0,
    "tokens_output": 14200
  },
  "code": {
    "files_count": 0,
    "total_lines": 0,
    "total_bytes": 0,
    "external_dependencies": 0,
    "files": []
  }
}
```

Running `python3 scripts/build_catalog.py --sync-code` fills in `code` from `app/` and regenerates `demos/manifest.json`, `demos/<slug>/README.md`, and the catalog table in `README.md`.

## License

By opening a pull request, you license your contributed files under the repository's [MIT License](LICENSE).
