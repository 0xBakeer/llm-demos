# Origami Metamorphosis

Sunlit WebGL2 kinematic origami gallery built from scratch with closed-form Miura-Ori rigid-fold kinematics, 2048² PCF shadows, two-sided paper fiber and brushed foil shading, four switchable architectures (Miura-Ori Canopy, Crane Flock, Waterbomb Bloom, Hyperbolic Saddle), crease blueprints, and three gallery lighting themes.

![Origami Metamorphosis preview](preview.webp)

## Features

- Four kinematic architectures: exact closed-form 308-facet Miura-Ori Canopy, 120-crane folding and 3D boid murmuration flock, Waterbomb Geodesic Bloom dome, and Hyperbolic Pleated Saddle.
- Two-sided GLSL paper shading with procedural matte fiber on the front, brushed metallic foil on the reverse, 2048² PCF shadow mapping, drifting dust motes, and volumetric sunbeams.
- Mountain/valley Crease Blueprint overlay, 0–100% fold phase scrubber, auto-breathe, pointer wind-gust ripples, radial fold wave pulses, and three curated gallery themes.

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
| Finished | `2026-12-25T01:08:22Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 84 |
| Total wall time | 23m 28s (1408.3 s) |
| Output tokens | 237,962 |
| Prompt tokens | 18,067,771 (96.0% prefix cache hit) |
| Output code | 7 files, 2,399 lines, 80.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/app.js`, `app/js/math.js`, `app/js/origami.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/origami-metamorphosis-mistral-5-nano/app/index.html
```
