# The Winter Station (Swift + Metal Path Tracer)

A photorealistic 360° diorama built in **Swift + Metal** with hardware ray tracing by Claude Opus 5.6 (zero downloads, zero stock models: every shape, procedural texture, and sound is generated in code).

- **Original post & rendered video:** https://x.com/wikiwayne/status/2135575371462672743
- **Prompt post:** https://x.com/wikiwayne/status/2135575372527997112
- **Author:** Wayne Lowry ([@wikiwayne](https://x.com/wikiwayne) / [@jwaynelowry](https://github.com/jwaynelowry))

> **Note for `0xBakeer/llm-demos`:** This is the real native Swift + Metal solution behind the video rather than a browser WebGL2 port. Feel free to place, adapt, or merge it however best fits the repo.

## Files

- `main.swift`: Complete self-contained Swift + Metal hardware ray-tracing host & Winter Station scene geometry
- `shader.metal`: Complete Metal path-tracing shader (orbit-linked sunset/dusk/aurora lighting, snow, steam, materials)
- `audio_all.py`: Procedural Python audio synthesizer (generates `audio_station.wav`: wind, sleigh bells, chuffing steam, whistle)
- `prompt.txt`: Exact verbatim prompt used to generate this build

## Build & Render (macOS / Apple Silicon)

Requires macOS with Apple Silicon / Metal ray tracing support, Xcode Command Line Tools (`swiftc`), Python 3, and `ffmpeg`.

```bash
# 1. Compile the Swift + Metal renderer
swiftc -Ounchecked -swift-version 5 main.swift -o winter-station

# 2. Render the 360° orbit (360 frames, 1920x1080, 96 spp)
mkdir -p frames/orbit frames/shot
./winter-station --shader shader.metal --w 1920 --h 1080 --spp 96 --total 360 --from 0 --to 359 --resume 1 --out frames/orbit

# 3. Render the close-up push into the hidden railway station (96 frames, 80 spp)
./winter-station --shader shader.metal --w 1920 --h 1080 --spp 80 --shot 1 --total 96 --from 0 --to 95 --resume 1 --out frames/shot

# 4. Generate procedural audio (produces audio_station.wav)
python3 audio_all.py

# 5. Assemble the final 1080p 24fps MP4
ffmpeg -v error -y \
  -framerate 24 -i frames/orbit/f%04d.png \
  -framerate 24 -i frames/shot/f%04d.png \
  -i audio_station.wav \
  -filter_complex "[0]format=yuv444p,settb=1/24[a];[1]format=yuv444p,settb=1/24[b];[a][b]xfade=transition=fade:duration=0.75:offset=14.25,fade=t=out:st=17.45:d=0.8,format=yuv420p[v]" \
  -map "[v]" -map 2:a \
  -c:v libx264 -preset slow -crf 18 -maxrate 11M -bufsize 22M \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 192k -shortest -movflags +faststart \
  winter-station.mp4
```
