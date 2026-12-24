# The Illuminated Christmas Tree

A single-file zero-dependency WebGL2 winter night centerpiece with a baked 3D RGBA16F irradiance light field, 29 tiers of drooping needle boughs, ~1,300 twinkling fairy lights, blown-glass baubles, ribbon swags, wrapped gifts, falling snow, HDR bloom, and a continuous 58-second 360° camera orbit with zero UI.

![The Illuminated Christmas Tree preview](preview.webp)

## Features

- Baked 30x34x30 RGBA16F 3D irradiance light field splatted from ~1,300 fairy lights, the golden star topper, and ground spill emitters at startup so foliage, snow drifts, gifts, and ornaments receive warm multi-source illumination.
- 29 staggered tiers of drooping evergreen branch tubes populated with ~8,500 instanced 3D needle sprays, dark trunk bark glimpses, and frost on upward outer tips.
- Swooping copper-wire fairy-light garlands (warm gold, white, ruby, sapphire, amber, emerald) with twinkling halos, golden beaded strands, satin ribbon swags, blown-glass baubles, frosted pinecones, golden bells, striped candy canes, glass icicles, and a faceted golden star topper.
- Undulating snow clearing with warm spilled light pools and diamond sparkles, 28 wrapped gifts with satin ribbons and bows, starry indigo sky, distant pine silhouettes, far-off village lights, fine warm-tinted falling snow, and HDR bloom with ACES tone mapping.
- Pure edge-to-edge canvas with zero UI, controls, or loading curtain — opens directly into a continuous 58-second 360-degree exterior orbit with aspect-adaptive framing for widescreen and portrait.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Updated HY4 Flash (Preview)` |
| Deployment | `cloud` |
| Provider | Tencent Hunyuan |
| Checkpoint | `hy4-flash-dev-1215` |
| Quantization | `Cloud API` |
| Context window | 983,040 tokens |
| Hardware | Cloud API |
| Agent harness | omp CLI |
| Reasoning effort | `high` |
| Finished | `2026-12-24T16:02:46Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 93 |
| Tool calls | 92 |
| Total wall time | 1h 53m (6802.2 s) |
| Output tokens | 93,193 |
| Prompt tokens | 8,645,792 (93.9% prefix cache hit) |
| Peak context | 133,114 tokens |
| Output code | 1 files, 1,772 lines, 70.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/illuminated-christmas-tree/app/index.html
```
