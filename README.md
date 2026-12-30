# LLM demos

Explore interactive browser demos built by local and cloud models. Each folder contains the runnable app, its prompt, a preview and the available generation data. Serve the repository over HTTP to run all demos, including those that use JavaScript modules.

The gallery features [Pelagic](https://demos.0xbakeer.com/#demo=pelagic) and shows nine cards per page, newest releases first. Select **Refresh** beside the gallery heading to bypass cached catalog data while keeping your filters and theme. Press `/` to search across the entire catalog, including model names and tags. Previews load as you scroll. Open a card’s details for the prompt and run data.

Use [Compare models](https://demos.0xbakeer.com/#compare) to run two versions of the same prompt independently. You can restart both, copy the shared prompt or open either demo at full size. Copy the comparison URL to share the selected pair. The catalog groups matching prompt files automatically, ignoring line endings and outer whitespace. Check the notes on each run for differences in starting code.

Live gallery: [demos.0xbakeer.com](https://demos.0xbakeer.com/) · Updates on X: [@0xBakeer](https://x.com/0xBakeer)

## Catalog

<!-- CATALOG:START -->

71 demos, 3.30M tokens generated, 70.0 tok/s weighted average on non-shell turns (62.7 tok/s including tool execution), 1,104,466 lines of zero-dependency code.

| Demo | Model | Quant | Hardware | Passes | Wall time | Generated tokens | Avg speed | Code | Files |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [Event Horizon](demos/event-horizon-sandbox/README.md) | `Qwen4-35B-A3B` | `NVFP4` | NVIDIA DGX Spark | 2 | 1h 09m | 260.7k (61.4k out / 199.3k think) | 71.7 tok/s | 2,397 LOC | [app](demos/event-horizon-sandbox/app/index.html), [meta](demos/event-horizon-sandbox/meta.json), [prompt](demos/event-horizon-sandbox/prompt.txt) |
| [Ferrofluid Sculptor](demos/ferrofluid-sculptor/README.md) | `Qwen4-35B-A3B` | `NVFP4` | NVIDIA DGX Spark | 1 | 40m 17s | 146.9k (56.4k out / 90.5k think) | 77.2 tok/s | 1,929 LOC | [app](demos/ferrofluid-sculptor/app/index.html), [meta](demos/ferrofluid-sculptor/meta.json), [prompt](demos/ferrofluid-sculptor/prompt.txt) |
| [Domino Cathedral](demos/domino-cathedral/README.md) | `Qwen4-35B-A3B` | `NVFP4` | NVIDIA DGX Spark | 5 | 3h 08m | 706.1k (149.8k out / 556.3k think) | 73.4 tok/s | 4,481 LOC | [app](demos/domino-cathedral/app/index.html), [meta](demos/domino-cathedral/meta.json), [prompt](demos/domino-cathedral/prompt.txt) |
| [Strata Fracture](demos/strata-fracture/README.md) | `Qwen4-35B-A3B` | `NVFP4` | NVIDIA DGX Spark | 3 | 1h 52m | 440.7k (108.4k out / 332.3k think) | 70.1 tok/s | 3,253 LOC | [app](demos/strata-fracture/app/index.html), [meta](demos/strata-fracture/meta.json), [prompt](demos/strata-fracture/prompt.txt) |
| [Origami Metamorphosis](demos/origami-metamorphosis/README.md) | `Qwen4-35B-A3B` | `NVFP4` | NVIDIA DGX Spark | 3 | 1h 23m | 302.8k (92.6k out / 210.2k think) | 75.7 tok/s | 2,407 LOC | [app](demos/origami-metamorphosis/app/index.html), [meta](demos/origami-metamorphosis/meta.json), [prompt](demos/origami-metamorphosis/prompt.txt) |
| [Inside the Loop — How AI Thinks Twice](demos/inside-the-loop/README.md) | `DeepSeek-V4.1-Flash-1214` | `Cloud API` | Cloud API | 5 | - | - | - | 92,114 LOC | [app](demos/inside-the-loop/app/index.html), [meta](demos/inside-the-loop/meta.json), [prompt](demos/inside-the-loop/prompt.txt) |
| [Pelagic](demos/pelagic/README.md) | `DeepSeek-V4.1-Flash-1214` | `Cloud API` | Cloud API | 9 | - | - | - | 83,040 LOC | [app](demos/pelagic/app/index.html), [meta](demos/pelagic/meta.json), [prompt](demos/pelagic/prompt.txt) |
| [The Last Dragon](demos/the-last-dragon/README.md) | `DeepSeek-V4.1-Flash-1214` | `Cloud API` | Cloud API | 5 | - | - | - | 87,958 LOC | [app](demos/the-last-dragon/app/index.html), [meta](demos/the-last-dragon/meta.json), [prompt](demos/the-last-dragon/prompt.txt) |
| [Lyria 4 Forensic Studio Lab](demos/lyria-4-forensic-lab/README.md) | `Lyria 4` | `Cloud API` | Cloud API | 7 | 3m 04s | - | - | 5,103 LOC | [app](demos/lyria-4-forensic-lab/app/index.html), [meta](demos/lyria-4-forensic-lab/meta.json), [prompt](demos/lyria-4-forensic-lab/prompt.txt) |
| [Decision Models Arena](demos/decision-models-arena/README.md) | `Nemotron 3.5 Decision 8B (BF16 & NVFP4) vs Gemini Decision 1 & 2` | `BF16 & ModelOpt NVFP4/FP8 (Blackwell)` | NVIDIA DGX Spark (GB10, 128 GB Unified) + Cloud API | 1 | - | - | - | 52,511 LOC | [app](demos/decision-models-arena/app/index.html), [meta](demos/decision-models-arena/meta.json), [prompt](demos/decision-models-arena/prompt.txt) |
| [Event Horizon](demos/event-horizon-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 10m 05s | 113.1k | - | 2,075 LOC | [app](demos/event-horizon-flash/app/index.html), [meta](demos/event-horizon-flash/meta.json), [prompt](demos/event-horizon-flash/prompt.txt) |
| [HELIOS](demos/helios/README.md) | `HY4 Flash` | `EXL3 3.56 bpw` | NVIDIA DGX Spark | 4 | - | - | - | 610 LOC | [app](demos/helios/app/index.html), [meta](demos/helios/meta.json), [prompt](demos/helios/prompt.txt) |
| [The Lantern Tide](demos/lantern-tide/README.md) | `Mistral 5 Nano` | `Cloud API` | Cloud API | 5 | 28m 52s | 191.7k | - | 1,887 LOC | [app](demos/lantern-tide/app/index.html), [meta](demos/lantern-tide/meta.json), [prompt](demos/lantern-tide/prompt.txt) |
| [The Lantern Tide](demos/lantern-tide-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 5 | 28m 42s | 221.4k | - | 2,730 LOC | [app](demos/lantern-tide-flash/app/index.html), [meta](demos/lantern-tide-flash/meta.json), [prompt](demos/lantern-tide-flash/prompt.txt) |
| [The Reversible Machine](demos/reversible-machine-deepseek/README.md) | `DeepSeek-V4.1-Flash-1214` | `Cloud API` | Cloud API | 1 | - | - | - | 3,094 LOC | [app](demos/reversible-machine-deepseek/app/index.html), [meta](demos/reversible-machine-deepseek/meta.json), [prompt](demos/reversible-machine-deepseek/prompt.txt) |
| [The Reversible Machine](demos/reversible-machine-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 9m 51s | 206.9k | - | 1,780 LOC | [app](demos/reversible-machine-flash/app/index.html), [meta](demos/reversible-machine-flash/meta.json), [prompt](demos/reversible-machine-flash/prompt.txt) |
| [The Reversible Machine](demos/reversible-machine-nano/README.md) | `Mistral 5 Nano` | `Cloud API` | Cloud API | 1 | 8m 18s | 169.5k | - | 1,928 LOC | [app](demos/reversible-machine-nano/app/index.html), [meta](demos/reversible-machine-nano/meta.json), [prompt](demos/reversible-machine-nano/prompt.txt) |
| [The Skyward Marches](demos/skyward-marches/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 7 | - | - | - | 4,939 LOC | [app](demos/skyward-marches/app/index.html), [meta](demos/skyward-marches/meta.json), [prompt](demos/skyward-marches/prompt.txt) |
| [The Skyward Marches](demos/skyward-marches-muse-glimmer/README.md) | `Muse-Glimmer-1.5-30B` | `NVFP4` | NVIDIA DGX Spark | 7 | 1h 00m | 121.9k (83.6k out / 38.3k think) | 53.9 tok/s | 1,814 LOC | [app](demos/skyward-marches-muse-glimmer/app/index.html), [meta](demos/skyward-marches-muse-glimmer/meta.json), [prompt](demos/skyward-marches-muse-glimmer/prompt.txt) |
| [The Skyward Marches](demos/skyward-marches-mistral-nano/README.md) | `Mistral 5 Nano (NemoChonk-95B-A7B)` | `MXFP4 + EXL3-H2` | NVIDIA DGX Spark | 7 | 1h 45m | 275.0k (138.4k out / 136.7k think) | 62.0 tok/s | 3,602 LOC | [app](demos/skyward-marches-mistral-nano/app/index.html), [meta](demos/skyward-marches-mistral-nano/meta.json), [prompt](demos/skyward-marches-mistral-nano/prompt.txt) |
| [The Skyward Marches](demos/skyward-marches-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 7 | - | - | - | 8,078 LOC | [app](demos/skyward-marches-gemini-helium/app/index.html), [meta](demos/skyward-marches-gemini-helium/meta.json), [prompt](demos/skyward-marches-gemini-helium/prompt.txt) |
| [The Lantern Tide](demos/lantern-tide-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 4 | - | - | - | 5,776 LOC | [app](demos/lantern-tide-gemini-helium/app/index.html), [meta](demos/lantern-tide-gemini-helium/meta.json), [prompt](demos/lantern-tide-gemini-helium/prompt.txt) |
| [The Reversible Machine](demos/reversible-machine-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 1 | - | - | - | 3,913 LOC | [app](demos/reversible-machine-gemini-helium/app/index.html), [meta](demos/reversible-machine-gemini-helium/meta.json), [prompt](demos/reversible-machine-gemini-helium/prompt.txt) |
| [Event Horizon](demos/event-horizon-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 2 | - | - | - | 4,002 LOC | [app](demos/event-horizon-gemini-helium/app/index.html), [meta](demos/event-horizon-gemini-helium/meta.json), [prompt](demos/event-horizon-gemini-helium/prompt.txt) |
| [The Last Dragon](demos/the-last-dragon-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 6 | - | - | - | 6,549 LOC | [app](demos/the-last-dragon-gemini-helium/app/index.html), [meta](demos/the-last-dragon-gemini-helium/meta.json), [prompt](demos/the-last-dragon-gemini-helium/prompt.txt) |
| [HELIOS](demos/helios-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 3 | - | - | - | 2,317 LOC | [app](demos/helios-gemini-helium/app/index.html), [meta](demos/helios-gemini-helium/meta.json), [prompt](demos/helios-gemini-helium/prompt.txt) |
| [Domino Cathedral](demos/domino-cathedral-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 1 | - | - | - | 7,109 LOC | [app](demos/domino-cathedral-gemini-helium/app/index.html), [meta](demos/domino-cathedral-gemini-helium/meta.json), [prompt](demos/domino-cathedral-gemini-helium/prompt.txt) |
| [Ferrofluid Sculptor](demos/ferrofluid-sculptor-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 2 | - | - | - | 3,488 LOC | [app](demos/ferrofluid-sculptor-gemini-helium/app/index.html), [meta](demos/ferrofluid-sculptor-gemini-helium/meta.json), [prompt](demos/ferrofluid-sculptor-gemini-helium/prompt.txt) |
| [Origami Metamorphosis](demos/origami-metamorphosis-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 1 | - | - | - | 3,962 LOC | [app](demos/origami-metamorphosis-gemini-helium/app/index.html), [meta](demos/origami-metamorphosis-gemini-helium/meta.json), [prompt](demos/origami-metamorphosis-gemini-helium/prompt.txt) |
| [Strata Fracture](demos/strata-fracture-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 1 | - | - | - | 6,453 LOC | [app](demos/strata-fracture-gemini-helium/app/index.html), [meta](demos/strata-fracture-gemini-helium/meta.json), [prompt](demos/strata-fracture-gemini-helium/prompt.txt) |
| [Pelagic](demos/pelagic-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 3 | - | - | - | 84,277 LOC | [app](demos/pelagic-gemini-helium/app/index.html), [meta](demos/pelagic-gemini-helium/meta.json), [prompt](demos/pelagic-gemini-helium/prompt.txt) |
| [Inside the Loop — How AI Thinks Twice](demos/inside-the-loop-gemini-helium/README.md) | `Gemini 4 Helium` | `Cloud API` | Cloud API | 4 | - | - | - | 5,690 LOC | [app](demos/inside-the-loop-gemini-helium/app/index.html), [meta](demos/inside-the-loop-gemini-helium/meta.json), [prompt](demos/inside-the-loop-gemini-helium/prompt.txt) |
| [The Illuminated Christmas Tree](demos/illuminated-christmas-tree/README.md) | `Updated HY4 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 1h 53m | 93.2k out | - | 1,772 LOC | [app](demos/illuminated-christmas-tree/app/index.html), [meta](demos/illuminated-christmas-tree/meta.json), [prompt](demos/illuminated-christmas-tree/prompt.txt) |
| [The Reversible Machine](demos/reversible-machine-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 16m 02s | 56.5k out | - | 1,452 LOC | [app](demos/reversible-machine-hy4-1-flash/app/index.html), [meta](demos/reversible-machine-hy4-1-flash/meta.json), [prompt](demos/reversible-machine-hy4-1-flash/prompt.txt) |
| [Pelagic](demos/pelagic-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 6 | 36m 42s | 313.5k out | - | 83,708 LOC | [app](demos/pelagic-hy4-1-flash/app/index.html), [meta](demos/pelagic-hy4-1-flash/meta.json), [prompt](demos/pelagic-hy4-1-flash/prompt.txt) |
| [Event Horizon](demos/event-horizon-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 19m 02s | 74.0k out | - | 1,974 LOC | [app](demos/event-horizon-hy4-1-flash/app/index.html), [meta](demos/event-horizon-hy4-1-flash/meta.json), [prompt](demos/event-horizon-hy4-1-flash/prompt.txt) |
| [HELIOS](demos/helios-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 34m 16s | 102.0k out | - | 1,113 LOC | [app](demos/helios-hy4-1-flash/app/index.html), [meta](demos/helios-hy4-1-flash/meta.json), [prompt](demos/helios-hy4-1-flash/prompt.txt) |
| [Ferrofluid Sculptor](demos/ferrofluid-sculptor-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 25m 52s | 81.8k out | - | 2,226 LOC | [app](demos/ferrofluid-sculptor-hy4-1-flash/app/index.html), [meta](demos/ferrofluid-sculptor-hy4-1-flash/meta.json), [prompt](demos/ferrofluid-sculptor-hy4-1-flash/prompt.txt) |
| [Domino Cathedral](demos/domino-cathedral-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 39m 59s | 152.6k out | - | 4,017 LOC | [app](demos/domino-cathedral-hy4-1-flash/app/index.html), [meta](demos/domino-cathedral-hy4-1-flash/meta.json), [prompt](demos/domino-cathedral-hy4-1-flash/prompt.txt) |
| [The Lantern Tide](demos/lantern-tide-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 1h 21m | 156.2k out | - | 1,947 LOC | [app](demos/lantern-tide-hy4-1-flash/app/index.html), [meta](demos/lantern-tide-hy4-1-flash/meta.json), [prompt](demos/lantern-tide-hy4-1-flash/prompt.txt) |
| [Strata Fracture](demos/strata-fracture-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 56m 27s | 216.9k out | - | 3,651 LOC | [app](demos/strata-fracture-hy4-1-flash/app/index.html), [meta](demos/strata-fracture-hy4-1-flash/meta.json), [prompt](demos/strata-fracture-hy4-1-flash/prompt.txt) |
| [Origami Metamorphosis](demos/origami-metamorphosis-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | 24m 15s | 184.4k out | - | 2,104 LOC | [app](demos/origami-metamorphosis-hy4-1-flash/app/index.html), [meta](demos/origami-metamorphosis-hy4-1-flash/meta.json), [prompt](demos/origami-metamorphosis-hy4-1-flash/prompt.txt) |
| [Inside the Loop — How AI Thinks Twice](demos/inside-the-loop-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 2 | 45m 26s | 185.3k out | - | 35,384 LOC | [app](demos/inside-the-loop-hy4-1-flash/app/index.html), [meta](demos/inside-the-loop-hy4-1-flash/meta.json), [prompt](demos/inside-the-loop-hy4-1-flash/prompt.txt) |
| [The Last Dragon](demos/the-last-dragon-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 2 | 1h 18m | 241.7k out | - | 31,285 LOC | [app](demos/the-last-dragon-hy4-1-flash/app/index.html), [meta](demos/the-last-dragon-hy4-1-flash/meta.json), [prompt](demos/the-last-dragon-hy4-1-flash/prompt.txt) |
| [The Skyward Marches](demos/skyward-marches-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 7 | 2h 01m | 318.6k out | - | 5,122 LOC | [app](demos/skyward-marches-hy4-1-flash/app/index.html), [meta](demos/skyward-marches-hy4-1-flash/meta.json), [prompt](demos/skyward-marches-hy4-1-flash/prompt.txt) |
| [The Reversible Machine](demos/reversible-machine-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 2 | 13m 06s | 265.2k out | - | 2,147 LOC | [app](demos/reversible-machine-mistral-5-nano/app/index.html), [meta](demos/reversible-machine-mistral-5-nano/meta.json), [prompt](demos/reversible-machine-mistral-5-nano/prompt.txt) |
| [HELIOS](demos/helios-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 18m 30s | 220.5k out | - | 1,254 LOC | [app](demos/helios-mistral-5-nano/app/index.html), [meta](demos/helios-mistral-5-nano/meta.json), [prompt](demos/helios-mistral-5-nano/prompt.txt) |
| [Pelagic](demos/pelagic-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 6 | 16m 50s | 282.3k out | - | 82,739 LOC | [app](demos/pelagic-mistral-5-nano/app/index.html), [meta](demos/pelagic-mistral-5-nano/meta.json), [prompt](demos/pelagic-mistral-5-nano/prompt.txt) |
| [Event Horizon](demos/event-horizon-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 9m 39s | 85.4k out | - | 2,101 LOC | [app](demos/event-horizon-mistral-5-nano/app/index.html), [meta](demos/event-horizon-mistral-5-nano/meta.json), [prompt](demos/event-horizon-mistral-5-nano/prompt.txt) |
| [Ferrofluid Sculptor](demos/ferrofluid-sculptor-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 12m 46s | 110.7k out | - | 1,327 LOC | [app](demos/ferrofluid-sculptor-mistral-5-nano/app/index.html), [meta](demos/ferrofluid-sculptor-mistral-5-nano/meta.json), [prompt](demos/ferrofluid-sculptor-mistral-5-nano/prompt.txt) |
| [Domino Cathedral](demos/domino-cathedral-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 21m 19s | 315.1k out | - | 4,856 LOC | [app](demos/domino-cathedral-mistral-5-nano/app/index.html), [meta](demos/domino-cathedral-mistral-5-nano/meta.json), [prompt](demos/domino-cathedral-mistral-5-nano/prompt.txt) |
| [Strata Fracture](demos/strata-fracture-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 23m 48s | 253.3k out | - | 2,851 LOC | [app](demos/strata-fracture-mistral-5-nano/app/index.html), [meta](demos/strata-fracture-mistral-5-nano/meta.json), [prompt](demos/strata-fracture-mistral-5-nano/prompt.txt) |
| [Origami Metamorphosis](demos/origami-metamorphosis-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 23m 28s | 238.0k out | - | 2,399 LOC | [app](demos/origami-metamorphosis-mistral-5-nano/app/index.html), [meta](demos/origami-metamorphosis-mistral-5-nano/meta.json), [prompt](demos/origami-metamorphosis-mistral-5-nano/prompt.txt) |
| [The Lantern Tide](demos/lantern-tide-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 29m 36s | 219.6k out | - | 1,905 LOC | [app](demos/lantern-tide-mistral-5-nano/app/index.html), [meta](demos/lantern-tide-mistral-5-nano/meta.json), [prompt](demos/lantern-tide-mistral-5-nano/prompt.txt) |
| [The Illuminated Christmas Tree](demos/illuminated-christmas-tree-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 1 | 37m 50s | 234.0k out | - | 1,704 LOC | [app](demos/illuminated-christmas-tree-mistral-5-nano/app/index.html), [meta](demos/illuminated-christmas-tree-mistral-5-nano/meta.json), [prompt](demos/illuminated-christmas-tree-mistral-5-nano/prompt.txt) |
| [The Last Dragon](demos/the-last-dragon-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 2 | 37m 52s | 263.4k out | - | 56,343 LOC | [app](demos/the-last-dragon-mistral-5-nano/app/index.html), [meta](demos/the-last-dragon-mistral-5-nano/meta.json), [prompt](demos/the-last-dragon-mistral-5-nano/prompt.txt) |
| [Inside the Loop — How AI Thinks Twice](demos/inside-the-loop-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 2 | 26m 40s | 260.9k out | - | 60,781 LOC | [app](demos/inside-the-loop-mistral-5-nano/app/index.html), [meta](demos/inside-the-loop-mistral-5-nano/meta.json), [prompt](demos/inside-the-loop-mistral-5-nano/prompt.txt) |
| [The Skyward Marches](demos/skyward-marches-mistral-5-nano/README.md) | `Mistral 5 Nano (Preview)` | `Cloud API` | Cloud API | 7 | 1h 08m | 539.2k out | - | 4,591 LOC | [app](demos/skyward-marches-mistral-5-nano/app/index.html), [meta](demos/skyward-marches-mistral-5-nano/meta.json), [prompt](demos/skyward-marches-mistral-5-nano/prompt.txt) |
| [HELIOS](demos/helios-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 31m 38s | 235.5k out | - | 1,680 LOC | [app](demos/helios-mistral-5-flash/app/index.html), [meta](demos/helios-mistral-5-flash/meta.json), [prompt](demos/helios-mistral-5-flash/prompt.txt) |
| [Pelagic](demos/pelagic-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 6 | 29m 55s | 341.5k out | - | 83,945 LOC | [app](demos/pelagic-mistral-5-flash/app/index.html), [meta](demos/pelagic-mistral-5-flash/meta.json), [prompt](demos/pelagic-mistral-5-flash/prompt.txt) |
| [Ferrofluid Sculptor](demos/ferrofluid-sculptor-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 36m 44s | 325.5k out | - | 4,120 LOC | [app](demos/ferrofluid-sculptor-mistral-5-flash/app/index.html), [meta](demos/ferrofluid-sculptor-mistral-5-flash/meta.json), [prompt](demos/ferrofluid-sculptor-mistral-5-flash/prompt.txt) |
| [Domino Cathedral](demos/domino-cathedral-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 37m 16s | 333.7k out | - | 4,468 LOC | [app](demos/domino-cathedral-mistral-5-flash/app/index.html), [meta](demos/domino-cathedral-mistral-5-flash/meta.json), [prompt](demos/domino-cathedral-mistral-5-flash/prompt.txt) |
| [Strata Fracture](demos/strata-fracture-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 1h 17m | 418.7k out | - | 7,287 LOC | [app](demos/strata-fracture-mistral-5-flash/app/index.html), [meta](demos/strata-fracture-mistral-5-flash/meta.json), [prompt](demos/strata-fracture-mistral-5-flash/prompt.txt) |
| [Origami Metamorphosis](demos/origami-metamorphosis-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 1 | 53m 17s | 319.3k out | - | 4,462 LOC | [app](demos/origami-metamorphosis-mistral-5-flash/app/index.html), [meta](demos/origami-metamorphosis-mistral-5-flash/meta.json), [prompt](demos/origami-metamorphosis-mistral-5-flash/prompt.txt) |
| [The Illuminated Christmas Tree](demos/illuminated-christmas-tree-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 2 | 1h 34m | 365.6k out | - | 4,037 LOC | [app](demos/illuminated-christmas-tree-mistral-5-flash/app/index.html), [meta](demos/illuminated-christmas-tree-mistral-5-flash/meta.json), [prompt](demos/illuminated-christmas-tree-mistral-5-flash/prompt.txt) |
| [The Last Dragon](demos/the-last-dragon-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 2 | 1h 11m | 373.7k out | - | 26,285 LOC | [app](demos/the-last-dragon-mistral-5-flash/app/index.html), [meta](demos/the-last-dragon-mistral-5-flash/meta.json), [prompt](demos/the-last-dragon-mistral-5-flash/prompt.txt) |
| [Inside the Loop — How AI Thinks Twice](demos/inside-the-loop-mistral-5-flash/README.md) | `Mistral 5 Flash (Preview)` | `Cloud API` | Cloud API | 2 | 1h 20m | 377.6k out | - | 58,738 LOC | [app](demos/inside-the-loop-mistral-5-flash/app/index.html), [meta](demos/inside-the-loop-mistral-5-flash/meta.json), [prompt](demos/inside-the-loop-mistral-5-flash/prompt.txt) |
| [Through the Glass — One Ball, Two Worlds](demos/through-the-glass-astra/README.md) | `Astra 6.3` | `Cloud API` | Cloud API | 1 | 24m 21s | 45.1k (37.8k out / 7.3k think) | - | 1,847 LOC | [app](demos/through-the-glass-astra/app/index.html), [meta](demos/through-the-glass-astra/meta.json), [prompt](demos/through-the-glass-astra/prompt.txt) |
| [Two Shadows](demos/two-shadows-astra/README.md) | `Astra 6.3` | `Cloud API` | Cloud API | 1 | 20m 18s | 44.5k (32.6k out / 11.9k think) | - | 1,710 LOC | [app](demos/two-shadows-astra/app/index.html), [meta](demos/two-shadows-astra/meta.json), [prompt](demos/two-shadows-astra/prompt.txt) |
| [One Thread](demos/one-thread-astra/README.md) | `Astra 6.3` | `Cloud API` | Cloud API | 2 | 30m 14s | 58.4k (46.4k out / 12.0k think) | - | 1,964 LOC | [app](demos/one-thread-astra/app/index.html), [meta](demos/one-thread-astra/meta.json), [prompt](demos/one-thread-astra/prompt.txt) |
| [Two Shadows](demos/two-shadows-hy4-1-flash/README.md) | `HY4.1 Flash` | `Cloud API` | Cloud API | 1 | - | - | - | 1,904 LOC | [app](demos/two-shadows-hy4-1-flash/app/index.html), [meta](demos/two-shadows-hy4-1-flash/meta.json), [prompt](demos/two-shadows-hy4-1-flash/prompt.txt) |

<!-- CATALOG:END -->

## Repository layout

Every demo is self-contained inside `demos/<slug>/` so adding new runs never breaks existing pages or mixes app files with metadata.

```text
llm-demos/
├── .nojekyll                  # disables Jekyll on GitHub Pages
├── LICENSE
├── AGENTS.md                  # repo rules and validation commands for coding agents
├── CONTRIBUTING.md            # submission criteria for human and agent pull requests
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/validate-pr.yml
├── index.html                 # static gallery home page and live stage viewer
├── assets/
│   ├── styles.css
│   ├── pelagic.js             # preview using the original modules in demos/pelagic/app/
│   ├── pelagic.webp           # still frame for startup and browsers without WebGL 2
│   └── app.js                 # loads demos/manifest.json dynamically
├── demos/
│   ├── manifest.json          # generated index consumed by index.html
│   └── <slug>/
│       ├── app/               # untouched runnable HTML, CSS, and ES module JS
│       │   └── index.html
│       ├── meta.json          # single source of truth for model, hardware, and run metrics
│       ├── prompt.txt         # verbatim prompt sent to the model
│       ├── preview.webp       # 1280x720 WebP thumbnail
│       └── README.md          # generated spec sheet with full pass breakdown
├── schema/
│   └── demo-meta.schema.json
└── scripts/
    ├── build_catalog.py       # validates meta.json and rebuilds manifest and READMEs
    ├── validate_submission.py # static, security, schema, and headless Chrome checks
    └── import_opencode_demo.py
```

Keeping runnable assets under `app/` prevents filename collisions if a generated demo creates its own `README.md` or `assets/` directory. Relative links (`./demos/...`, `./assets/...`) let the gallery work on GitHub Pages or `localhost` without path rewrites.

## Measuring speed and tokens

Numbers come directly from the agent JSONL session logs rather than estimates. Each step records millisecond timestamps along with prompt cache reads, output tokens, and thinking tokens.

Two throughput numbers appear for every demo. Non-shell turn speed divides output plus reasoning tokens by the total duration of turns that ran no local shell commands. All-turns speed divides generated tokens by total active turn time, which includes local shell commands and headless Chrome verification scripts.

## Run locally

Start any static HTTP server from the repository root:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080/` for the gallery home page, or jump straight to a single demo such as `http://localhost:8080/demos/event-horizon-sandbox/app/index.html`.

## Deploy to GitHub Pages

1. Push the repository to GitHub.
2. Open Settings, then Pages, and choose Deploy from a branch.
3. Select `main` and the `/ (root)` directory, then save.

The empty `.nojekyll` file tells GitHub Pages to serve every directory and asset verbatim with no build workflow required.

## Add a new demo

For runs captured with `opencode` JSONL logs, import a finished project in one command:

```bash
python3 scripts/import_opencode_demo.py \
  --slug my-new-demo \
  --title "My New Demo" \
  --summary "One-sentence description of what the demo does." \
  --src-app /path/to/generated/project \
  --preview /path/to/screenshot.png \
  --prompt /path/to/prompt.txt \
  --logs /path/to/logs/my-new-demo*.jsonl \
  --model-name "Qwen4-35B-A3B" \
  --quant "NVFP4" \
  --hardware "NVIDIA DGX Spark"
```

You can also create a folder under `demos/<slug>/` with `app/index.html` and a `meta.json` matching `schema/demo-meta.schema.json` (plus `preview.webp` and `prompt.txt`), then rebuild the index:

```bash
python3 scripts/build_catalog.py --sync-code
python3 scripts/validate_submission.py demos/<slug> --check-catalog --browser
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for full acceptance criteria and [AGENTS.md](AGENTS.md) if you are using a coding agent to prepare a pull request. Released under the [MIT License](LICENSE).
