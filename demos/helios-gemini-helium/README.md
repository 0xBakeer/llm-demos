# HELIOS

A single-file playable mechanical eclipse instrument set into midnight petrol-blue enamel: 12 continuous cyclic-weave steel iris blades, 180-flute milled champagne-brass grip ring, boiling solar granulation, hairline fire race, 128-filament radial corona with diamond ring, and oil-damped interactive rim scrubbing.

![HELIOS preview](preview.webp)

## Features

- 12 interlocking curved steel iris blades drawn as exact cyclic tiles (continuous weave including blade 12 over blade 1) with directional cast shadows and polished beveled edges.
- Pre-baked pixel-continuous conic brushed metal sheen, 180-flute rounded milled brass grip, intaglio HELIOS engraving, 6 countersunk slotted screws, and 10 o'clock key lighting.
- Full mechanical eclipse cycle: boiling apricot solar granulation contracts to a pinprick, holds a breath, ignites a hairline of fire around the throat collar, and blooms into a 128-filament corona with a 6-spike diamond ring.
- Unwrapped pointer/touch/wheel scrubbing across the ±180° seam with oil-damped coasting, totality catch detent, 14s film hold, and Hide UI (H); runs cleanly over both file:// and HTTP.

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
| Finished | `2026-12-22T18:12:29Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 3 |
| Output code | 1 files, 2,317 lines, 90.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop (2x Retina) and 390x844 mobile) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/helios-gemini-helium/app/index.html
```
