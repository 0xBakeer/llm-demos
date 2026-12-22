// Illustrated navigable Sky Chart (Atlas) rendered dynamically to SVG
// from live world.islands, world.landmarks, and real-time player position/heading.
// Keeps hidden Skyheart Sanctum strictly secret until discovered.

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent = null) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (parent) parent.appendChild(n);
  return n;
}

// World XZ range plotted on chart
const MIN_X = -760, MAX_X = 680;
const MIN_Z = -720, MAX_Z = 740;
const W = 440, H = 320;
const PAD = 22;

function toMap(wx, wz) {
  const nx = (wx - MIN_X) / (MAX_X - MIN_X);
  const nz = (wz - MIN_Z) / (MAX_Z - MIN_Z);
  return [
    PAD + nx * (W - PAD * 2),
    PAD + nz * (H - PAD * 2),
  ];
}

export class SkyAtlas {
  constructor(container, world, onSelectLandmark) {
    this.container = container;
    this.world = world;
    this.onSelect = onSelectLandmark;
    this.playerMarker = null;
    this.secretPin = null;
    this.svg = null;
    this.pinButtons = [];
    this.build();
  }

  build() {
    this.container.innerHTML = '';
    const svg = el('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'atlas-svg',
      role: 'img',
      'aria-label': 'Skyward Marches illustrated sky chart',
    }, this.container);
    this.svg = svg;

    // Cartographic background tint & antique rhumb grid
    el('rect', {
      x: 0, y: 0, width: W, height: H, rx: 10,
      fill: 'rgba(13, 25, 44, 0.90)',
      stroke: 'rgba(236, 206, 138, 0.42)',
      'stroke-width': 1.2,
    }, svg);

