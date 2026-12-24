# Pelagic

Three original Three.js r180 custom-ShaderMaterial bioluminescent sea creatures authored from scratch inside the unmodified Pelagic underwater exhibition harness: Ember Veil jellyfish, Glasswing giant manta ray, and Ribbon Drake sea dragon.

![Pelagic preview](preview.webp)

## Features

- Ember Veil (jelly.js): translucent vermilion-to-rose glass bell with 16 traveling scallops, 44 luminous meridian ribs with veins, champagne-gold rim, 8 ruffled gonad lobes, 7 crinkled coral oral arms, and 112 sinuous filament tentacles driven in vertex shaders.
- Glasswing (ray.js): 7.8-unit wingspan mobuliform manta with curled cephalic fins, eyes, ventral gill slits, curling tapered tail, celestial turquoise-to-sapphire procedural nebula and constellation patterns, and rolling GPU wingbeats.
- Ribbon Drake (drake.js): spine DataTexture-deformed Eastern sea dragon and betta fish hybrid with sculpted horned head, whiskers, pearlescent armor plates, royal-violet/orchid silk sails, and nine-lobe leaf-tail rosette.
- Zero modifications to the shared Three.js r180 underwater exhibition harness; verified across all three species with zero console or WebGL errors.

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
| Finished | `2026-12-24T17:45:26Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 6 |
| Agent steps | 78 |
| Tool calls | 89 |
| Total wall time | 36m 42s (2202.5 s) |
| Output tokens | 313,534 |
| Prompt tokens | 7,864,165 (92.8% prefix cache hit) |
| Peak context | 138,365 tokens |
| Output code | 11 files, 83,708 lines, 2098.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/THREE-LICENSE.txt`, `app/drake.js`, `app/drifters.js`, `app/index.html`, `app/jelly.js`, `app/main.js`, `app/ray.js`, `app/sea.js`, `app/three.core.js`, `app/three.js`, `app/wake.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/pelagic-hy4-1-flash/app/index.html
```
