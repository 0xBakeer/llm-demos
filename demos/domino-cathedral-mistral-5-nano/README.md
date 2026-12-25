# Domino Cathedral

Custom 3D WebGL2 rigid-body domino monument simulator featuring quaternion box/sphere physics, 2048² PCF shadows, 4× MSAA, ping-pong golden mandala floor lightmap, HDR bloom, Web Audio porcelain clacks, custom path drawing, sphere launcher, reverse rebuild, and three switchable monuments.

![Domino Cathedral preview](preview.webp)

## Features

- Custom 3D quaternion rigid-body physics engine with corner/face/sphere contacts, sequential impulses, sleeping, pendulums, seesaw hinge levers, breakable glass pillars, shockwaves, and reverse rebuild.
- Three monuments (Grand Spiral Cathedral, Twin Helical Bridges, Kinetic Cascade Tower) and three procedural material themes rendered with 2048² PCF shadows, 4× MSAA, ping-pong golden floor ripples, and bloom.
- Interactive Orbit, Draw Path, and Launch Sphere tools, bullet-time slow motion, damped orbit and wave-tracking cinematic cameras, and procedural Web Audio clacks.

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
| Finished | `2026-12-25T00:18:49Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 81 |
| Total wall time | 21m 19s (1279.4 s) |
| Output tokens | 315,057 |
| Prompt tokens | 18,426,346 (99.0% prefix cache hit) |
| Output code | 20 files, 4,856 lines, 171.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/audio.js`, `app/js/camera.js`, `app/js/geometry.js`, `app/js/glutil.js`, `app/js/input.js`, `app/js/main.js`, `app/js/math.js`, `app/js/particles.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/scenes.js`, `app/js/shaders/common.js`, `app/js/shaders/floor.js`, `app/js/shaders/instanced.js`, `app/js/shaders/post.js`, `app/js/themes.js`, `app/js/ui.js`, `app/package.json`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/domino-cathedral-mistral-5-nano/app/index.html
```