    // Subtle concentric range rings centered on Highspire (0, 0)
    const [hx, hz] = toMap(0, 0);
    for (const r of [56, 112, 168]) {
      el('circle', {
        cx: hx, cy: hz, r,
        fill: 'none',
        stroke: 'rgba(226, 198, 138, 0.14)',
        'stroke-dasharray': r === 112 ? '3 4' : 'none',
      }, svg);
    }
    // Diagonal rhumb lines
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      el('line', {
        x1: hx, y1: hz,
        x2: hx + Math.cos(a) * 260,
        y2: hz + Math.sin(a) * 260,
        stroke: 'rgba(226, 198, 138, 0.08)',
      }, svg);
    }

    // Trade route dashed arcs between major kingdoms
    const routes = [
      ['highspire', 'westmarch'],
      ['westmarch', 'port-gale'],
      ['highspire', 'windmills'],
      ['highspire', 'petalfall'],
      ['petalfall', 'aetherwatch'],
      ['highspire', 'frostcrown'],
      ['highspire', 'verdant-spire'],
      ['windmills', 'saffron-keep'],
      ['port-gale', 'cinderforge'],
    ];
    const lmById = Object.fromEntries(this.world.landmarks.map((l) => [l.id, l]));
    for (const [aId, bId] of routes) {
      const a = lmById[aId], b = lmById[bId];
      if (!a || !b) continue;
      const [x1, y1] = toMap(a.target[0], a.target[2]);
      const [x2, y2] = toMap(b.target[0], b.target[2]);
      el('line', {
        x1, y1, x2, y2,
        stroke: 'rgba(242, 212, 142, 0.24)',
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
      }, svg);
    }

    // Real island silhouettes plotted directly from world.islands!
    for (const isl of this.world.islands) {
      if (isl.id === 'skyheart') continue; // secret!
      const [cx, cy] = isl.center ? [isl.center[0], isl.center[2]] : [0, 0];
      if (cx < MIN_X - 40 || cx > MAX_X + 40 || cy < MIN_Z - 40 || cy > MAX_Z + 40) continue;
      const [mx, mz] = toMap(cx, cy);
      const r = Math.max(2.6, Math.min(18, isl.radius * 0.16));
      let fill = 'rgba(130, 174, 128, 0.45)';
      if (isl.id === 'highspire' || isl.id === 'cloudspan') fill = 'rgba(235, 226, 204, 0.68)';
      else if (isl.id === 'frostcrown') fill = 'rgba(218, 108, 108, 0.65)';
      else if (isl.id === 'verdant-spire') fill = 'rgba(72, 176, 142, 0.68)';
      else if (isl.id === 'saffron-keep') fill = 'rgba(226, 176, 98, 0.65)';
      else if (isl.id === 'cinderforge') fill = 'rgba(176, 108, 86, 0.65)';
      else if (isl.id === 'petalfall') fill = 'rgba(232, 152, 182, 0.62)';
      else if (isl.id === 'aetherwatch') fill = 'rgba(164, 198, 226, 0.62)';
      el('circle', {
        cx: mx, cy: mz, r,
        fill,
        stroke: 'rgba(255, 246, 222, 0.35)',
        'stroke-width': 0.8,
      }, svg);
    }

    // Elegant Compass Rose in bottom-right corner
    const rx = W - 38, ry = H - 36;
    const comp = el('g', { transform: `translate(${rx},${ry})` }, svg);
    el('circle', { r: 20, fill: 'rgba(10, 20, 36, 0.55)', stroke: 'rgba(240, 208, 134, 0.55)', 'stroke-width': 1 }, comp);
    el('polygon', { points: '0,-16 4,0 0,-3 -4,0', fill: '#f2c86c' }, comp);
    el('polygon', { points: '0,16 4,0 0,3 -4,0', fill: 'rgba(242,200,108,0.45)' }, comp);
    el('polygon', { points: '14,0 0,3 3,0 0,-3', fill: 'rgba(242,200,108,0.55)' }, comp);
    el('polygon', { points: '-14,0 0,3 -3,0 0,-3', fill: 'rgba(242,200,108,0.55)' }, comp);
    const nLbl = el('text', {
      x: 0, y: -22, 'text-anchor': 'middle',
      fill: '#f7dfa0', 'font-size': '9', 'font-weight': '700', 'letter-spacing': '0.08em',
    }, comp);
    nLbl.textContent = 'N';

    // Interactive destination pins on the chart
    this.pinsLayer = el('g', {}, svg);
    this.renderPins(false);

    // Live player marker (heading triangle!)
    this.playerMarker = el('g', { class: 'atlas-player' }, svg);
    el('circle', { r: 7, fill: 'rgba(92, 232, 240, 0.25)', stroke: '#7ef3f8', 'stroke-width': 1.2 }, this.playerMarker);
    el('polygon', { points: '0,-6 4.5,5 0,2.5 -4.5,5', fill: '#ffffff', stroke: '#0c2236', 'stroke-width': 0.8 }, this.playerMarker);
  }

  renderPins(secretFound) {
    this.pinsLayer.innerHTML = '';
    // Keep pin labels clear of each other with subtle anchor offsets
    const offsets = {
      highspire: [0, -10, 'middle'],
      westmarch: [-8, 12, 'end'],
      'port-gale': [-8, 12, 'end'],
      windmills: [8, 12, 'start'],
      petalfall: [8, -7, 'start'],
      aetherwatch: [8, -8, 'start'],
      'saffron-keep': [0, -10, 'middle'],
      frostcrown: [0, -10, 'middle'],
      'verdant-spire': [8, -8, 'start'],
      cinderforge: [0, 14, 'middle'],
      skyheart: [0, 14, 'middle'],
    };

    for (const lm of this.world.landmarks) {
      if (lm.secret && !secretFound) continue;
      const [mx, mz] = toMap(lm.target[0], lm.target[2]);
      const [ox, oy, anchor] = offsets[lm.id] || [0, -9, 'middle'];
      const g = el('g', {
        class: lm.secret ? 'atlas-pin secret' : 'atlas-pin',
        tabindex: '0',
        role: 'button',
        'aria-label': `Travel to ${lm.name}`,
      }, this.pinsLayer);

      const dotColor = lm.secret ? '#6ef2f6' : (lm.id === 'frostcrown' ? '#ea6464' : (lm.id === 'verdant-spire' ? '#58d8a2' : '#f5cf72'));
      el('circle', { cx: mx, cy: mz, r: 10, fill: 'transparent' }, g); // generous tap hit area
      el('circle', { cx: mx, cy: mz, r: lm.id === 'highspire' ? 4.8 : 3.8, fill: dotColor, stroke: '#102038', 'stroke-width': 1.2 }, g);

      const txt = el('text', {
        x: mx + ox, y: mz + oy,
        'text-anchor': anchor,
        fill: lm.secret ? '#b8fcff' : '#fff8e8',
        'font-size': lm.id === 'highspire' ? '10.5' : '9.5',
        'font-weight': '600',
        'paint-order': 'stroke',
        stroke: 'rgba(10, 18, 34, 0.92)',
        'stroke-width': 3,
      }, g);
      txt.textContent = lm.name;

      const pick = (e) => {
        e.stopPropagation();
        this.onSelect(lm);
      };
      g.addEventListener('click', pick);
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); }
      });
    }
  }

  updatePlayer(pos, target, secretFound) {
    if (!this.playerMarker) return;
    if (Boolean(secretFound) !== this._lastSecret) {
      this._lastSecret = Boolean(secretFound);
      this.renderPins(this._lastSecret);
    }
    const [mx, mz] = toMap(pos[0], pos[2]);
    const dx = target[0] - pos[0];
    const dz = target[2] - pos[2];
    const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
    this.playerMarker.setAttribute('transform', `translate(${mx.toFixed(1)},${mz.toFixed(1)}) rotate(${deg.toFixed(1)})`);
  }
}
