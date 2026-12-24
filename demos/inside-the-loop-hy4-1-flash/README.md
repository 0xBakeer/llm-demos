# Inside the Loop — How AI Thinks Twice

Standalone offline Three.js r180 and WebGL2 3D clockwork educational adventure explaining looped language models (Inkling 2 Mini: 6 entrance, 12 middle layers reused 3×, 6 exit) across a 7-chapter guided journey with floating islands, clickable iris memory gates, 48-vs-24 factory comparison, straight-to-loop morph, X-ray mode, and 5 animated ambiguous-word miniature scenes.

![Inside the Loop — How AI Thinks Twice preview](preview.webp)

## Features

- Seven-chapter guided 3D clockwork journey (116s, auto-start) on floating islands with brass, copper, and ceramic workshops, synchronized gears, glass energy conduits, waterfalls, and custom GLSL bloom.
- Physically reuses the exact same 12 middle stations across three passes (6 entrance + 12 middle × 3 + 6 exit = 48 visits across 24 distinct stations) with persistent light trails, mechanical courier, and clickable iris memory gates.
- Side-by-side animated comparison of a 48-station straight factory versus the 24-station looped Inkling 2 Mini factory, plus an animated straight-to-loop railway morph.
- Full Explore mode with 1–5 journeys, roller-coaster/first-person/cinematic/overhead/orbit cameras, previous-journey stream toggle, 5 animated ambiguous-word miniature pairs (bat, mouse, bank, crane, ring), X-ray mode, slow motion, single-station stepping, and For Curious Minds glossary.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `HY4.1 Flash` |
| Deployment | `cloud` |
| Provider | Tencent Hunyuan |
| Checkpoint | `hy4-flash-dev-1215` |
| Quantization | `Cloud API` |
| Context window | 983,040 tokens |
| Hardware | Cloud API |
| Agent harness | omp CLI |
| Reasoning effort | `high` |
| Finished | `2026-12-24T19:36:57Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 287 |
| Tool calls | 310 |
| Total wall time | 45m 26s (2725.9 s) |
| Output tokens | 185,329 |
| Prompt tokens | 47,316,235 (98.5% prefix cache hit) |
| Peak context | 250,226 tokens |
| Output code | 1 files, 35,384 lines, 1557.7 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/inside-the-loop-hy4-1-flash/app/index.html
```
