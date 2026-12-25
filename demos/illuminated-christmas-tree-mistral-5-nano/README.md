# The Illuminated Christmas Tree

Zero-dependency WebGL2 winter night centerpiece built from scratch with 240 drooping spruce boughs (~110k individual 3D needle triangles), ~860 twinkling fairy lights baked into a spatial irradiance grid plus 8 dynamic specular lights, blown-glass baubles, ribbon swags, pinecones, bells, candy canes, icicles, 13 wrapped gifts, drifting warm-tinted snow, HDR 4x MSAA bloom with ACES tonemapping, and a continuous 360° orbit with zero UI.

![The Illuminated Christmas Tree preview](preview.webp)

## Features

- 240 drooping spruce boughs populated with ~110k individual 3D needle triangles with frost tips, procedural furrowed trunk bark, golden star topper, baubles, bead garlands, ribbon swags, pinecones, bells, candy canes, and glass icicles.
- ~860 twinkling fairy lights draped along swooping garlands with a startup spatial-grid per-vertex light bake plus 8 dynamic lights, HDR 4x MSAA rendering, additive glow halos, bloom, and ACES tonemapping.
- Snow-drifted winter clearing with 13 procedurally textured wrapped gifts and bows, starry midnight-indigo sky, distant pines, far-off village lights, 1,200 warm-tinted falling snowflakes, and a pure zero-UI continuous 360° orbit.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Nano (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-nano` |
| Quantization | `Cloud API` |
| Context window | 1,048,576 tokens |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe CLI |
| Reasoning effort | `max` |
| Finished | `2026-12-25T02:17:35Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 87 |
| Total wall time | 37m 50s (2270.1 s) |
| Output tokens | 234,033 |
| Prompt tokens | 18,542,482 (88.9% prefix cache hit) |
| Output code | 4 files, 1,704 lines, 68.9 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/render.js`, `app/js/scene.js`, `app/js/util.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/illuminated-christmas-tree-mistral-5-nano/app/index.html
```
