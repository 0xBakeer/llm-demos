# The Last Dragon

Standalone Three.js + WebGL2 procedural dragon flight experience built from scratch with a 51-bone skinned shingled-scale dragon, translucent veined wings, fire breath with dynamic lighting, 14 floating islands with waterfalls, ancient rune ruins, ~4,000 wingbeat-bending trees, raymarched 64³ Perlin-Worley volumetric clouds, 5 companion dragons, 165 reactive birds, 9 giant glowing jellyfish, HDR bloom, depth-aware DOF, god rays, and dynamic weather.

![The Last Dragon preview](preview.webp)

## Features

- 51-bone procedural skinned dragon with shingled iridescent scale shader, translucent backlit veined wings, horned sculpted head with glowing slit eyes, serpentine tail motion, autonomous flight, manual WASD/Shift steering, and fire breath.
- 14 floating islands with plunging waterfalls, rune-lit ruins, ~4,000 wingbeat-reactive trees, lava-cracked volcanoes, reflective lake, 5 formation dragons, 165 reactive birds, and 9 glowing airborne jellyfish.
- Custom HDR WebGL2 post-processing pipeline with raymarched 64³ Perlin-Worley volumetric clouds, god rays, bloom mip-chain, depth-aware DOF, ACES filmic grading, FXAA, four times of day, storm lightning, and five camera modes.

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
| Finished | `2026-12-25T14:55:07Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 258 |
| Total wall time | 1h 11m (4296.1 s) |
| Output tokens | 373,710 |
| Prompt tokens | 43,797,874 (93.7% prefix cache hit) |
| Output code | 1 files, 26,285 lines, 1182.8 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/the-last-dragon-mistral-5-flash/app/index.html
```
