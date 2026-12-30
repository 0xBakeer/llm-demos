// Original 5 x 7 chunky bitmap alphabet.
// Rows are declared top-to-bottom and stored bottom-to-top (row 0 = lowest).
// Every glyph has at least one inked cell on every row; that invariant makes
// every pair of 1..6 letter words constructible as a single 3D mass.

export const CELLS_X = 5;
export const ROWS = 7;
export const LETTER_GAP = 1;

const TOP_DOWN = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
};

// Convert to bottom-to-top arrays of booleans.
export const GLYPHS = Object.fromEntries(
  Object.entries(TOP_DOWN).map(([letter, rows]) => [
    letter,
    rows
      .slice()
      .reverse()
      .map((line) => Array.from(line, (ch) => ch === '#')),
  ])
);

export const ALPHABET = Object.keys(GLYPHS).sort();

export function sanitizeWord(raw, maxLetters = 6) {
  const cleaned = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, maxLetters);
  return cleaned;
}

// Returns false if the alphabet invariant is broken.
export function validateAlphabet() {
  for (const letter of ALPHABET) {
    const rows = GLYPHS[letter];
    if (rows.length !== ROWS) return false;
    for (let r = 0; r < ROWS; r++) {
      if (rows[r].length !== CELLS_X) return false;
      if (!rows[r].some(Boolean)) return false;
    }
  }
  return true;
}

// Build a word mask: [row][col], row 0 at bottom, col 0 at the viewer's left.
export function wordMask(word) {
  const letters = Array.from(word);
  const cols = letters.length * CELLS_X + Math.max(0, letters.length - 1) * LETTER_GAP;
  const mask = Array.from({ length: ROWS }, () => Array(cols).fill(false));
  letters.forEach((letter, i) => {
    const glyph = GLYPHS[letter];
    if (!glyph) return;
    const offset = i * (CELLS_X + LETTER_GAP);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < CELLS_X; c++) {
        mask[r][offset + c] = glyph[r][c];
      }
    }
  });
  return mask;
}
