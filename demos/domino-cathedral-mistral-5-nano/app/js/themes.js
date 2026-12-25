// themes.js — aesthetic material palettes. Semantic roles are mapped to
// concrete materials per theme; the renderer uploads role -> material colors.
// Material: { color:[r,g,b], rough, metal, emis, pattern }
// pattern: 0 plain, 1 marble veins, 2 brushed metal, 3 obsidian, 4 ceramic, 5 glass

function mat(color, rough, metal, emis = 0, pattern = 0) {
  return { color, rough, metal, emis, pattern };
}

export const THEMES = [
  {
    name: 'Sunlit Marble & Gold',
    roles: {
      IVORY: mat([0.93, 0.90, 0.82], 0.22, 0.0, 0.0, 4),
      PORCELAIN: mat([0.96, 0.94, 0.88], 0.16, 0.0, 0.0, 4),
      GOLD: mat([1.0, 0.76, 0.35], 0.26, 1.0, 0.06, 2),
      COBALT: mat([0.16, 0.28, 0.62], 0.24, 0.1, 0.0, 4),
      RUBY: mat([0.65, 0.08, 0.16], 0.14, 0.0, 0.30, 5),
      EMERALD: mat([0.05, 0.50, 0.32], 0.14, 0.0, 0.30, 5),
      OBSIDIAN: mat([0.05, 0.05, 0.07], 0.12, 0.25, 0.0, 3),
      MARBLE_LIGHT: mat([0.88, 0.84, 0.76], 0.30, 0.0, 0.0, 1),
      MARBLE_DARK: mat([0.13, 0.12, 0.14], 0.18, 0.1, 0.0, 1),
      GLASS: mat([0.70, 0.85, 0.90], 0.05, 0.0, 0.18, 5),
      STEEL: mat([0.85, 0.87, 0.90], 0.16, 1.0, 0.0, 2),
      AMBER: mat([1.0, 0.60, 0.15], 0.30, 0.0, 1.4, 0),
    },
    sun: { dir: [-0.50, 0.78, 0.38], color: [2.6, 2.28, 1.72] },
    sky: [0.22, 0.25, 0.32],
    ground: [0.17, 0.14, 0.11],
    fog: { color: [0.78, 0.70, 0.56], density: 0.010 },
    floor: {
      base: [0.82, 0.78, 0.70], vein: [0.64, 0.59, 0.51],
      line: [0.44, 0.39, 0.33], glow: [1.0, 0.72, 0.30],
    },
  },
  {
    name: 'Obsidian & Neon Amber',
    roles: {
      IVORY: mat([0.14, 0.11, 0.09], 0.16, 0.3, 0.45, 3),
      PORCELAIN: mat([0.18, 0.15, 0.13], 0.14, 0.3, 0.4, 3),
      GOLD: mat([1.0, 0.62, 0.18], 0.24, 1.0, 0.5, 2),
      COBALT: mat([0.10, 0.15, 0.40], 0.20, 0.2, 0.25, 4),
      RUBY: mat([0.55, 0.06, 0.12], 0.12, 0.0, 0.55, 5),
      EMERALD: mat([0.04, 0.42, 0.26], 0.12, 0.0, 0.55, 5),
      OBSIDIAN: mat([0.03, 0.03, 0.04], 0.10, 0.4, 0.0, 3),
      MARBLE_LIGHT: mat([0.16, 0.14, 0.16], 0.22, 0.1, 0.0, 1),
      MARBLE_DARK: mat([0.06, 0.05, 0.07], 0.14, 0.2, 0.0, 1),
      GLASS: mat([1.0, 0.55, 0.20], 0.06, 0.0, 0.55, 5),
      STEEL: mat([0.60, 0.62, 0.68], 0.18, 1.0, 0.0, 2),
      AMBER: mat([1.0, 0.55, 0.12], 0.30, 0.0, 2.2, 0),
    },
    sun: { dir: [-0.50, 0.78, 0.38], color: [1.5, 1.35, 1.2] },
    sky: [0.09, 0.10, 0.15],
    ground: [0.05, 0.04, 0.05],
    fog: { color: [0.09, 0.07, 0.10], density: 0.014 },
    floor: {
      base: [0.07, 0.06, 0.08], vein: [0.13, 0.11, 0.14],
      line: [0.02, 0.02, 0.03], glow: [1.0, 0.55, 0.15],
    },
  },
  {
    name: 'Porcelain & Cobalt',
    roles: {
      IVORY: mat([0.96, 0.95, 0.92], 0.15, 0.0, 0.0, 4),
      PORCELAIN: mat([0.98, 0.98, 0.96], 0.12, 0.0, 0.0, 4),
      GOLD: mat([0.95, 0.75, 0.40], 0.28, 1.0, 0.05, 2),
      COBALT: mat([0.12, 0.22, 0.65], 0.20, 0.1, 0.05, 4),
      RUBY: mat([0.70, 0.10, 0.20], 0.12, 0.0, 0.35, 5),
      EMERALD: mat([0.05, 0.55, 0.40], 0.12, 0.0, 0.35, 5),
      OBSIDIAN: mat([0.08, 0.09, 0.12], 0.12, 0.3, 0.0, 3),
      MARBLE_LIGHT: mat([0.90, 0.92, 0.95], 0.26, 0.0, 0.0, 1),
      MARBLE_DARK: mat([0.20, 0.25, 0.40], 0.18, 0.1, 0.0, 1),
      GLASS: mat([0.75, 0.85, 1.0], 0.05, 0.0, 0.22, 5),
      STEEL: mat([0.85, 0.88, 0.95], 0.15, 1.0, 0.0, 2),
      AMBER: mat([1.0, 0.70, 0.30], 0.30, 0.0, 1.2, 0),
    },
    sun: { dir: [-0.50, 0.78, 0.38], color: [2.9, 2.9, 3.0] },
    sky: [0.26, 0.31, 0.42],
    ground: [0.20, 0.20, 0.22],
    fog: { color: [0.72, 0.77, 0.86], density: 0.009 },
    floor: {
      base: [0.85, 0.87, 0.90], vein: [0.70, 0.74, 0.80],
      line: [0.50, 0.55, 0.62], glow: [1.0, 0.75, 0.35],
    },
  },
];

// Resolve a semantic role to a concrete material for the given theme index.
export function roleMaterial(themeIndex, role) {
  const theme = THEMES[themeIndex] || THEMES[0];
  return theme.roles[role] || theme.roles.IVORY;
}
