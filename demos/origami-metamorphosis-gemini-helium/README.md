# Origami Metamorphosis

Sunlit Japanese gallery WebGL2 kinematic origami engine with 2048×2048 PCF shadows, two-sided fibrous Washi & foil shading, mountain/valley Crease Blueprint overlay, and 4 real-time folding architectures: Miura-Ori Kinetic Canopy, 132-crane folding lattice & 3D boid murmuration flock, Waterbomb Geodesic Bloom, and Hyperbolic Pleated Saddle.

![Origami Metamorphosis preview](preview.webp)

## Features

- Exact rigid-foldable Schenk & Guest Miura-Ori Kinetic Canopy (352 parallelograms) with localized cursor fold ripples and traveling harmonic fold wave pulses.
- Crane Flock Awakening: 132 Washi squares fold crease-by-crease into articulated 3D flapping cranes and lift off into a 3D boid-flocking toroidal murmuration tornado.
- Waterbomb Geodesic Bloom (20x8 auxetic star-cell dome) and 14-ring Hyperbolic Pleated Saddle with continuous Fold Phase scrubber (0–100%) and Auto-Breathe cycle.
- Two-sided fibrous Washi & metallic foil shader with subsurface translucency, barycentric crease highlights, mountain/valley Crease Blueprint overlay, 3 gallery themes, and 2048x2048 PCF shadows.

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
| Finished | `2026-12-22T18:48:34Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Output code | 7 files, 3,962 lines, 136.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1440x900 Retina desktop) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/src/main.js`, `app/src/math.js`, `app/src/origami-geometry.js`, `app/src/renderer.js`, `app/src/shaders.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/origami-metamorphosis-gemini-helium/app/index.html
```
