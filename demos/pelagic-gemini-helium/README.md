# Pelagic

Three original Three.js r180 custom-ShaderMaterial bioluminescent sea creatures built from scratch inside the Pelagic underwater exhibition harness: Ember Veil jellyfish (9 draw calls, 76k tris), Glasswing giant manta ray (9 draw calls, 48k tris), and Ribbon Drake sea dragon (8 draw calls, 31k tris).

![Pelagic preview](preview.webp)

## Features

- Ember Veil (jelly.js): 9 draw calls, 76,256 triangles, 2,500 additive points — translucent vermilion/tangerine/rose glass bell with 32 meridian ribs, 16-lappet scalloped rim, 4-lobed clover gonads, 6 crinkled coral silk oral arms, and 96 synchronized filaments.
- Glasswing (ray.js): 9 draw calls, 47,640 triangles, 1,400 constellation points — 7.8-unit wingspan mobuliform manta with stained-glass celestial lapis/turquoise/ice-mint dorsal patterns, pearly ventral gill slits, cephalic paddles, and curling whip tail.
- Ribbon Drake (drake.js): 8 draw calls, 30,954 triangles, 764 stardust points — twist-free sinuous Eastern sea dragon with imbricated pearlescent scales, sculpted horned head with whiskers & amber slit eyes, and royal-violet/orchid betta silk sails.
- Zero modifications to the shared Three.js r180 underwater exhibition harness; all GPU vertex shader animations run with zero per-frame geometry rebuilds.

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
| Finished | `2026-12-22T19:19:27Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 3 |
| Output code | 11 files, 84,277 lines, 2128.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/THREE-LICENSE.txt`, `app/drake.js`, `app/drifters.js`, `app/index.html`, `app/jelly.js`, `app/main.js`, `app/ray.js`, `app/sea.js`, `app/three.core.js`, `app/three.js`, `app/wake.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/pelagic-gemini-helium/app/index.html
```
