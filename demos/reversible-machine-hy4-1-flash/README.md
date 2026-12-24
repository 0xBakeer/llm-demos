# The Reversible Machine

Standalone zero-dependency Canvas 2D toroidal reversible cellular automaton instrument with O(1) 64-byte state, smooth wrapped arc motion across torus boundaries, live 2×2 Margolus partition overlay and rule histogram, tile tracking, paused drag-and-drop editor, and abortable 100,000-tick forward/backward self-test.

![The Reversible Machine preview](preview.webp)

## Features

- Pure O(1) reversible physics engine holding only a 64-byte Uint8Array grid and integer tick counter with inverse block rotations computed directly from occupancy.
- Continuous circular arc motion around block centers with wrapped copies and boundary piercing glow so seam crossings stay fluid and letters stay upright.
- Live 2×2 partition overlay with occupancy/rotation badges, rule histogram, odometer tick counter, tile tracking across torus seams, and click-and-drag paused editor.
- Built-in abortable 100,000 forward + 100,000 backward self-test verifying exact genesis recovery alongside a live monospace grid readout.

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
| Finished | `2026-12-24T17:35:51Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 49 |
| Tool calls | 48 |
| Total wall time | 16m 02s (961.9 s) |
| Output tokens | 56,547 |
| Prompt tokens | 2,908,862 (95.6% prefix cache hit) |
| Peak context | 80,762 tokens |
| Output code | 1 files, 1,452 lines, 57.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/reversible-machine-hy4-1-flash/app/index.html
```
