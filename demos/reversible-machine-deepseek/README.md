# The Reversible Machine

Step through a toroidal observatory instrument where porcelain tiles orbit across a wrap-around 10×10 window, track any tile in gold, rearrange the field while paused, and run a self-checking 100,000-tick forward and backward trial.

![The Reversible Machine preview](preview.webp)

## Features

- Observatory-style 10×10 torus window: a brass frame marks the 8×8 field while a one-cell fringe repeats the opposite edges, so every seam-crossing turn is drawn as a continuous orbit around the wrap point with wrapped copies on both sides.
- Operating Law panel, live α/β lattice readout, mini-map and per-block occupancy pins; toggling partitions reveals the active 16 blocks (25 on the shifted wrap lattice).
- Play and pause, queued ±1 steps, 0.25–8 ticks/s tempo, a signed tick counter, and live direction reversal that rewinds an in-flight turn before stepping the other way.
- Click any tile or choose from the A–O picker to track it with a gold reticle across wrapped copies, a bounded footprint trail and live next-turn, move-count and degrees-swept telemetry.
- Field arrangement while paused: drag a tile onto another to swap or onto an empty cell to move it, or click a source then a destination. Scatter and Initial reset the tick to 0 and invalidate the previous trial.
- Built-in 100,000-forward / 100,000-back trial runs on a scratch field using the inverse rule tick by tick, with live progress bars, a 64-byte comparison check, FNV-1a field print and exact 64/64 return.
- Physics matched an independent coordinate-rotation reference at the 100,000-tick peak and on the return; 71/71 interaction checks and 25/25 edge-case checks passed, with responsive captures from 390×844 to 1920×1080. Single build pass; no throughput measurements.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `DeepSeek-V4.1-Flash-1214` |
| Deployment | `cloud` |
| Provider | DeepSeek |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | OpenCode |
| Finished | `2026-12-17` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Output code | 1 files, 3,094 lines, 123.0 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1440x900, 1280x720, 1920x1080, 1024x768, 768x1024, 390x844) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/reversible-machine-deepseek/app/index.html
```
