# HELIOS

A monumental twelve-blade machined brass and steel iris diaphragm set in midnight petrol-blue enamel. Twelve cyclically interlocking curved blades close over a boiling apricot sun until a hairline of fire, radial corona, and diamond flare bloom at totality.

![HELIOS preview](preview.webp)

## Features

- Twelve cyclically tiled curved iris blades with satin machining grain, polished chamfered leading edges, and narrow cast shadows with continuous overlap around all 12 seams.
- Rotating champagne-brass dial with knurled grip, engraved scale, countersunk slotted screws, incised HELIOS lettering, and fixed ten-o'clock directional reflections.
- Procedural boiling apricot sun with white-hot limb, restrained halo, racing hairline of fire, radial corona, and rim diamond flare at totality.
- Direct 1:1 rim dragging across the angle seam with inertial coasting, totality detent, automatic cycle resumption, Hide UI (H), and full offline file:// and HTTP compatibility.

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
| Finished | `2026-12-24T17:54:06Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 108 |
| Tool calls | 111 |
| Total wall time | 34m 16s (2055.9 s) |
| Output tokens | 102,044 |
| Prompt tokens | 10,764,449 (94.7% prefix cache hit) |
| Peak context | 138,687 tokens |
| Output code | 1 files, 1,113 lines, 43.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720; 390x844) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/helios-hy4-1-flash/app/index.html
```
