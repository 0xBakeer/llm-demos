# Strata Fracture

Real-time WebGL2 3D structural engineering and seismic collapse simulator with 10-substep XPBD truss/cable/masonry solver, 2048×2048 PCF shadows, dual-plate tectonic canyon, animated turquoise river with splash rings, 3 structures (Canyon Suspension Bridge, Roman Stone Aqueduct, Cantilever Cliff Tower), Laser Cutter, Wrecking Pendulum, Meteor Impact, Seismic Rupture, Wind Gale, Stress X-Ray, and Bullet-Time.

![Strata Fracture preview](preview.webp)

## Features

- Sub-stepped 3D XPBD truss, cable, and masonry solver (10 substeps/frame) with signed axial tension/compression and bending overload glow before progressive chain failure.
- Three rest-stable monumental structures spanning a dual-plate stratified limestone alpine canyon: Canyon Suspension Bridge (438 members + autonomous vehicles), Roman Stone Aqueduct (942 members + breaching waterfalls), and Cantilever Cliff Tower (262 members + shattering glass bays).
- Interactive destruction suite: Laser Cutter plasma slicing, swinging Wrecking Pendulum, hypersonic Meteor Impact, tectonic Seismic Rupture fault shear, Tacoma-Narrows Wind Gale torsion, Bullet-Time (0.18x), and animated Rebuild.
- 2048x2048 hardware PCF shadows, golden-hour Rayleigh/Mie sky dome, animated turquoise river with concentric debris splash rings, and Stress X-Ray engineering heatmap mode.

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
| Finished | `2026-12-22T19:02:14Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Output code | 8 files, 6,453 lines, 236.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/main.js`, `app/math.js`, `app/physics.js`, `app/renderer.js`, `app/structures.js`, `app/styles.css`, `app/terrain.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/strata-fracture-gemini-helium/app/index.html
```
