# HELIOS

A monumental brass iris diaphragm set in midnight petrol-blue enamel. Twelve swept blades close over an incandescent apricot sun, a hairline of fire races around the rim and a delicate corona blossoms at totality. Drag the machined rim in either direction to scrub the entire eclipse, or let it run its slow repeating cycle.

![HELIOS preview](preview.webp)

## Features

- Twelve curved, overlapping blades with swept seams, polished lips, contact shadows and a continuous cyclic overlap including the last blade over the first.
- A single master phase drives ring rotation, blade pivot, aperture, fire and corona, so every part of the eclipse is scrubbable and reversible in either direction.
- At totality a hairline of fire races around the rim, a delicate radial corona traces the closed iris and one diamond of light flares on the bezel.
- Cached enamel, knurl, scale and machining textures with directional champagne-brass lighting, sliding reflections and a boiling apricot sun.
- Works identically from file:// and static HTTP; drag the rim, coast with weight, catch at totality, or press H to hide the overlay.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `HY4 Flash` |
| Deployment | `local` |
| Provider | TandemLLM |
| Quantization | `EXL3 3.56 bpw` |
| Hardware | NVIDIA DGX Spark (GB10, 128 GB Unified) |
| Inference engine | TandemLLM |
| Agent harness | OpenCode |
| Finished | `2026-12-17` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 4 |
| Output code | 1 files, 610 lines, 23.5 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/helios/app/index.html
```
