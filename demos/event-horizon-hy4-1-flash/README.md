# Event Horizon

Real-time WebGL2 raymarched spinning black hole with velocity-Verlet null-geodesic gravitational lensing, exact gl_FragDepth occlusion, Doppler-beamed turbulent accretion disk, polar jets, warped spacetime grid, HDR bloom, and a drag-to-slingshot 3D tidal disruption sandbox.

![Event Horizon preview](preview.webp)

## Features

- Velocity-Verlet null-geodesic GLSL ES 3.00 raymarcher rendering upper and lower lensed accretion disk images, Einstein-ring starfield deflection, razor-sharp photon ring, and pitch-black event horizon shadow.
- Exact 3D depth matching via gl_FragDepth so orbiting stars, tidal debris streams, spacetime grid, and slingshot trajectory arcs occlude properly behind the horizon and disk.
- 3D relativistic N-body tidal disruption sandbox with Roche-limit mass shedding into plasma particles that spiral into the disk, trigger accretion flares, and surge helical polar jets.
- Multi-pass RGBA16F HDR bloom and ACES tone mapping with four presets, three disk palettes, 0.2x time dilation, spacetime grid toggle, and collapsible smoked-glass control deck.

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
| Finished | `2026-12-24T17:53:09Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 59 |
| Tool calls | 58 |
| Total wall time | 19m 02s (1141.8 s) |
| Output tokens | 73,950 |
| Prompt tokens | 4,081,922 (91.8% prefix cache hit) |
| Peak context | 96,065 tokens |
| Output code | 7 files, 1,974 lines, 69.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/src/gl.js`, `app/src/main.js`, `app/src/math.js`, `app/src/sandbox.js`, `app/src/shaders.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/event-horizon-hy4-1-flash/app/index.html
```
