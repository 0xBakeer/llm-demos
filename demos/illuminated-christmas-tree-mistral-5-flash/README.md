# The Illuminated Christmas Tree

Zero-dependency WebGL2 winter night centerpiece built from scratch with ~364k instanced needle sprigs over a shadowed inner mass, 1,853 twinkling fairy lights, 645 baubles and beads, ribbon swags, pinecones, bells, candy canes, icicles, 21 wrapped gifts, falling snow, distant pines, HDR bloom with ACES tonemapping, and a pure zero-UI continuous 360° orbit.

![The Illuminated Christmas Tree preview](preview.webp)

## Features

- ~364k instanced 3D needle foliage elements layered over a shadowed inner mass, crowned with a glowing golden star topper and surrounded by distant snowy pines.
- 1,853 twinkling fairy lights, 645 ornaments and beaded garlands, satin ribbon swags, frosted pinecones, golden bells, striped candy canes, glass icicles, and 21 wrapped gifts with bows.
- Native WebGL2 HDR pipeline with bloom, ACES tonemapping, falling snow, portrait-aware responsive framing, continuous ~105-second 360° orbit, zero UI, and direct offline file:// support.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Flash (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-flash` |
| Quantization | `Cloud API` |
| Context window | 1,048,576 tokens |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe CLI |
| Reasoning effort | `max` |
| Finished | `2026-12-25T13:39:56Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 187 |
| Total wall time | 1h 34m (5671.5 s) |
| Output tokens | 365,607 |
| Prompt tokens | 32,843,791 (89.2% prefix cache hit) |
| Output code | 3 files, 4,037 lines, 140.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/scene.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/illuminated-christmas-tree-mistral-5-flash/app/index.html
```
