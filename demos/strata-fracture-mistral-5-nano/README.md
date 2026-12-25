# Strata Fracture

Real-time WebGL2 structural engineering and seismic collapse sandbox set in a golden-hour stratified canyon with an animated turquoise river, PBD truss stress-strain solver, Stress X-Ray view, laser cutter, wrecking pendulum, meteor strike, wind gale, and seismic rupture across three monuments.

![Strata Fracture preview](preview.webp)

## Features

- Three switchable monuments (Suspension Bridge, Roman Stone Aqueduct, Cantilever Cliff Tower) built from hundreds of simulated truss members seated into a terraced shadow-mapped canyon.
- Real-time PBD stress-yield-fracture solver with live axial stress glow, signed tension/compression Stress X-Ray heatmap, cascading debris, dust plumes, river splashes, waterfalls, and tumbling vehicles.
- Direct destruction tools (drag-to-slice laser cutter with plasma trail, wrecking pendulum, targeted meteor strike, seismic cliff-plate rupture, torsional wind gale), 0.18x bullet-time, and rising-assembly rebuild.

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
| Finished | `2026-12-25T00:43:40Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 76 |
| Total wall time | 23m 48s (1427.8 s) |
| Output tokens | 253,257 |
| Prompt tokens | 17,279,568 (98.0% prefix cache hit) |
| Output code | 9 files, 2,851 lines, 104.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/main.js`, `app/js/math.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/structures.js`, `app/package.json`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/strata-fracture-mistral-5-nano/app/index.html
```
