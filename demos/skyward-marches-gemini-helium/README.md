# The Skyward Marches

Explore a 58-island floating voxel realm built across 7 passes in one continuous session: terraced ivory Highspire Citadel, Bellgate, Cloudspan Viaduct, red-and-brass Frostcrown alpine citadel, copper-domed Verdant Port, split Cloudfall, rolling parallax cloud sea, blue-hour turquoise aurora, 8-shot looping tour, articulated emerald sky dragon ride, 8-gate gold-hoop courier run, navigable inline-SVG Sky Atlas, glowing hanging gardens, and hidden Skyheart Sanctum.

![The Skyward Marches preview](preview.webp)

## Features

- 58 procedural floating islands including Highspire Citadel, Bellgate, The Cloudspan Viaduct, Westmarch Bastion, Port Gale, Ambermeal Isles, Petalfall Orchards, Aetherwatch Observatory, Saffron Keep, a sprawling red-and-brass Frostcrown alpine citadel with watchtower rope bridge, copper-domed Verdant Port with docked airship, Cinderforge Bastion, and distant horizon crags.
- Two-tier parallax rolling cumulus cloud sea with golden sunlit tops, cool shadow pockets, sculpted drifting cloud banks, sea-stack spires poking through, wide split Cloudfall cascade, glowing underside hanging gardens with pendant crystal flowers and fireflies, and the hidden Skyheart Sanctum.
- Art-directed 8-shot looping aerial tour (84s), free flight with smooth terrain avoidance, optional articulated voxel sky dragon (Jadewind) with scalloped wings, banking, dive/boost folding and wakes, plus an optional 8-gate gold-hoop courier run with voxel streamer bursts, directional cue, timer, and replay.
- Navigable inline-SVG Sky Atlas (M) plotting live island silhouettes, compass rose, trade lanes, player heading, and secret-gated Skyheart pin with terrain-aware safe cloud-veil travel; four daylight moods featuring luminous turquoise aurora curtains and shooting stars in blue hour and night.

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
| Finished | `2026-12-22T16:40:21Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 7 |
| Output code | 15 files, 8,078 lines, 303.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop and 375x812 touch) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/atlas.js`, `app/js/camera.js`, `app/js/clouds.js`, `app/js/course.js`, `app/js/dragon.js`, `app/js/engine.js`, `app/js/entities.js`, `app/js/main.js`, `app/js/math.js`, `app/js/palette.js`, `app/js/shaders.js`, `app/js/voxel.js`, `app/js/world.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/skyward-marches-gemini-helium/app/index.html
```
