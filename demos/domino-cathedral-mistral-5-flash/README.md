# Domino Cathedral

Custom 3D WebGL2 rigid-body domino monument engine featuring pivot-edge toppling and 6DOF tumbling physics, 2048px PCF shadow mapping, golden floor light ripples and mandala decals, shattering crystal pillars, seesaw spring launchers, three switchable monuments, three material themes, custom path drawing, sphere launcher, reverse rebuild, and Web Audio porcelain clacks.

![Domino Cathedral preview](preview.webp)

## Features

- Custom 3D rigid-body physics core supporting pivot-edge toppling chains, free 6DOF tumbling, pendulums, spring-loaded seesaw launchers, glass chutes, shattering crystal pillars, shockwaves, and exact reverse rebuild.
- Three switchable monuments (Grand Spiral Cathedral, Twin Helical Bridges, Kinetic Cascade Tower) and three material themes rendered with instancing, 2048px PCF shadow maps, additive golden floor decals, and ACES tonemapping.
- Interactive Orbit, Draw Path, and Launch Sphere tools, bullet-time slow motion, damped orbital and wave-tracking cinematic cameras, and fully synthesized Web Audio porcelain clacks.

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
| Finished | `2026-12-25T09:50:25Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 65 |
| Total wall time | 37m 16s (2235.8 s) |
| Output tokens | 333,707 |
| Prompt tokens | 18,174,563 (99.0% prefix cache hit) |
| Output code | 14 files, 4,468 lines, 146.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/audio.js`, `app/js/camera.js`, `app/js/geometry.js`, `app/js/main.js`, `app/js/math.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/scenes.js`, `app/js/shaders.js`, `app/js/themes.js`, `app/js/ui.js`, `app/package.json`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/domino-cathedral-mistral-5-flash/app/index.html
```
