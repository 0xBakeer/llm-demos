# Pelagic

Three original Three.js r180 custom-ShaderMaterial bioluminescent sea creatures authored from scratch inside the unmodified Pelagic underwater exhibition harness: Ember Veil jellyfish, Glasswing giant manta ray, and Ribbon Drake sea dragon.

![Pelagic preview](preview.webp)

## Features

- Ember Veil (jelly.js): procedural custom-ShaderMaterial translucent crystal-ribbed glass jellyfish bell, luminous vermilion/rose oral arms, and sinuous trailing filaments animated in vertex shaders.
- Glasswing (ray.js): procedural celestial giant manta ray with swept wings, cephalic fins, bioluminescent markings, and GPU-driven rolling wingbeats.
- Ribbon Drake (drake.js): procedural Eastern sea dragon and betta hybrid with flowing silk sails, antlers, whiskers, and sinuous spine motion.
- Zero modifications to the shared Three.js r180 underwater exhibition harness; verified across all three species with zero console or WebGL errors.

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
| Finished | `2026-12-25T08:34:00Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 6 |
| Agent steps | 15 |
| Total wall time | 29m 55s (1794.9 s) |
| Output tokens | 341,527 |
| Prompt tokens | 1,515,946 (51.1% prefix cache hit) |
| Output code | 11 files, 83,945 lines, 2098.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/THREE-LICENSE.txt`, `app/drake.js`, `app/drifters.js`, `app/index.html`, `app/jelly.js`, `app/main.js`, `app/ray.js`, `app/sea.js`, `app/three.core.js`, `app/three.js`, `app/wake.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/pelagic-mistral-5-flash/app/index.html
```
