# The Skyward Marches

Zero-dependency WebGL2 procedural voxel sky-world built across 7 sequential prompts featuring a terraced ivory capital, alpine citadel, copper port, arched aqueduct, 36 sculpted drifting cloud banks, blue-hour turquoise aurora and shooting stars, guided aerial tour, articulated sky dragon riding, six-gate emissive courier run, illustrated Atlas sky chart with terrain-safe cloud transitions, and hidden under-world cavern.

![The Skyward Marches preview](preview.webp)

## Features

- Multi-kingdom procedural voxel archipelago with sunlit ivory capital, Alpine Citadel, Copper Port, ruined observatory, arched viaduct, 36 sculpted drifting cloud banks, distant horizon crags, and blue-hour turquoise aurora curtains with shooting stars.
- Guided aerial tour plus free flight and an articulated emerald sky dragon mount with scalloped membrane wings, contrasting gold finger bones, curved spade tail, banking flight physics, and boost wakes.
- Six-gate emissive-gold courier run with 48 celebratory streamers, plus a top-down illustrated Atlas sky chart (M) with compass rose, live heading marker, named destinations, terrain-clearance sampling with cloud transitions, and hidden Skyheart cavern discovery.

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
| Finished | `2026-12-25T04:35:55Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 7 |
| Agent steps | 295 |
| Total wall time | 1h 08m (4101.8 s) |
| Output tokens | 539,189 |
| Prompt tokens | 62,933,697 (94.5% prefix cache hit) |
| Output code | 9 files, 4,591 lines, 169.0 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/controls.js`, `app/js/main.js`, `app/js/models.js`, `app/js/render.js`, `app/js/util.js`, `app/js/voxel.js`, `app/js/world.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/skyward-marches-mistral-5-nano/app/index.html
```
