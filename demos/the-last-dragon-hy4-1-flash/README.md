# The Last Dragon

Standalone offline Three.js r180 and WebGL2 cinematic dragon flight world with ~3,000 instanced iridescent 3D scales, spine-skinned muscular body and veined backlit wings, turbulent fire breath, 14 floating mountains, waterfalls, ruins, volcanic peaks, companion dragons, 180 boids birds, sky jellyfish, ray-marched volumetric clouds, SSAO, god rays, 5-level HDR bloom, bokeh DoF, and dynamic weather.

![The Last Dragon preview](preview.webp)

## Features

- Fully articulated procedural dragon with ~3,000 instanced iridescent 3D scales driven by a shared spine texture, sculpted horned skull with hinged jaw and amber eyes, hind talons, secondary tail motion, and 38-unit wings with branching GLSL veins and subsurface backlighting.
- Multi-layer turbulent blackbody fire breath with ~420 embers, smoke, and dynamic point lights inside a world of 14 floating mountains, lakes, wind-deformed waterfalls, fluted ruins with glowing runes, ~1,500 wind-reactive trees, and lava-fissured volcanic peaks.
- Living sky ecosystem with 4 companion dragons in formation, 180 boids birds scattering from the dragon, 8 pulsing bioluminescent sky jellyfish, and wingbeat-reactive pollen, ash, and leaves.
- HDR post-processing chain featuring depth-based SSAO, 3D Perlin-Worley ray-marched volumetric clouds, radial god rays, 5-level bloom, bokeh DoF, ACES tone mapping, 5 camera modes, and 4 dynamic weather presets.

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
| Finished | `2026-12-24T20:00:50Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 414 |
| Tool calls | 446 |
| Total wall time | 1h 18m (4691.4 s) |
| Output tokens | 241,708 |
| Prompt tokens | 89,548,256 (98.7% prefix cache hit) |
| Peak context | 340,043 tokens |
| Output code | 1 files, 31,285 lines, 1306.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/the-last-dragon-hy4-1-flash/app/index.html
```
