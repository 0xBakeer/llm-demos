# Domino Cathedral

Museum-grade zero-dependency WebGL2 3D rigid-body domino physics monument with 2048×2048 PCF shadows, HDR bloom, 3 presets (Grand Spiral Cathedral, Twin Helical Bridges, Kinetic Cascade Tower), steel sphere launchers, seesaws, pendulums, shattering crystal pillars, glowing floor mosaic ripples, Bullet-Time, Reverse Rebuild, Shockwave, Draw Path, and Launch Sphere.

![Domino Cathedral preview](preview.webp)

## Features

- Continuous 3D rigid-body physics with base-edge hinge tipping torque, multi-pass Gauss-Seidel oriented slab collisions, ledge tumbling, rolling steel spheres, seesaw/catapult levers, pendulums, and shattering crystal pillars (100% cascade completion in Grand Spiral Cathedral and Kinetic Cascade Tower).
- Multi-pass WebGL2 HDR pipeline with 2048x2048 PCF 3x3 shadows, hardware-instanced beveled dominoes with filigree face inlay, translucent Fresnel crystal glass, volumetric sunbeams, floor mosaic glow ripples, and ACES filmic bloom.
- Three architectural monuments (Grand Spiral Cathedral, Twin Helical Bridges, Kinetic Cascade Tower) and three material themes, plus procedural Web Audio porcelain clacks and crystal chimes.
- Interactive mouse tools (Orbit + click-to-tip, Draw Path to lay live domino ribbons, Launch Sphere), Cinematic Camera wave tracking, Bullet-Time (0.18x), Reverse Rebuild wave, Shockwave, and Hide UI (H).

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
| Finished | `2026-12-22T18:29:12Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Output code | 12 files, 7,109 lines, 238.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/src/audio.js`, `app/src/camera.js`, `app/src/geometry.js`, `app/src/main.js`, `app/src/math.js`, `app/src/physics.js`, `app/src/renderer.js`, `app/src/scenes.js`, `app/src/textures.js`, `app/src/themes.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/domino-cathedral-gemini-helium/app/index.html
```
