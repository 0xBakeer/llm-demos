# The Last Dragon

Standalone Three.js r160 + WebGL2 procedural dragon flight experience featuring a ~50-bone skinned iridescent dragon, fire breath, 6.4 km volcanic and alpine terrain, 12 floating islands with waterfalls, ancient ruins, 5,200 wind-swaying trees, companion dragons, bird flocks, giant airborne jellyfish, raymarched volumetric clouds, SSAO, DoF, bloom, four times of day, and three weather modes.

![The Last Dragon preview](preview.webp)

## Features

- ~50-bone procedural skinned dragon with iridescent bump-mapped scales, translucent veined wings, serpentine tail secondary motion, autonomous spline flight, manual WASD/Shift steering, and turbulent fire breath.
- Living fantasy world with 6.4 km chunked volcanic/snowy terrain, 12 floating islands with plunging waterfalls, ancient ruins, 5,200 wingbeat-reactive trees, 5 companion dragons, 170 reactive birds, and 5 airborne jellyfish.
- HDR WebGL2 pipeline with raymarched volumetric clouds, god rays, SSAO, depth of field, bloom, ACES tonemapping, four times of day, three weather modes with lightning, four cameras, and a hideable minimal HUD.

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
| Finished | `2026-12-25T02:58:01Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 102 |
| Total wall time | 37m 52s (2272.4 s) |
| Output tokens | 263,358 |
| Prompt tokens | 23,206,625 (91.7% prefix cache hit) |
| Output code | 1 files, 56,343 lines, 1406.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/the-last-dragon-mistral-5-nano/app/index.html
```
