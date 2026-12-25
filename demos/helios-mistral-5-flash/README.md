# HELIOS

Single-file zero-dependency Canvas 2D mechanical eclipse instrument built from scratch with midnight petrol enamel, engraved blue-black bezel with six slotted screws, rotating knurled champagne-brass rim, 12 provably-tiling lune iris blades, boiling solar core, racing rim fire, radial totality corona with a 10 o'clock diamond flare, and tactile inertial drag scrubbing.

![HELIOS preview](preview.webp)

## Features

- Twelve curved lune iris blades that provably tile the aperture continuously (including last-over-first overlap) beneath a rotating knurled champagne-brass rim and fixed engraved blue-black bezel.
- Single continuous master phase driving iris closure, boiling apricot sun, racing hairline fire, radial totality corona, and a ten-o'clock diamond flare within the opening eight seconds.
- Bidirectional pointer and touch drag with weighted coasting, a gentle detent at totality, automatic idle resume after 5 seconds, H-key overlay hide, and full offline file:// compatibility.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Flash (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-flash` |
| Quantization | `Cloud API` |
| Context window | 1,048,576 tokens |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe CLI |
| Reasoning effort | `max` |
| Finished | `2026-12-25T08:02:26Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 105 |
| Total wall time | 31m 38s (1897.6 s) |
| Output tokens | 235,489 |
| Prompt tokens | 21,188,598 (90.2% prefix cache hit) |
| Output code | 1 files, 1,680 lines, 53.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/helios-mistral-5-flash/app/index.html
```
