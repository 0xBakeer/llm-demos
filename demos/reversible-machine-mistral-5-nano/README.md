# The Reversible Machine

Standalone zero-dependency Canvas 2D toroidal reversible cellular automaton instrument implementing the exact 8×8 alternating 2×2 Margolus law with rigid rotation arcs duplicated across torus edges, live partition overlay, click-to-track reticle, paused drag editor, and chunked 100,000-tick reversibility self-test.

![The Reversible Machine preview](preview.webp)

## Features

- Pure O(1) reversible 8×8 torus physics engine verified across 100,000 forward + 100,000 backward ticks and 20,000 randomized inverse checks with zero stored state history.
- Rigid circular rotation arcs duplicated smoothly across torus boundary edges while keeping tile letters upright, supporting mid-animation direction reversal.
- Interactive 2×2 partition overlay with occupancy badges, click-to-track rotating ring, paused drag-to-move/swap editor, and chunked 1K/10K/100K reversibility self-test.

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
| Finished | `2026-12-24T22:54:54Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 37 |
| Total wall time | 13m 06s (785.8 s) |
| Output tokens | 265,205 |
| Prompt tokens | 8,006,074 (94.9% prefix cache hit) |
| Output code | 1 files, 2,147 lines, 58.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/reversible-machine-mistral-5-nano/app/index.html
```
