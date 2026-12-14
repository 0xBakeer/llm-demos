# Pelagic

Orbit a jellyfish, a manta ray and a ribbon drake. Feed a shoal of lanternfish or switch to night dive to trace glowing plankton through the water.

![Pelagic preview](preview.webp)

## Features

- Drag to orbit, scroll to zoom, and use the arrow keys to switch creatures.
- Click the water to attract the shoal. Press N to stir up bioluminescent plankton at night.
- DeepSeek Flash generated the initial creature modules. A separate integration pass added the environment and controls. Later revisions refined the shaders and rebuilt the drake’s spine and fins.
- The file count and line total include the local, unminified Three.js r180 distribution.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `DeepSeek-V4.1-Flash-1214` |
| Deployment | `cloud` |
| Provider | DeepSeek |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | OpenCode and direct API calls |
| Finished | `2026-12-14` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 9 |
| Output code | 11 files, 83,040 lines, 2068.4 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/THREE-LICENSE.txt`, `app/drake.js`, `app/drifters.js`, `app/index.html`, `app/jelly.js`, `app/main.js`, `app/ray.js`, `app/sea.js`, `app/three.core.js`, `app/three.js`, `app/wake.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/pelagic/app/index.html
```
