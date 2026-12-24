# The Lantern Tide

A colossal humpback whale built from ~7,700 instanced glowing paper lanterns breaches over a blue-hour flooded canal with planar water reflections, stone arch, tiled roofs, skiff, exhaling lantern fountain, and tactile sweep-to-part and tap-to-launch interactions.

![The Lantern Tide preview](preview.webp)

## Features

- ~7,700 instanced ribbed paper lanterns with warm cores, dark caps, and pendulum sway form a 3D humpback whale with dark eye socket, pleated throat, sweeping pectoral fin, and beating notched flukes.
- Compressed planar water reflection broken into sliding amber ribbons over wave normals, framed by dark tiled roofs, lit windows, a stone arch, and a tiny figure in a skiff.
- Press and sweep through the whale to part lanterns into a swirling current that heals in a head-to-tail warm ripple; tap the canal to send a fresh stream of lanterns rising to join the body.
- Periodic exhaling lantern fountain, a quiet rising-lantern surprise for patient viewers, minimal fading typography, and H-to-hide filming mode.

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
| Finished | `2026-12-24T18:41:34Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 249 |
| Tool calls | 251 |
| Total wall time | 1h 21m (4903.6 s) |
| Output tokens | 156,223 |
| Prompt tokens | 37,817,242 (97.6% prefix cache hit) |
| Peak context | 218,210 tokens |
| Output code | 5 files, 1,947 lines, 70.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720; 390x844) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/geometry.js`, `app/index.html`, `app/main.js`, `app/math.js`, `app/shaders.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/lantern-tide-hy4-1-flash/app/index.html
```
