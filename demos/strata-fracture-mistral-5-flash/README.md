# Strata Fracture

Real-time WebGL2 structural engineering and seismic collapse sandbox built from scratch with 20 explicit-precision GLSL ES 3.00 shaders, three switchable canyon monuments (Suspension Bridge, semicircular-arch Roman Stone Aqueduct, rock-anchored Cantilever Cliff Tower), live axial stress and Stress X-Ray heatmap, plasma laser cutter, wrecking pendulum, meteor strike, wind gale, seismic rupture, bullet-time, and rebuild.

![Strata Fracture preview](preview.webp)

## Features

- Three switchable canyon monuments: Suspension Bridge with glowing deck edges and terracotta pylons, semicircular-arch Roman Stone Aqueduct with travertine masonry, and Cantilever Cliff Tower anchored by cables into twin procedural rock crags.
- 20 hand-written GLSL ES 3.00 shaders (5 shadow-mapped) powering golden-hour canyon lighting, river reflections, sparks, debris, live axial stress glow, and Stress X-Ray visualization.
- Interactive plasma laser cutter (with vaporizing cut halo), swinging wrecking pendulum, targeted meteor strike, seismic rupture, wind gale, bullet-time slow motion, and clean structural rebuild.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Flash (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-flash` |
| Quantization | `Cloud API` |
| Context window | 1,048,576 tokens |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe CLI |
| Reasoning effort | `max` |
| Finished | `2026-12-25T11:09:14Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 357 |
| Total wall time | 1h 17m (4665.2 s) |
| Output tokens | 418,675 |
| Prompt tokens | 72,101,408 (96.8% prefix cache hit) |
| Output code | 8 files, 7,287 lines, 227.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/effects.js`, `app/js/main.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/structures.js`, `app/js/world.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/strata-fracture-mistral-5-flash/app/index.html
```
