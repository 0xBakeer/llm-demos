// themes.js — curated paper & lighting palettes.
// Colors are linear-ish sRGB triples; the renderer treats them as display colors.

export const THEMES = [
  {
    name: 'Kintsugi Ivory & Gold',
    front: [0.93, 0.89, 0.80],       // warm ivory paper
    back:  [0.83, 0.62, 0.22],       // gold-leaf foil
    backSheen: 1.0,
    crease: [0.95, 0.78, 0.38],       // gleaming gold crease accents
    fog: [0.94, 0.88, 0.78],
    fogDensity: 0.016,
    floor: [0.88, 0.84, 0.76],        // pale travertine
    sun: [1.0, 0.93, 0.80],
    sunDir: [-0.52, -0.78, 0.34],
    sunIntensity: 1.0,
    ambient: [0.30, 0.28, 0.24],
    sky: [0.72, 0.68, 0.60],
    ground: [0.42, 0.38, 0.32],
    exposure: 1.06,
    mote: [1.0, 0.92, 0.72],
    moteAlpha: 0.30,
    bgTop: [0.88, 0.82, 0.72],
    bgBottom: [0.68, 0.61, 0.50],
  },
  {
    name: 'Vermilion & Indigo Washi',
    front: [0.95, 0.94, 0.90],       // crisp off-white washi
    back:  [0.16, 0.20, 0.42],       // deep indigo
    backAlt: [0.72, 0.16, 0.10],      // lacquer vermilion (per-facet alternation)
    crease: [0.85, 0.25, 0.15],
    fog: [0.88, 0.90, 0.94],
    fogDensity: 0.013,
    floor: [0.86, 0.85, 0.82],
    sun: [1.0, 0.97, 0.90],
    sunDir: [-0.40, -0.84, 0.30],
    sunIntensity: 1.05,
    ambient: [0.32, 0.33, 0.36],
    sky: [0.70, 0.74, 0.80],
    ground: [0.44, 0.44, 0.44],
    exposure: 1.04,
    mote: [1.0, 0.98, 0.92],
    moteAlpha: 0.26,
    bgTop: [0.84, 0.86, 0.91],
    bgBottom: [0.64, 0.67, 0.74],
  },
  {
    name: 'Obsidian & Silver Foil',
    front: [0.13, 0.14, 0.16],       // matte charcoal
    back:  [0.72, 0.78, 0.82],       // luminous brushed silver
    backSheen: 1.35,
    crease: [0.62, 0.85, 0.92],       // pale cyan foil
    fog: [0.07, 0.08, 0.10],
    fogDensity: 0.030,
    floor: [0.16, 0.17, 0.19],
    sun: [0.85, 0.90, 1.0],
    sunDir: [-0.30, -0.88, 0.36],
    sunIntensity: 0.9,
    ambient: [0.15, 0.17, 0.21],
    sky: [0.14, 0.16, 0.22],
    ground: [0.06, 0.06, 0.08],
    exposure: 1.15,
    mote: [0.75, 0.85, 1.0],
    moteAlpha: 0.34,
    bgTop: [0.10, 0.11, 0.14],
    bgBottom: [0.03, 0.03, 0.05],
  },
];

// Blueprint fold-line colors (constant across themes, per spec):
export const BP_MOUNTAIN = [0.80, 0.16, 0.10]; // vermilion red
export const BP_VALLEY = [0.13, 0.30, 0.78];   // cobalt blue