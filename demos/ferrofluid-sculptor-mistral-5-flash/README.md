# Ferrofluid Sculptor

Real-time WebGL2 magnetic ferrofluid studio built from scratch with a 1024×1024 GPU capillary-wave PDE heightfield driving a 224×640 radial displaced mesh, MSAA + PBR studio softbox lighting, thin-film iridescence, bloom + FXAA, four magnetic field modes, four liquid-metal materials, orbiting N/S magnet orbs with liquid bridges, dipole flux lines, and EM surge pulses.

![Ferrofluid Sculptor preview](preview.webp)

## Features

- 1024×1024 GPU capillary-wave PDE heightfield driving a 224×640 radial displaced ferrofluid mesh with analytic Rosensweig spike synthesis, smooth menisci, and a levitating 16-spike Zero-G blob.
- PBR studio softbox reflections with Fresnel rim, thin-film iridescence, ambient occlusion, MSAA, HDR bloom, FXAA, vignette, and dithering across four curated metallic finishes.
- Interactive magnetic attractor probe with flux rings, click-spawned N/S magnet orbs forming liquid bridges, orbiting chrome droplets, dipole flux-line overlay, EM surge, and hideable dock.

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
| Finished | `2026-12-25T09:12:01Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 98 |
| Total wall time | 36m 44s (2203.5 s) |
| Output tokens | 325,487 |
| Prompt tokens | 26,778,702 (95.1% prefix cache hit) |
| Output code | 7 files, 4,120 lines, 110.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/package.json`, `app/src/app.js`, `app/src/renderer.js`, `app/src/scene.js`, `app/src/shaders.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/ferrofluid-sculptor-mistral-5-flash/app/index.html
```
