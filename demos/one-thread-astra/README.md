# One Thread

Turn the built-in owl or a local photo into one continuous thread path around 160 pins. Download the winding order and a full-size pin template.

![One Thread preview](preview.webp)

## Features

- Wind a continuous path around 160 pins. Scrub the reconstruction or follow the guide one pin at a time.
- Save the ordered CSV and a 300 mm pin circle as SVG. The length estimate excludes knots and wraps. Check the printed 50 mm scale before placing the pins.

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
| Finished | `2026-12-29T19:30:14Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 2 |
| Tool calls | 152 |
| Total wall time | 30m 14s (1813.9 s) |
| Generated tokens (total) | 58,387 |
| Output tokens | 46,415 |
| Reasoning tokens | 11,972 |
| Prompt tokens | 7,467,546 (97.7% prefix cache hit) |
| Output code | 12 files, 1,964 lines, 77.5 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720, 390x844, 640x360) |

Measurement note: Each step is a completed Codex turn. Tool counts use completed tool calls. The pass rate divides generated tokens, including reasoning, by elapsed time including tools and tests. No model-only throughput was measured.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1` | Initial build and browser tests | 26m 58s | 1 | 137 | 41,383 | 9,235 | 31.3 | From an empty app folder. |
| `2` | Follow-up verification and fixes | 3m 16s | 1 | 15 | 5,032 | 2,737 | 39.7 | See followup2.txt. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/board.js`, `app/icons.svg`, `app/index.html`, `app/mark.svg`, `app/owl-path.js`, `app/owl.js`, `app/paper.svg`, `app/pattern.js`, `app/solver.js`, `app/studio.js`, `app/style.css`, `app/worker.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/one-thread-astra/app/index.html
```
