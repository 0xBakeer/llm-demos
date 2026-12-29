# Two Shadows

Type two words and rotate a single sculpture to see how its shadows spell them on adjacent walls.

![Two Shadows preview](preview.webp)

## Features

- The same 3D mesh casts both words. Rotate it, switch each light independently and inspect one horizontal layer at a time.
- The projection check counts missing and extra cells on each wall. The OBJ preserves the aligned pose and may contain disconnected pieces.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Astra 6.3` |
| Deployment | `cloud` |
| Provider | OpenAI |
| Checkpoint | `gpt-6.3-astra` |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | ChatGPT Codex CLI |
| Reasoning effort | `xhigh` |
| Finished | `2026-12-29T19:19:16Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 1 |
| Tool calls | 146 |
| Total wall time | 20m 18s (1217.5 s) |
| Generated tokens (total) | 44,469 |
| Output tokens | 32,601 |
| Reasoning tokens | 11,868 |
| Prompt tokens | 5,847,014 (98.2% prefix cache hit) |
| Output code | 8 files, 1,710 lines, 54.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720, 390x844, 640x360) |

Measurement note: Each step is a completed Codex turn. Tool counts use completed tool calls. The pass rate divides generated tokens, including reasoning, by elapsed time including tools and tests. No model-only throughput was measured.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1` | Initial build and browser tests | 20m 18s | 1 | 146 | 32,601 | 11,868 | 36.5 | From an empty app folder. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/gallery.js`, `app/geometry.js`, `app/index.html`, `app/main.js`, `app/metal.js`, `app/proof.js`, `app/room.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/two-shadows-astra/app/index.html
```
