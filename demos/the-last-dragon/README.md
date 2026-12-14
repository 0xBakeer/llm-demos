# The Last Dragon

Ride an ancient procedural dragon through a golden-hour world of floating mountains, rune-lit ruins, plunging waterfalls and ray-marched clouds. Take the reins, breathe fire, and shift between golden hour, thunderstorm and moonlit night.

![The Last Dragon preview](preview.webp)

## Features

- Autonomous cinematic flight by default; take manual control with WASD, surge and dive with Shift, hold Space to breathe fire, and drag to look around.
- Five camera modes (Cinematic, Chase, Rider, Orbit, Free), three switchable skies (Golden Hour, Thunderstorm, Moonlit) and a one-key hideable interface for clean recordings.
- A 41-joint procedural dragon with 3,000+ instanced scales, articulated wings with veined translucent membranes, four companion dragons, reactive bird flocks, airborne jellyfish and leaf-card forests.
- Custom WebGL2 pipeline: ray-marched volumetric clouds, three-cascade shadows, SSAO, planar lake reflections, bloom, god rays, depth of field, ACES grading and FXAA, running around 60 fps on an Apple M2 Max.
- Built across an initial pass, three visual refinement passes and a dedicated realism pass, then adapted for the repository's frozen-frame CI smoke test. The file count and line total include the local, unminified Three.js r180 distribution.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `DeepSeek-V4.1-Flash-1214` |
| Deployment | `cloud` |
| Provider | DeepSeek |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | OpenCode (standalone) |
| Finished | `2026-12-14` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 5 |
| Output code | 16 files, 87,958 lines, 2377.9 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/THREE-LICENSE.txt`, `app/core.js`, `app/creatures.js`, `app/dragon.js`, `app/fx.js`, `app/index.html`, `app/main.js`, `app/post.js`, `app/ruins.js`, `app/sky.js`, `app/terrain.js`, `app/three.core.js`, `app/three.module.js`, `app/vegetation.js`, `app/water.js`, `app/world.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/the-last-dragon/app/index.html
```
