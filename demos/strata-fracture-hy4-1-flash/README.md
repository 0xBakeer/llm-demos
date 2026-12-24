# Strata Fracture

Interactive 3D WebGL2 structural physics and seismic collapse sandbox set in a stratified limestone alpine canyon with an animated river, 4× MSAA, 2048² PCF shadows, live 3D spring-damper truss fracture solver, Stress X-Ray view, laser cutter, wrecking pendulum, meteor strike, wind gale, and three switchable monuments.

![Strata Fracture preview](preview.webp)

## Features

- Three simulated monuments set across a stratified limestone alpine canyon with an animated river: Suspension Bridge (690 members, autonomous glowing vehicles), Roman Stone Aqueduct (2,214 members with spilling water trough), and Cantilever Cliff Tower (396 members).
- 3D spring-damper truss solver with axial Hookean forces, flexural bending springs, tension-only cables, buckling, fracture recoil, whipping cable chains, and tumbling debris.
- 4× MSAA WebGL2 engine with 2048² sampler2DShadow PCF shadows, HDR bloom, ACES tone mapping, dust plumes, sparks, frothy river splash rings, and Stress X-Ray tension/compression heat map.
- Direct destruction tools (screen-space laser cutter, wrecking pendulum, hypersonic meteoroid, wind gale, seismic rupture), bullet-time slow motion, and animated monument rebuild.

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
| Finished | `2026-12-24T18:50:40Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 294 |
| Tool calls | 293 |
| Total wall time | 56m 27s (3386.7 s) |
| Output tokens | 216,892 |
| Prompt tokens | 58,188,468 (98.4% prefix cache hit) |
| Peak context | 304,047 tokens |
| Output code | 8 files, 3,651 lines, 140.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/effects.js`, `app/gl.js`, `app/index.html`, `app/main.js`, `app/math.js`, `app/physics.js`, `app/structures.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/strata-fracture-hy4-1-flash/app/index.html
```
