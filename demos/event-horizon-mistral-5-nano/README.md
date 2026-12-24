# Event Horizon

Real-time WebGL2 raymarched spinning black hole with Schwarzschild null-geodesic gravitational lensing, Doppler-beamed Keplerian accretion disk, photon ring, helical polar jets, warped spacetime grid with gravitational-wave ripples, dual-level bloom, and an 8,192-particle tidal disruption sandbox.

![Event Horizon preview](preview.webp)

## Features

- Null-geodesic GLSL ES 3.00 raymarcher rendering upper/lower lensed disk images, Doppler-beamed turbulent accretion disk, gravitational redshift, photon ring, and procedural Milky Way starfield.
- Post-Newtonian orbital physics with perihelion precession, Roche-limit spaghettification into up to 8,192 glowing debris particles, binary star mergers, and drag-to-slingshot trajectory preview.
- Warped spacetime grid with gravitational-wave ripples, GPU-procedural helical polar jets, dual-level HDR bloom, ACES tone mapping, and smoked-glass collapsible control deck.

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
| Finished | `2026-12-24T23:43:09Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 33 |
| Total wall time | 9m 39s (579.2 s) |
| Output tokens | 85,428 |
| Prompt tokens | 2,754,816 (93.5% prefix cache hit) |
| Output code | 8 files, 2,101 lines, 68.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/main.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/ui.js`, `app/package.json`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/event-horizon-mistral-5-nano/app/index.html
```
