# The Lantern Tide

Blue-hour flooded canal WebGL2 scene built from scratch with ~9,000 instanced glowing paper-lantern sprites forming a breaching humpback whale above reflective water, layered tiled roofs, a stone arch, a skiff for scale, interactive sweep-to-part swirling currents, tap-to-launch canal lights, and an exhale fountain.

![The Lantern Tide preview](preview.webp)

## Features

- ~9,000 instanced glowing paper-lantern sprites forming a breaching 3D humpback whale with spine-wave fluke beats, sweeping pectoral fins, anatomical density/color detailing, and a periodic exhale fountain.
- Procedural blue-hour canal environment with layered dark tiled roofs, stone arch, lit windows, skiff with a silhouetted figure for scale, and broken amber reflection ribbons across animated ripples.
- Tactile press-and-sweep parting current with head-to-tail healing ripples, tap-on-canal rising light streams, cursor-aware zoom, UI hide toggle, and an idle gaze surprise.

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
| Finished | `2026-12-25T01:38:48Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 150 |
| Total wall time | 29m 36s (1776.0 s) |
| Output tokens | 219,553 |
| Prompt tokens | 30,897,987 (95.9% prefix cache hit) |
| Output code | 6 files, 1,905 lines, 65.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/main.js`, `app/js/util.js`, `app/js/whale.js`, `app/js/world.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/lantern-tide-mistral-5-nano/app/index.html
```
