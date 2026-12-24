# Domino Cathedral

Multi-tier 3D WebGL2 architectural domino simulator with continuous rigid-body toppling, PCF shadows, 4× MSAA, golden floor trails, volumetric sun shafts, bullet-time, magnetic reverse rebuild, path drawing, sphere launcher, Web Audio porcelain clacks, and three monuments.

![Domino Cathedral preview](preview.webp)

## Features

- Three switchable monuments (Grand Spiral Cathedral, Twin Helical Bridges, Kinetic Cascade Tower) and three material themes with procedural marble, obsidian, gold, porcelain, and crystal shading.
- Continuous 3D rigid-body toppling physics with angular-momentum transfer, free tumbling off ledges, rolling steel spheres, spring-loaded catapult levers, pendulums, and shattering crystal pillars.
- 4× MSAA WebGL2 renderer with PCF shadows, golden floor mosaic trails, expanding ripples, HDR bloom, volumetric sun shafts, and wave-tracking cinematic camera.
- Interactive Draw Path, Launch Sphere, radial shockwave, bullet-time slow motion, magnetic reverse rebuild, and procedural Web Audio porcelain clacks.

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
| Finished | `2026-12-24T18:33:16Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 204 |
| Tool calls | 203 |
| Total wall time | 39m 59s (2399.0 s) |
| Output tokens | 152,553 |
| Prompt tokens | 26,057,259 (97.7% prefix cache hit) |
| Peak context | 189,969 tokens |
| Output code | 13 files, 4,017 lines, 144.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/audio.js`, `app/js/camera.js`, `app/js/geometry.js`, `app/js/gl.js`, `app/js/main.js`, `app/js/math.js`, `app/js/physics.js`, `app/js/render.js`, `app/js/scenes.js`, `app/js/shaders.js`, `app/js/themes.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/domino-cathedral-hy4-1-flash/app/index.html
```
