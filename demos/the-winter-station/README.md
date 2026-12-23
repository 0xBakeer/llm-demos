# The Winter Station

A 360-degree WebGL2 winter diorama: a pink-sunset mountain village on the front, and a hidden railway hall with a looping steam train behind the peaks.

![The Winter Station preview](preview.webp)

## Features

- Round walnut diorama base with brass trim and an engraved THE WINTER STATION nameplate.
- Front village at pink sunset with cabins, chapel, Christmas tree, pond skaters, pines, and falling snow.
- Hidden back railway hall with a readable clock, vaulted iron ribs, and a looping green steam locomotive.
- Orbit-linked lighting from sunset through blue dusk to a starry night with green aurora.
- Auto-orbit, drag, zoom, camera presets, play/pause, and optional muted-by-default procedural sound.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Grok 4.7` |
| Deployment | `cloud` |
| Provider | SpaceXSI |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Finished | `2026-12-23` |
| Submitted by | [@jwaynelowry](https://github.com/jwaynelowry) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 3 |
| Output code | 9 files, 2,227 lines, 69.0 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/audio.js`, `app/js/geo.js`, `app/js/gl.js`, `app/js/main.js`, `app/js/math.js`, `app/js/shaders.js`, `app/js/world.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/the-winter-station/app/index.html
```
