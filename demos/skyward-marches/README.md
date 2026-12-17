# The Skyward Marches

Explore 34 procedural voxel islands with a terraced ivory capital, alpine citadel, copper-domed port, sculpted cloud banks, distant crags, and blue-hour aurora, then fly the eleven-shot 136-second tour, pilot free flight or an articulated dragon, race a six-gate courier, navigate a terrain-safe illustrated Atlas, and discover the hidden Rootstar cavern.

![The Skyward Marches preview](preview.webp)

## Features

- 34 batched island grids with the terraced ivory capital, sprawling alpine citadel, copper-domed green port, arched skybridge, Cloudfall, six distant crag islets, and nine routed flying vessels plus a moored airship.
- Warm sunlit ivory, enriched blue roofs and green terraces, scarlet and golden bridge-approach groves, and 12 cached sculpted cloud banks with sunlit caps, cool pockets, and smooth drift.
- An eleven-shot, 136-second looping tour: Ivory Crown → The Skybridge → The Ivory Stair → Cloudfall → The Hanging Gardens → Highreach Citadel → Crown Beyond Clouds → Westwood Orchards → The Ruined Observatory → Copperhaven → The Atlas Revealed.
- Collision-aware free flight and an optional articulated emerald sky dragon with scalloped membrane wings, banking, lift, diving, boost wakes, and a collision-aware chase camera.
- A six-gate dragon courier with directional guidance, gate flashes, elapsed timing, colored streamers, replay, and keyboard or touch exits.
- A real-layout illustrated Atlas with compass, live position, direct named destinations, 0.5 m terrain-clearance sampling, cancellable cloud passages, and the hidden Rootstar crystal cavern revealed only on discovery.
- Four daylight presets, including blue-hour turquoise aurora curtains and occasional shooting stars behind the silhouettes.
- Exposed-face voxel chunks, cached cloud meshes, vertex ambient occlusion, frustum and distance culling, instanced animation, and adaptive resolution.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Flash (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-flash` |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe CLI |
| Reasoning effort | `max` |
| Finished | `2026-12-17T21:02:41.450Z` |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 7 |
| Output code | 13 files, 4,939 lines, 201.7 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 opening, blue hour and desktop modes; 375x812 touch) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/atlas.js`, `app/js/construction.js`, `app/js/dragon.js`, `app/js/gl.js`, `app/js/main.js`, `app/js/math.js`, `app/js/models.js`, `app/js/near.js`, `app/js/shaders.js`, `app/js/voxel.js`, `app/js/world.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/skyward-marches/app/index.html
```
