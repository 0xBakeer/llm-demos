# The Skyward Marches

A vast zero-dependency WebGL2 floating voxel kingdom built across 7 passes in one continuous session: warm-ivory capital with cobalt spires, arched sky viaduct, split Cloudfall cascade, glowing underside hanging gardens, red-and-brass Cloudspire Citadel, copper-domed Verdant Port, rolling cumulus cloud sea, blue-hour turquoise aurora, aerial tour, articulated sky dragon ride, 9-gate gold-hoop courier run, and navigable illustrated Sky Chart.

![The Skyward Marches preview](preview.webp)

## Features

- Monumental warm-ivory capital with deep cobalt tiled spires, pennants, gatehouses, bustling town, autumn foliage by the viaduct approach, sweeping arched viaduct, Cloudfall split cascade, and glowing crystal underside hanging gardens.
- Dozens of floating islands at multiple altitudes including the red-and-brass Cloudspire Citadel with rope bridge, copper-domed Verdant Port with docked airship, alpine peaks, orchards, windmills, ruined observatory, and hidden underworld cavern.
- Art-directed looping aerial tour, free flight, optional articulated voxel sky dragon ride (G) with scalloped wings and boost wakes, and an optional 9-hoop gold-ring courier run (R) with voxel streamer celebration.
- Navigable illustrated Sky Chart (M / L, keys 1–9) with live heading, compass, and terrain-safe cloud-veil travel, sculpted sun-edged cumulus sea, blue-hour turquoise aurora and shooting stars, and full desktop/mobile touch support.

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
| Finished | `2026-12-24T20:03:51Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 7 |
| Agent steps | 508 |
| Tool calls | 510 |
| Total wall time | 2h 01m (7310.1 s) |
| Output tokens | 318,613 |
| Prompt tokens | 144,484,817 (98.3% prefix cache hit) |
| Peak context | 466,103 tokens |
| Output code | 10 files, 5,122 lines, 231.8 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720; 375x812) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/atlas.js`, `app/courier.js`, `app/dragon.js`, `app/index.html`, `app/main.js`, `app/palette.js`, `app/render.js`, `app/scene.js`, `app/voxel.js`, `app/world.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/skyward-marches-hy4-1-flash/app/index.html
```
