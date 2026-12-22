# The Reversible Machine

A single-file obsidian-and-brass scientific instrument simulating the toroidal 8×8 Margolus block cellular automaton with strict O(1) 64-byte state, smooth mid-arc direction reversal, dual-clip toroidal edge/corner rotation animations, live partition overlays, tile tracking, paused grid editor, and a 5.1M ticks/s 100,000-tick reversibility verifier.

![The Reversible Machine preview](preview.webp)

## Features

- Pure O(1) SimulationEngine (64-byte Uint8Array grid + signed tick, zero history snapshots) verified for 100,000 forward → 100,000 backward exact 64/64 recovery and negative-time reversibility.
- Dual-clip toroidal Canvas 2D aperture rendering continuous curved rotation arcs across opposite edges and corners with smooth mid-arc direction reversal.
- Obsidian-and-brass instrument console with mechanical odometer tick counter, auto-inverting SVG rule diagrams, hairline 2×2 partition overlays, click-to-track wake trail, and paused drag/drop + ASCII grid editor.
- Built-in non-blocking 10K, 100K (~5.1M ticks/s), and Zigzag reversibility tests with FNV-1a Start/Midpoint/Recovered checksum verification.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Gemini 4 Helium` |
| Deployment | `cloud` |
| Provider | Google DeepMind |
| Checkpoint | `gemini-4-helium` |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | Antigravity |
| Reasoning effort | `xhigh` |
| Finished | `2026-12-22T17:33:12Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Output code | 1 files, 3,913 lines, 136.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1440x900, 1280x720 desktop and 390x844 mobile) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/reversible-machine-gemini-helium/app/index.html
```
