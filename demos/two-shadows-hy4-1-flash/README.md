# Two Shadows

Second build from the same verbatim prompt as two-shadows-astra (Astra 6.3): one dark metal voxel sculpture casts CODE on the left wall and ART on the right, with live word inputs, rotation, light switches, layer inspection, OBJ export, and a ray-cast proof.

![Two Shadows preview](preview.webp)

## Features

- Second example for the exact same prompt as two-shadows-astra (built earlier by Astra 6.3); built independently by HY4.1 Flash.
- Two fixed directional shadow maps project the real rotating voxel mesh onto adjacent plaster walls; no text is painted on the walls.
- Verify panel ray-casts every shadow cell centre through the parsed OBJ mesh, reporting missing and extra counts for CODE/ART, LIGHT/DARK and I/W at 0 degrees, 37 degrees, and after reset.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `HY4.1 Flash` |
| Deployment | `cloud` |
| Provider | Tencent Hunyuan |
| Checkpoint | `hy4-flash-dev-1215` |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | omp CLI |
| Reasoning effort | `high` |
| Finished | `2026-12-30T19:13:02Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Output code | 7 files, 1,904 lines, 59.7 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720, 640x360, 390x844) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/alphabet.js`, `app/js/app.js`, `app/js/geometry.js`, `app/js/proof.js`, `app/js/renderer.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/two-shadows-hy4-1-flash/app/index.html
```
