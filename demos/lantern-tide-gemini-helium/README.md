# The Lantern Tide

Blue-hour flooded canal where a colossal humpback whale of 3,219 individually raymarched glowing paper lanterns breaches above planar-reflected water, exhales fountains of lights, parts and heals under touch or mouse sweeps, rises from canal taps, and reveals a newborn pearl-rose lantern calf to patient viewers.

![The Lantern Tide preview](preview.webp)

## Features

- Analytic 3D raymarched paper-lantern shader with horizontal bamboo hoop ribs, washi fiber texture, lacquer collars, swaying crimson silk tassels, flickering candle cores, and 3-level separable Gaussian bloom.
- Parametric humpback anatomy built from 3,219 priority-ordered lanterns starting mid-breach with scalloped pectoral fin sweeps, 24 ventral throat pleats, eye socket detail, flexible crescent flukes, and a once-per-cycle blowhole exhale fountain.
- Planar-reflected canal water with distorted amber ribbons, expanding concentric ripples, rocking skiff with cloaked ferryman, dark curved-roof townhouses, and humped stone arch bridge.
- Tactile pointer gestures: press and sweep through the whale to part the lanterns with a head-to-tail healing ripple, tap the canal to launch rising light streams, toggle Close-up / Wide view, hide all UI (H), and discover the newborn lantern calf.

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
| Finished | `2026-12-22T17:22:33Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 4 |
| Output code | 8 files, 5,776 lines, 196.9 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop and 390x844 mobile portrait) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/main.js`, `app/math.js`, `app/renderer.js`, `app/scene.js`, `app/shaders.js`, `app/simulation.js`, `app/whale.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/lantern-tide-gemini-helium/app/index.html
```
