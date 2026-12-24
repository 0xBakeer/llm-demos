# Ferrofluid Sculptor

Single-pass SDF raymarched WebGL2 magnetic ferrofluid studio with hexagonal Rosensweig cone lattices, bisection-refined steep flanks, smooth-union levitating droplets and liquid orb bridges, thin-film iridescence, dipole flux lines, EM surge shockwaves, and HDR bloom.

![Ferrofluid Sculptor preview](preview.webp)

## Features

- Single-pass SDF raymarched ferrofluid pool inside a brushed-titanium induction dish with bisection-refined steep spike flanks, capillary ripples, and smooth-union levitating droplets.
- Procedural studio environment (overhead softboxes, cyan/gold rim lights, glowing induction coils) with Fresnel metal BRDF, thin-film iridescence, 5-tap AO, separable Gaussian bloom, and ACES tonemapping.
- Interactive magnetic probe, pinnable orbiting N/S magnet orbs with liquid bridges, true dipole flux-line level-set overlay, EM surge shockwave rings, and four switchable field modes and materials.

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
| Finished | `2026-12-24T23:56:42Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 46 |
| Total wall time | 12m 46s (766.2 s) |
| Output tokens | 110,687 |
| Prompt tokens | 4,915,624 (90.3% prefix cache hit) |
| Output code | 6 files, 1,327 lines, 41.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/input.js`, `app/js/main.js`, `app/js/shaders.js`, `app/js/ui.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/ferrofluid-sculptor-mistral-5-nano/app/index.html
```
