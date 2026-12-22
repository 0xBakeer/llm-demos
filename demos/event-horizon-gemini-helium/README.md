# Event Horizon

Multi-pass HDR WebGL2 spinning black hole with RK2 null-geodesic gravitational lensing, relativistic Doppler beaming, razor-sharp photon ring, 16,000-particle Roche-limit tidal disruption sandbox, drag-to-slingshot star launcher, warped spacetime fabric grid with gravitational wave ripples, and helical polar jets.

![Event Horizon preview](preview.webp)

## Features

- RK2 midpoint Schwarzschild null-geodesic raymarching with Kerr-inspired frame dragging, exact equatorial disk crossing refinement, photon ring + secondary lensed echo, and Einstein-ring background deflection.
- Multi-pass HDR RGBA16F pipeline with dual-level separable Gaussian bloom, ACES Filmic tone mapping, and 3 disk palettes (Gargantua Gold, Quasar Blue-White, Crimson Singularity).
- Depth-matched 3D Tidal Disruption Event (TDE) sandbox with Paczyński–Wiita orbital physics, real-time Roche-limit spaghettification into 16,000 plasma particles, polar jet surges, and Drag-to-Slingshot aiming.
- Warped Flamm-paraboloid spacetime fabric grid with expanding gravitational wave ripples and 4 instant presets (Tidal Disruption, Binary Star Dance, Accretion Storm, Quiescent Gargantua).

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
| Finished | `2026-12-22T17:40:29Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Output code | 7 files, 4,002 lines, 128.8 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/app.js`, `app/js/geometry.js`, `app/js/math.js`, `app/js/physics.js`, `app/js/shaders.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/event-horizon-gemini-helium/app/index.html
```
