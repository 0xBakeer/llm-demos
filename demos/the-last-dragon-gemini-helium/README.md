# The Last Dragon

Standalone zero-dependency WebGL2 cinematic dragon world running at 60 FPS: 42-bone skinned ancient dragon with iridescent overlapping scales, backlit veined wing membranes, fire breath, 2-cascade shadow maps, planar water reflections, SSAO, ray-marched volumetric clouds, crepuscular god rays, 18 floating mountains, companion wyverns, 180 Boids birds, bioluminescent sky-jellyfish, and dynamic weather.

![The Last Dragon preview](preview.webp)

## Features

- 42-bone articulated procedural dragon with thin-film iridescent scales, glowing ember fissures, translucent backlit veined wing membranes, dynamic fire breath, and secondary tail motion.
- Full native WebGL2 deferred/MRT HDR pipeline: dual 2048x2048 cascaded shadow maps, real planar lake reflections, half-res SSAO, ray-marched volumetric clouds with god rays, 5-level bloom, Bokeh DoF, and ACES Filmic tonemapping.
- Living fantasy ecosystem: 18 stratified floating islands, ancient stone ruins & glowing rune obelisks, twin volcanic calderas, waterfalls, wind-and-wingbeat-reactive forests, 5 companion wyverns, 180 3D Boids birds, and 9 sky-jellyfish.
- Interactive flight (WASD, Q/E, Shift dive, Space fire breath), 4 camera modes (Chase, Eye POV, Orbit, Free), 4 weather moods (Golden Hour, Highland Clear, Thunderstorm with 3D lightning, Moonlit Night), and Hide UI (H).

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
| Finished | `2026-12-22T17:57:16Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 6 |
| Output code | 1 files, 6,549 lines, 264.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop (59-62 FPS)) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/the-last-dragon-gemini-helium/app/index.html
```
