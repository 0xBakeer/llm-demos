(() => {
  "use strict";

  const COL = {
    bg: "#0b0d13",
    grid: "#1a1f2b",
    text: "#f2f5fa",
    muted: "#8f98ab",
    dim: "#555e72",
    emerald: "#2ee59d",
    amber: "#ff8a3d",
    coral: "#ff4d5e",
    cyan: "#38bdf8",
    gold: "#f5c451",
  };
  const MONO = '"SF Mono", "JetBrains Mono", "Menlo", monospace';
  const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif';

  const mainCanvas = document.getElementById("mainCanvas");
  const mctx = mainCanvas.getContext("2d");
  const eqCanvas = document.getElementById("eqCanvas");
  const eqctx = eqCanvas.getContext("2d");
  const fftTooltip = document.getElementById("fftTooltip");

  const trackGrid = document.getElementById("trackGrid");
  const btnPlay = document.getElementById("btnPlay");
  const playIcon = document.getElementById("playIcon");
  const playLabel = document.getElementById("playLabel");
  const timeReadout = document.getElementById("timeReadout");
  const volSlider = document.getElementById("volSlider");
  const statusLed = document.getElementById("statusLed");
  const lyricLine = document.getElementById("lyricLine");
  const lyricSub = document.getElementById("lyricSub");
  const blueprintBox = document.getElementById("blueprintBox");
  const promptBox = document.getElementById("promptBox");
  const qaBox = document.getElementById("qaBox");
  const verdictPill = document.getElementById("verdictPill");
  const metricPill = document.getElementById("metricPill");
  const statLat = document.getElementById("statLat");
  const statCost = document.getElementById("statCost");
  const scopeMeta = document.getElementById("scopeMeta");

  let DATA = null;
  let activeTrackId = "02_inpaint";
  let activeView = "diff"; // "diff" | "seed" | "fft"
  let currentTime = 24.2;
  let isPlaying = false;
  let isDragging = false;
  let fftHoverX = null;

  // Web Audio synchronized multi-track engine
  let audioCtx = null;
  let masterGain = null;
  let analyser = null;
  let freqBins = null;
  const decodedCache = new Map();
  const loadingPromises = new Map();
  let activeNode = null;
  let activeGain = null;
  let playAnchorCtxTime = 0;
  let playAnchorOffset = 0;
  let switchToken = 0;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function hexAlpha(hex, a) {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function getTrack(id) {
    return DATA.tracks.find((tr) => tr.id === id) || DATA.tracks[1];
  }

  function formatTime(sec) {
    const s = Math.max(0, sec);
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = (s % 60).toFixed(1).padStart(4, "0");
    return `${mm}:${ss}`;
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = parseFloat(volSlider.value);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      freqBins = new Uint8Array(analyser.frequencyBinCount);
      masterGain.connect(analyser);
      analyser.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  async function loadBuffer(trackId) {
    if (decodedCache.has(trackId)) return decodedCache.get(trackId);
    if (loadingPromises.has(trackId)) return loadingPromises.get(trackId);
    ensureAudioContext();
    const tr = getTrack(trackId);
    const p = fetch(tr.file)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${tr.file}`);
        return res.arrayBuffer();
      })
      .then((arr) => audioCtx.decodeAudioData(arr))
      .then((buf) => {
        decodedCache.set(trackId, buf);
        loadingPromises.delete(trackId);
        return buf;
      })
      .catch((err) => {
        loadingPromises.delete(trackId);
        throw err;
      });
    loadingPromises.set(trackId, p);
    return p;
  }

  function preloadCoreTracks() {
    ["01_base", "02_inpaint", "02_diff", "04_japanese", "03b_cello"].forEach((id) => {
      if (!decodedCache.has(id) && !loadingPromises.has(id)) {
        loadBuffer(id).catch(() => {});
      }
    });
  }

  function stopCurrentNode(fadeSec = 0.03) {
    if (!activeNode || !audioCtx) return;
    const oldNode = activeNode;
    const oldGain = activeGain;
    activeNode = null;
    activeGain = null;
    try {
      const now = audioCtx.currentTime;
      if (oldGain) {
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(oldGain.gain.value, now);
        oldGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      }
      oldNode.stop(now + fadeSec + 0.01);
    } catch (_) {
      // Ignore already-stopped nodes
    }
  }

  function getPlayheadTime() {
    if (!isPlaying || !audioCtx) return currentTime;
    const tr = getTrack(activeTrackId);
    const elapsed = audioCtx.currentTime - playAnchorCtxTime;
    const raw = playAnchorOffset + elapsed;
    if (raw >= tr.duration) {
      return raw % tr.duration;
    }
    return clamp(raw, 0, tr.duration);
  }

  async function startPlayback(offsetSec, trackId = activeTrackId) {
    const token = ++switchToken;
    ensureAudioContext();
    preloadCoreTracks();
    playLabel.textContent = "LOAD…";
    let buf;
    try {
      buf = await loadBuffer(trackId);
    } catch (_) {
      playLabel.textContent = "PLAY";
      return;
    }
    if (token !== switchToken) return;

    const dur = buf.duration || getTrack(trackId).duration;
    const clampedOffset = ((offsetSec % dur) + dur) % dur;
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const g = audioCtx.createGain();
    const now = audioCtx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(1.0, now + 0.03);

    src.connect(g);
    g.connect(masterGain);

    stopCurrentNode(0.03);
    src.start(now, clampedOffset);

    activeNode = src;
    activeGain = g;
    playAnchorCtxTime = now;
    playAnchorOffset = clampedOffset;
    currentTime = clampedOffset;
    isPlaying = true;
    updatePlayButton();
  }

  function pausePlayback() {
    if (!isPlaying) return;
    currentTime = getPlayheadTime();
    stopCurrentNode(0.025);
    isPlaying = false;
    updatePlayButton();
  }

  function updatePlayButton() {
    btnPlay.classList.toggle("playing", isPlaying);
    playIcon.textContent = isPlaying ? "❚❚" : "▶";
    playLabel.textContent = isPlaying ? "PAUSE" : "PLAY";
  }

  function selectTrack(trackId, opts = {}) {
    const prevTrack = getTrack(activeTrackId);
    const nextTrack = getTrack(trackId);
    const livePos = isPlaying ? getPlayheadTime() : currentTime;

    activeTrackId = nextTrack.id;
    let targetOffset = opts.seekTo !== undefined ? opts.seekTo : livePos;

    // Switching to/from the 8-second Python seed clamps smoothly into 0..8s
    if (nextTrack.id === "00_seed") {
      targetOffset = opts.seekTo !== undefined ? opts.seekTo : (livePos % 8.0);
      if (opts.autoView !== false) setView("seed");
    } else if (prevTrack.id === "00_seed" && activeView === "seed" && opts.autoView !== false) {
      setView("diff");
    }
    targetOffset = clamp(targetOffset, 0, Math.max(0.01, nextTrack.duration - 0.05));
    currentTime = targetOffset;

    renderTrackButtons();
    updateInspector();

    if (opts.play || isPlaying) {
      startPlayback(targetOffset, activeTrackId);
    }
  }

  function setView(viewName) {
    activeView = viewName;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    fftTooltip.hidden = true;
    if (viewName === "diff") {
      scopeMeta.innerHTML =
        'chunk_mask: <span class="c-emerald">COPY 0:00–0:24.2</span> · ' +
        '<span class="c-amber">EDIT 0:24.2–0:44.0</span> · ' +
        '<span class="c-emerald">COPY 0:44–1:00</span> · <strong>r = 0.9967</strong>';
    } else if (viewName === "seed") {
      scopeMeta.innerHTML =
        '8s Python DSP seed: <span class="c-amber">Dm9 → Bbmaj7 → Gm9 → A7</span> · 46 notes · 120 BPM · 0 samples';
    } else {
      scopeMeta.innerHTML =
        'Welch PSD (0–24 kHz): <span class="c-cyan">real 16–20 kHz air</span> · <span class="c-emerald">20.0 kHz master LPF</span> · hover to inspect';
    }
  }

  function renderTrackButtons() {
    trackGrid.innerHTML = "";
    DATA.tracks.forEach((tr) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "track-btn" + (tr.id === activeTrackId ? " active" : "");
      btn.style.setProperty("--active-col", tr.color);
      btn.style.setProperty("--active-bg", hexAlpha(tr.color, 0.13));
      btn.innerHTML =
        `<div class="tb-top">` +
        `<span class="tb-key">${tr.keyNum}</span>` +
        `<span class="tb-verdict">${tr.verdict}</span>` +
        `</div>` +
        `<div class="tb-short">${tr.short}</div>` +
        `<div class="tb-metric">${tr.metric}</div>`;
      btn.addEventListener("click", () => selectTrack(tr.id));
      trackGrid.appendChild(btn);
    });
  }

  function updateInspector() {
    const tr = getTrack(activeTrackId);
    statusLed.style.background = tr.color;
    statusLed.style.boxShadow = `0 0 10px ${tr.color}`;

    blueprintBox.textContent = tr.blueprint;
    promptBox.textContent = tr.prompt;
    qaBox.textContent = tr.qa;
    verdictPill.textContent = `${tr.verdict} · ${tr.badge}`;
    verdictPill.style.color = tr.color;
    verdictPill.style.borderColor = hexAlpha(tr.color, 0.5);
    verdictPill.style.background = hexAlpha(tr.color, 0.13);
    metricPill.textContent = tr.metric;
    statLat.textContent = tr.latency > 0 ? `${tr.latency.toFixed(2)}s` : "0.00s (local)";
    statCost.textContent = tr.cost;
  }

  function updateLyrics(t) {
    const tr = getTrack(activeTrackId);
    if (tr.id === "00_seed") {
      lyricLine.textContent = "Dm9  →  Bbmaj7  →  Gm9  →  A7sus4  →  A7  (8s Python Rhodes seed)";
      lyricLine.style.color = COL.amber;
      lyricSub.textContent = "Synthesized in numpy/scipy (48 kHz stereo WAV, 138 audio tokens on Lyria 4)";
      return;
    }
    const found = tr.lyrics.find((l) => t >= l.s - 0.1 && t <= l.e + 0.15);
    if (found) {
      lyricLine.textContent = `“${found.t}”`;
      lyricLine.style.color = tr.id === "02_diff" ? COL.coral : tr.color;
      if (found.r) {
        lyricSub.textContent = `${found.r}  ·  ${tr.title}`;
      } else if (tr.id === "02_diff") {
        const inMask = t >= 24.2 && t <= 44.0;
        lyricSub.textContent = inMask
          ? "INSIDE EDIT MASK [0:24.2–0:44.0] — Isolated inpainted vocals + brass horn stabs"
          : "INSIDE COPY MASK — Untouched audio nulls to -21.8 dB ghost residual (r = 0.9967)";
      } else {
        lyricSub.textContent = `${tr.title}  ·  ${tr.metric}`;
      }
    } else {
      const zone = t < 7.8 ? "Intro [0:00–0:08]" : t < 24.0 ? "Verse [0:08–0:24]" : t < 44.0 ? "Chorus [0:24–0:44]" : "Outro [0:44–1:00]";
      lyricLine.textContent = `${tr.title}  —  ${zone}`;
      lyricLine.style.color = COL.text;
      lyricSub.textContent = isPlaying
        ? "Press 1–6, D (PCM diff), or G (stem gotcha) to switch tracks live without stopping playback"
        : "Press Play (Space) or click a Quick Test preset above to hear live beat-synced switches";
    }
  }

  /* ── VIEW 1: 3-TRACK ACOUSTIC DIFF & SCRUB SCOPE ── */
  function drawDiffScope(t) {
    const W = mainCanvas.width;
    const H = mainCanvas.height;
    mctx.fillStyle = COL.bg;
    mctx.fillRect(0, 0, W, H);

    const baseTrack = getTrack("01_base");
    const selTrack = getTrack(activeTrackId === "00_seed" ? "02_inpaint" : activeTrackId);
    const gx = 166;
    const gw = W - 190;
    const editX0 = gx + (24.2 / 60) * gw;
    const editX1 = gx + (44.0 / 60) * gw;

    // Shaded COPY / EDIT zones
    mctx.fillStyle = hexAlpha(COL.emerald, 0.045);
    mctx.fillRect(gx, 32, editX0 - gx, H - 58);
    mctx.fillRect(editX1, 32, gx + gw - editX1, H - 58);
    mctx.fillStyle = hexAlpha(COL.amber, 0.095);
    mctx.fillRect(editX0, 32, editX1 - editX0, H - 58);

    // Dashed seam lines
    mctx.save();
    mctx.setLineDash([5, 4]);
    mctx.strokeStyle = COL.amber;
    mctx.lineWidth = 1.6;
    mctx.beginPath();
    mctx.moveTo(editX0, 28);
    mctx.lineTo(editX0, H - 26);
    mctx.moveTo(editX1, 28);
    mctx.lineTo(editX1, H - 26);
    mctx.stroke();
    mctx.restore();

    // Top zone labels
    mctx.font = `700 11px ${MONO}`;
    mctx.textAlign = "center";
    mctx.fillStyle = COL.emerald;
    mctx.fillText("COPY · INTRO + VERSE (99.7%–99.9%)", (gx + editX0) / 2, 20);
    mctx.fillStyle = COL.amber;
    mctx.fillText("EDIT ZONE · CHORUS (0:24.2 – 0:44.0)", (editX0 + editX1) / 2, 20);
    mctx.fillStyle = COL.emerald;
    mctx.fillText("COPY · OUTRO (99.9%)", (editX1 + gx + gw) / 2, 20);
    mctx.textAlign = "left";

    const drawRow = (ry, rh, label, sub, arr, colorFn, isDiff) => {
      mctx.strokeStyle = "#1b202d";
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.moveTo(14, ry + rh);
      mctx.lineTo(W - 14, ry + rh);
      mctx.stroke();

      mctx.font = `700 12px ${MONO}`;
      mctx.fillStyle = isDiff ? COL.amber : COL.text;
      mctx.fillText(label, 18, ry + rh * 0.44);
      mctx.font = `500 11px ${MONO}`;
      mctx.fillStyle = COL.muted;
      mctx.fillText(sub, 18, ry + rh * 0.68);

      const n = arr.length;
      const bw = gw / n;
      const mid = ry + rh * 0.52;
      for (let i = 0; i < n; i++) {
        const sec = (i / n) * 60;
        const v = arr[i];
        mctx.fillStyle = colorFn(sec, v);
        if (isDiff) {
          const bh = Math.max(2, clamp(v / 1.15, 0, 1) * (rh - 22));
          mctx.fillRect(gx + i * bw, ry + rh - 10 - bh, Math.max(2, bw - 1.2), bh);
        } else {
          const bh = Math.max(3, v * (rh * 0.78));
          mctx.fillRect(gx + i * bw, mid - bh / 2, Math.max(2, bw - 1.2), bh);
        }
      }
    };

    const rowTop = 32;
    const rowGap = 4;
    const availH = H - rowTop - 26;
    const r1 = Math.floor(availH * 0.31);
    const r2 = Math.floor(availH * 0.31);
    const r3 = availH - r1 - r2 - rowGap * 2;

    drawRow(
      rowTop, r1,
      "TURN 1 · BASE", "Neo-Soul Reference",
      baseTrack.wave,
      () => (activeTrackId === "01_base" ? COL.emerald : "#7f90aa"),
      false
    );

    drawRow(
      rowTop + r1 + rowGap, r2,
      selTrack.short === "BASE" ? "TURN 2 · INPAINT" : `ACTIVE · ${selTrack.short}`,
      selTrack.short === "BASE" ? "Chorus Inpainted" : selTrack.badge,
      selTrack.short === "BASE" ? getTrack("02_inpaint").wave : selTrack.wave,
      (sec) => {
        if (selTrack.id === "02_inpaint" || selTrack.short === "BASE") {
          return sec >= 24.2 && sec <= 44.0 ? COL.amber : COL.emerald;
        }
        return selTrack.color;
      },
      false
    );

    drawRow(
      rowTop + r1 + r2 + rowGap * 2, r3,
      "|T2 − T1| DIFF", "Gain-matched PCM",
      DATA.diff200,
      (sec, v) => (sec >= 24.2 && sec <= 44.0 ? (v > 0.72 ? COL.coral : COL.amber) : hexAlpha(COL.emerald, 0.85)),
      true
    );

    // Time ticks
    mctx.font = `600 11px ${MONO}`;
    mctx.fillStyle = COL.dim;
    [0, 8, 16, 32, 48, 56].forEach((s) => {
      const sx = gx + (s / 60) * gw;
      mctx.fillText(`0:${String(s).padStart(2, "0")}`, sx - 12, H - 8);
    });
    mctx.fillStyle = COL.amber;
    mctx.fillText("0:24.2", editX0 - 18, H - 8);
    mctx.fillText("0:44.0", editX1 - 18, H - 8);

    // Playhead
    const px = gx + clamp(t / 60, 0, 1) * gw;
    mctx.strokeStyle = "#ffffff";
    mctx.lineWidth = 2.2;
    mctx.beginPath();
    mctx.moveTo(px, 28);
    mctx.lineTo(px, H - 22);
    mctx.stroke();
    mctx.fillStyle = t >= 24.2 && t <= 44.0 ? COL.amber : COL.emerald;
    mctx.beginPath();
    mctx.arc(px, 28, 5, 0, Math.PI * 2);
    mctx.fill();
  }

  /* ── VIEW 2: 8-SECOND PYTHON SEED MIDI PIANO ROLL ── */
  function drawSeedPianoRoll(t) {
    const W = mainCanvas.width;
    const H = mainCanvas.height;
    mctx.fillStyle = COL.bg;
    mctx.fillRect(0, 0, W, H);

    const gx = 74;
    const gy = 42;
    const gw = W - 102;
    const gh = H - 72;
    const seedT = activeTrackId === "00_seed" ? clamp(t, 0, 8) : clamp(t, 0, 8);

    const spans = [
      { t0: 0, t1: 2, label: "BAR 1 · Dm9" },
      { t0: 2, t1: 4, label: "BAR 2 · Bbmaj7" },
      { t0: 4, t1: 6, label: "BAR 3 · Gm9" },
      { t0: 6, t1: 7, label: "A7sus4" },
      { t0: 7, t1: 8, label: "A7" },
    ];
    spans.forEach((sp) => {
      const x0 = gx + (sp.t0 / 8) * gw;
      const x1 = gx + (sp.t1 / 8) * gw;
      const act = seedT >= sp.t0 && seedT < sp.t1;
      if (act) {
        mctx.fillStyle = hexAlpha(COL.amber, 0.09);
        mctx.fillRect(x0, gy, x1 - x0, gh);
      }
      mctx.strokeStyle = "#242a38";
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.moveTo(x0, gy - 22);
      mctx.lineTo(x0, gy + gh);
      mctx.stroke();
      mctx.font = `700 12px ${MONO}`;
      mctx.fillStyle = act ? COL.amber : COL.muted;
      mctx.fillText(sp.label, x0 + 10, gy - 8);
    });

    for (let b = 0; b <= 16; b++) {
      const bx = gx + (b / 16) * gw;
      mctx.strokeStyle = b % 4 === 0 ? "#2a3142" : "#151924";
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.moveTo(bx, gy);
      mctx.lineTo(bx, gy + gh);
      mctx.stroke();
    }

    const minMidi = 33;
    const maxMidi = 75;
    const rowH = gh / (maxMidi - minMidi);
    const labels = [
      [38, "D2"], [45, "A2"], [50, "D3"], [57, "A3"], [62, "D4"], [69, "A4"], [72, "C5"],
    ];
    labels.forEach(([pm, name]) => {
      const ry = gy + (maxMidi - pm) * rowH;
      mctx.strokeStyle = "#171c28";
      mctx.beginPath();
      mctx.moveTo(gx, ry);
      mctx.lineTo(gx + gw, ry);
      mctx.stroke();
      mctx.font = `600 11px ${MONO}`;
      mctx.fillStyle = COL.dim;
      mctx.fillText(name, 22, ry + 4);
    });

    DATA.seed_notes.notes.forEach((n) => {
      const nx = gx + (n.t / 8) * gw;
      const nw = Math.max(8, (n.dur / 8) * gw - 2);
      const ny = gy + (maxMidi - n.midi) * rowH - rowH * 0.45;
      const nh = Math.max(7, rowH * (n.role === "melody" ? 1.3 : 0.95));
      const lit = seedT >= n.t && seedT <= n.t + n.dur;
      const col = n.role === "melody" ? COL.amber : n.role === "bass" ? COL.cyan : COL.emerald;

      mctx.fillStyle = lit ? col : hexAlpha(col, 0.36);
      mctx.fillRect(nx, ny, nw, nh);
      if (lit) {
        mctx.strokeStyle = "#ffffff";
        mctx.lineWidth = 1.2;
        mctx.strokeRect(nx, ny, nw, nh);
      }
    });

    const px = gx + clamp(seedT / 8, 0, 1) * gw;
    mctx.strokeStyle = "#ffffff";
    mctx.lineWidth = 2.2;
    mctx.beginPath();
    mctx.moveTo(px, gy - 20);
    mctx.lineTo(px, gy + gh);
    mctx.stroke();

    mctx.font = `600 11px ${MONO}`;
    mctx.fillStyle = COL.dim;
    for (let s = 0; s <= 8; s++) {
      mctx.fillText(`${s}.0s`, gx + (s / 8) * gw - 10, H - 10);
    }
  }

  /* ── VIEW 3: INTERACTIVE 0-24 kHz WELCH FFT SPECTRUM ── */
  function drawFftView() {
    const W = mainCanvas.width;
    const H = mainCanvas.height;
    mctx.fillStyle = COL.bg;
    mctx.fillRect(0, 0, W, H);

    const px = 72;
    const py = 36;
    const pw = W - 104;
    const ph = H - 86;

    for (let db = 0; db >= -90; db -= 15) {
      const yy = py + ((0 - db) / 90) * ph;
      mctx.strokeStyle = db === -45 ? "#354057" : "#181d28";
      mctx.lineWidth = db === -45 ? 1.3 : 1;
      mctx.beginPath();
      mctx.moveTo(px, yy);
      mctx.lineTo(px + pw, yy);
      mctx.stroke();
      mctx.font = `600 11px ${MONO}`;
      mctx.fillStyle = db === -45 ? COL.amber : COL.dim;
      mctx.textAlign = "right";
      mctx.fillText(`${db} dB`, px - 10, yy + 4);
    }
    mctx.textAlign = "left";

    const x16 = px + (16 / 24) * pw;
    const x20 = px + (20 / 24) * pw;
    mctx.fillStyle = hexAlpha(COL.cyan, 0.07);
    mctx.fillRect(x16, py, x20 - x16, ph);

    mctx.save();
    mctx.setLineDash([5, 4]);
    mctx.strokeStyle = COL.coral;
    mctx.lineWidth = 1.5;
    mctx.beginPath();
    mctx.moveTo(x16, py);
    mctx.lineTo(x16, py + ph);
    mctx.stroke();
    mctx.strokeStyle = COL.emerald;
    mctx.beginPath();
    mctx.moveTo(x20, py);
    mctx.lineTo(x20, py + ph);
    mctx.stroke();
    mctx.restore();

    mctx.font = `700 11px ${MONO}`;
    mctx.fillStyle = COL.coral;
    mctx.fillText("16 kHz (UPSAMPLED CLIFF)", x16 + 6, py + 16);
    mctx.fillStyle = COL.cyan;
    mctx.fillText("TRUE 16–20 kHz AIR", x16 + 6, py + 32);
    mctx.fillStyle = COL.emerald;
    mctx.fillText("20.0 kHz LPF", x20 + 6, py + 16);

    for (let khz = 0; khz <= 24; khz += 4) {
      const xx = px + (khz / 24) * pw;
      mctx.strokeStyle = "#181d28";
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.moveTo(xx, py);
      mctx.lineTo(xx, py + ph);
      mctx.stroke();
      mctx.font = `600 11px ${MONO}`;
      mctx.fillStyle = khz >= 20 ? COL.cyan : COL.muted;
      mctx.textAlign = "center";
      mctx.fillText(`${khz} kHz`, xx, py + ph + 18);
    }
    mctx.textAlign = "left";

    const series = [
      { key: "cello",     label: "Solo Cello", col: "#8591a8", lw: 1.7 },
      { key: "neosoul",   label: "Neo-Soul",   col: COL.emerald, lw: 2.2 },
      { key: "orchestra", label: "Orchestra",  col: COL.gold, lw: 2.8 },
      { key: "ukgarage",  label: "UK Garage",  col: COL.cyan, lw: 2.8 },
    ];

    series.forEach((s) => {
      const bins = DATA.fft[s.key];
      mctx.strokeStyle = s.col;
      mctx.lineWidth = s.lw;
      mctx.beginPath();
      bins.forEach((db, i) => {
        const xx = px + (i / (bins.length - 1)) * pw;
        const yy = py + ((0 - clamp(db, -90, 0)) / 90) * ph;
        if (i === 0) mctx.moveTo(xx, yy);
        else mctx.lineTo(xx, yy);
      });
      mctx.stroke();
    });

    // Legend
    let lx = px;
    series.forEach((s) => {
      mctx.fillStyle = s.col;
      mctx.fillRect(lx, H - 18, 16, 4);
      mctx.font = `700 11.5px ${MONO}`;
      mctx.fillText(s.label, lx + 22, H - 12);
      lx += mctx.measureText(s.label).width + 54;
    });

    // Interactive Hover Crosshair
    if (fftHoverX !== null && fftHoverX >= px && fftHoverX <= px + pw) {
      const frac = (fftHoverX - px) / pw;
      const khz = frac * 24;
      const bin = clamp(Math.round(frac * 119), 0, 119);
      mctx.strokeStyle = "rgba(255,255,255,0.55)";
      mctx.lineWidth = 1.2;
      mctx.beginPath();
      mctx.moveTo(fftHoverX, py);
      mctx.lineTo(fftHoverX, py + ph);
      mctx.stroke();

      fftTooltip.hidden = false;
      fftTooltip.innerHTML =
        `<strong>${khz.toFixed(1)} kHz</strong><br>` +
        series
          .map((s) => `<span style="color:${s.col}">■</span> ${s.label}: ${DATA.fft[s.key][bin].toFixed(1)} dB`)
          .join("<br>");
      const rect = mainCanvas.getBoundingClientRect();
      const screenX = (fftHoverX / W) * rect.width;
      const leftPx = screenX > rect.width * 0.7 ? screenX - 188 : screenX + 14;
      fftTooltip.style.left = `${Math.max(8, leftPx)}px`;
      fftTooltip.style.top = "14px";
    } else {
      fftTooltip.hidden = true;
    }
  }

  /* ── REAL-TIME SPECTRUM BAR ── */
  function drawEq(t) {
    const W = eqCanvas.width;
    const H = eqCanvas.height;
    eqctx.clearRect(0, 0, W, H);
    const tr = getTrack(activeTrackId);
    const bars = 32;
    const bw = W / bars;

    if (isPlaying && analyser && freqBins) {
      analyser.getByteFrequencyData(freqBins);
      for (let i = 0; i < bars; i++) {
        const v = freqBins[Math.min(freqBins.length - 1, Math.floor(i * 2.4))] / 255;
        const bh = Math.max(3, v * (H - 4));
        eqctx.fillStyle = hexAlpha(tr.color, 0.35 + v * 0.65);
        eqctx.fillRect(i * bw + 2, H - bh, bw - 3, bh);
      }
    } else {
      // Subtle static reference shape before audio starts
      const wave = tr.wave;
      for (let i = 0; i < bars; i++) {
        const idx = Math.floor((i / bars) * wave.length);
        const v = (wave[idx] || 0.2) * 0.45;
        const bh = Math.max(3, v * (H - 6));
        eqctx.fillStyle = hexAlpha(tr.color, 0.35);
        eqctx.fillRect(i * bw + 2, H - bh, bw - 3, bh);
      }
    }
  }

  /* ── SCRUBBING & POINTER EVENTS ── */
  function scrubFromClientX(clientX) {
    if (!DATA || activeView === "fft") return;
    const rect = mainCanvas.getBoundingClientRect();
    const cx = ((clientX - rect.left) / rect.width) * mainCanvas.width;
    const gx = activeView === "seed" ? 74 : 166;
    const gw = activeView === "seed" ? mainCanvas.width - 102 : mainCanvas.width - 190;
    const frac = clamp((cx - gx) / gw, 0, 1);
    const dur = activeView === "seed" ? 8.0 : getTrack(activeTrackId).duration;
    const targetSec = frac * dur;

    if (activeView === "seed" && activeTrackId !== "00_seed") {
      selectTrack("00_seed", { seekTo: targetSec, play: isPlaying, autoView: false });
      return;
    }
    currentTime = targetSec;
    if (isPlaying) {
      startPlayback(targetSec, activeTrackId);
    }
  }

  mainCanvas.addEventListener("pointerdown", (e) => {
    if (activeView === "fft") return;
    isDragging = true;
    mainCanvas.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  });

  mainCanvas.addEventListener("pointermove", (e) => {
    const rect = mainCanvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * mainCanvas.width;
    if (activeView === "fft") {
      fftHoverX = cx;
      return;
    }
    if (isDragging) scrubFromClientX(e.clientX);
  });

  mainCanvas.addEventListener("pointerup", () => {
    isDragging = false;
  });

  mainCanvas.addEventListener("pointerleave", () => {
    isDragging = false;
    fftHoverX = null;
    fftTooltip.hidden = true;
  });

  /* ── CONTROLS & PRESETS ── */
  btnPlay.addEventListener("click", () => {
    if (isPlaying) pausePlayback();
    else startPlayback(currentTime, activeTrackId);
  });

  volSlider.addEventListener("input", () => {
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(parseFloat(volSlider.value), audioCtx.currentTime, 0.02);
    }
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.preset;
      if (p === "seam") {
        setView("diff");
        selectTrack("02_inpaint", { seekTo: 21.5, play: true, autoView: false });
      } else if (p === "residual") {
        setView("diff");
        selectTrack("02_diff", { seekTo: 21.5, play: true, autoView: false });
      } else if (p === "cello") {
        setView("diff");
        selectTrack("03b_cello", { seekTo: 11.4, play: true, autoView: false });
      } else if (p === "japanese") {
        setView("diff");
        selectTrack("04_japanese", { seekTo: 24.0, play: true, autoView: false });
      } else if (p === "ukg") {
        setView("diff");
        selectTrack("06_ukgarage", { seekTo: 24.0, play: true, autoView: false });
      } else if (p === "seed") {
        setView("seed");
        selectTrack("00_seed", { seekTo: 0.0, play: true, autoView: false });
      }
    });
  });

  window.addEventListener("keydown", (e) => {
    if (!DATA || e.target.tagName === "INPUT") return;
    if (e.code === "Space") {
      e.preventDefault();
      if (isPlaying) pausePlayback();
      else startPlayback(currentTime, activeTrackId);
    } else if (e.key === "ArrowRight") {
      const tr = getTrack(activeTrackId);
      const nt = clamp(getPlayheadTime() + 4, 0, tr.duration - 0.1);
      currentTime = nt;
      if (isPlaying) startPlayback(nt, activeTrackId);
    } else if (e.key === "ArrowLeft") {
      const nt = clamp(getPlayheadTime() - 4, 0, getTrack(activeTrackId).duration);
      currentTime = nt;
      if (isPlaying) startPlayback(nt, activeTrackId);
    } else {
      const upper = e.key.toUpperCase();
      const match = DATA.tracks.find((tr) => tr.keyNum === upper);
      if (match) selectTrack(match.id);
    }
  });

  function renderFrame() {
    if (DATA) {
      const t = getPlayheadTime();
      const tr = getTrack(activeTrackId);
      timeReadout.textContent = `${formatTime(t)} / ${formatTime(tr.duration)}`;
      updateLyrics(t);

      if (activeView === "diff") drawDiffScope(t);
      else if (activeView === "seed") drawSeedPianoRoll(t);
      else drawFftView();

      drawEq(t);
    }
    window.requestAnimationFrame(renderFrame);
  }

  fetch("data.json")
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((json) => {
      DATA = json;
      renderTrackButtons();
      updateInspector();
      setView("diff");
      window.requestAnimationFrame(renderFrame);
    })
    .catch((err) => {
      blueprintBox.textContent = `Failed to load data.json: ${err}`;
    });
})();
