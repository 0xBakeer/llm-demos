# Origami Metamorphosis

Sunlit WebGL2 kinematic origami gallery featuring exact flat-foldable Miura-Ori canopy kinematics, 144 articulated boid-flocking origami cranes, degree-6 Waterbomb Bloom, and Hyperbolic Pleated Saddle, with two-sided fibrous paper and foil shading, PCF shadows, crease blueprints, and three gallery themes.

![Origami Metamorphosis preview](preview.webp)

## Features

- Four live folding architectures: exact flat-foldable Miura-Ori Kinetic Canopy, 144 articulated folding and flapping cranes with boid murmuration vortex, degree-6 Waterbomb Bloom dome, and Hyperbolic Pleated Saddle.
- Two-sided GLSL ES 3.00 fibrous washi paper and metallic foil shading with barycentric beveled crease highlights, PCF shadows, travertine gallery floor, sunbeams, and drifting dust motes.
- Mountain/valley Crease Blueprint overlay, pointer gust ripples, radial harmonic click waves, continuous fold/wind/tempo controls, Auto-Breathe, and Flock Release/Regroup.
- Three switchable material themes and collapsible architectural-glass control dock with Hide UI.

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
| Finished | `2026-12-24T18:57:40Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 82 |
| Tool calls | 81 |
| Total wall time | 24m 15s (1454.9 s) |
| Output tokens | 184,373 |
| Prompt tokens | 14,256,694 (95.0% prefix cache hit) |
| Peak context | 220,809 tokens |
| Output code | 7 files, 2,104 lines, 76.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/kinematics.js`, `app/js/main.js`, `app/js/math.js`, `app/js/renderer.js`, `app/js/ui.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/origami-metamorphosis-hy4-1-flash/app/index.html
```
