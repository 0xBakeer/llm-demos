# HELIOS

A monumental twelve-blade machined brass and steel iris diaphragm on midnight petrol-blue enamel with ten-o'clock lighting, procedural Worley-granulation apricot sun, racing hairline of fire, radial corona, rim diamond flare, and 1:1 rim scrubbing across the angle seam.

![HELIOS preview](preview.webp)

## Features

- Twelve overlapping blue-black steel curved iris blades with continuous cyclic overlap, clipped cavity cast shadows, and brushed champagne-brass outer dial lit from ten o'clock.
- Procedural Worley-granulation apricot sun with white-hot limb, restrained halo, racing hairline of fire, radial corona, and diamond flare on totality.
- Direct 1:1 rim scrubbing in both directions across the angle seam with weighty inertial coasting, totality catch detent, auto-resume, Hide UI (H), and offline file:// and HTTP compatibility.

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
| Finished | `2026-12-24T23:14:23Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 91 |
| Total wall time | 18m 30s (1110.2 s) |
| Output tokens | 220,543 |
| Prompt tokens | 19,509,273 (96.8% prefix cache hit) |
| Output code | 1 files, 1,254 lines, 45.0 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720; 390x844) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/helios-mistral-5-nano/app/index.html
```
