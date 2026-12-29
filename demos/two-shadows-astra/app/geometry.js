// Each glyph occupies seven columns. A two-column space separates letters.
// Patterns are written in reading order, from the top of the wall down.
const alphabet = {
  A: [
    '..###..',
    '.#####.',
    '###.###',
    '##...##',
    '#######',
    '#######',
    '##...##',
    '##...##',
    '##...##',
  ],
  B: [
    '######.',
    '#######',
    '##...##',
    '######.',
    '######.',
    '##...##',
    '##...##',
    '#######',
    '######.',
  ],
  C: [
    '.#####.',
    '#######',
    '##...##',
    '##.....',
    '##.....',
    '##.....',
    '##...##',
    '#######',
    '.#####.',
  ],
  D: [
    '######.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '######.',
  ],
  E: [
    '#######',
    '#######',
    '##.....',
    '######.',
    '######.',
    '##.....',
    '##.....',
    '#######',
    '#######',
  ],
  F: [
    '#######',
    '#######',
    '##.....',
    '######.',
    '######.',
    '##.....',
    '##.....',
    '##.....',
    '##.....',
  ],
  G: [
    '.#####.',
    '#######',
    '##...##',
    '##.....',
    '##.####',
    '##...##',
    '##...##',
    '#######',
    '.#####.',
  ],
  H: [
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
  ],
  I: [
    '#######',
    '#######',
    '..###..',
    '..###..',
    '..###..',
    '..###..',
    '..###..',
    '#######',
    '#######',
  ],
  J: [
    '#######',
    '#######',
    '....##.',
    '....##.',
    '....##.',
    '....##.',
    '##..##.',
    '######.',
    '.####..',
  ],
  K: [
    '##...##',
    '##..###',
    '##.###.',
    '#####..',
    '####...',
    '#####..',
    '##.###.',
    '##..###',
    '##...##',
  ],
  L: [
    '##.....',
    '##.....',
    '##.....',
    '##.....',
    '##.....',
    '##.....',
    '##.....',
    '#######',
    '#######',
  ],
  M: [
    '##...##',
    '###.###',
    '#######',
    '#######',
    '##.#.##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
  ],
  N: [
    '##...##',
    '###..##',
    '###..##',
    '####.##',
    '##.####',
    '##..###',
    '##..###',
    '##...##',
    '##...##',
  ],
  O: [
    '.#####.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '.#####.',
  ],
  P: [
    '######.',
    '#######',
    '##...##',
    '##...##',
    '#######',
    '######.',
    '##.....',
    '##.....',
    '##.....',
  ],
  Q: [
    '.#####.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##.#.##',
    '##..###',
    '######.',
    '.###.##',
  ],
  R: [
    '######.',
    '#######',
    '##...##',
    '##...##',
    '######.',
    '#####..',
    '##.###.',
    '##..###',
    '##...##',
  ],
  S: [
    '.######',
    '#######',
    '##.....',
    '######.',
    '.#####.',
    '.....##',
    '.....##',
    '#######',
    '######.',
  ],
  T: [
    '#######',
    '#######',
    '..###..',
    '..###..',
    '..###..',
    '..###..',
    '..###..',
    '..###..',
    '..###..',
  ],
  U: [
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '.#####.',
  ],
  V: [
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '.##.##.',
    '.#####.',
    '..###..',
  ],
  W: [
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##.#.##',
    '#######',
    '#######',
    '###.###',
    '##...##',
  ],
  X: [
    '##...##',
    '##...##',
    '.##.##.',
    '.#####.',
    '..###..',
    '.#####.',
    '.##.##.',
    '##...##',
    '##...##',
  ],
  Y: [
    '##...##',
    '##...##',
    '##...##',
    '.##.##.',
    '.#####.',
    '..###..',
    '..###..',
    '..###..',
    '..###..',
  ],
  Z: [
    '#######',
    '#######',
    '....###',
    '...###.',
    '..###..',
    '.###...',
    '###....',
    '#######',
    '#######',
  ],
};

export const height = 9;

function mask(word) {
  const letters = Array.from(word, letter => alphabet[letter]);
  return Array.from({ length: height }, (_, i) =>
    letters.map(glyph => glyph[height - 1 - i]).join('..')
  );
}

// Each run is a half-open interval of occupied cells along a wall.
function runs(row) {
  return Array.from(row.matchAll(/#+/g), match => {
    const start = match.index - row.length / 2;
    return [start, start + match[0].length];
  });
}

// X increases to the right on the left wall, Z to the right on the right
// wall. The viewer is at negative X, positive Y, positive Z.
const sides = [
  [0, 3, 2, 1], [4, 5, 6, 7],
  [0, 4, 7, 3], [1, 2, 6, 5],
  [0, 1, 5, 4], [3, 7, 6, 2],
];

export function construct(left, right) {
  const targets = [mask(left), mask(right)];
  const vertices = [];
  const faces = [];

  function bar(x0, x1, z0, z1, y) {
    const first = vertices.length;
    vertices.push(
      [x0, y, z0], [x1, y, z0], [x1, y + 1, z0], [x0, y + 1, z0],
      [x0, y, z1], [x1, y, z1], [x1, y + 1, z1], [x0, y + 1, z1],
    );
    for (const indices of sides) {
      faces.push({ id: faces.length + 1, layer: y, indices: indices.map(i => first + i) });
    }
  }

  // Give every crossing a repeatable score. The footprint component of the
  // score favors vertical columns, and the layer component breaks them up.
  let state = 10;
  function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  const a = targets[0][0].length;
  const b = targets[1][0].length;
  const footprint = Array.from({ length: a }, () => Array.from({ length: b }, random));
  for (let y = 0; y < height; y++) {
    const across = runs(targets[0][y]);
    const along = runs(targets[1][y]);
    const weights = across.map(([x]) =>
      along.map(([z]) => .36 * random() + .64 * footprint[x + a / 2][z + b / 2])
    );
    // Keep at least one intersection per run on BOTH axes.
    const minX = weights.map(row => Math.min(...row));
    const minZ = along.map((_, j) => Math.min(...weights.map(row => row[j])));
    for (let i = 0; i < across.length; i++) {
      const [x0, x1] = across[i];
      for (let j = 0; j < along.length; j++) {
        const [z0, z1] = along[j];
        const w = weights[i][j];
        if (w > .72 && w > minZ[j] && w > minX[i]) continue;

        // Both an L-shaped brace and a wrapped diagonal span every cell
        // of the two runs without having to fill the whole rectangle.
        const width = x1 - x0;
        const length = z1 - z0;
        if (width > 3 && length > 2) {
          const x = random() < .5 ? x0 : x1 - 1;
          const z = random() < .5 ? z0 : z1 - 1;
          bar(x, x + 1, z0, z1, y);
          if (x === x0) bar(x + 1, x1, z, z + 1, y);
          else bar(x0, x, z, z + 1, y);
        } else {
          for (let k = 0; k < Math.max(width, length); k++) {
            const x = x0 + k % width;
            const z = z0 + k % length;
            bar(x, x + 1, z, z + 1, y);
          }
        }
      }
    }
  }
  return { left, right, targets, vertices, faces };
}

export function toOBJ(mesh) {
  const lines = [
    '# Two Shadows | aligned at 0 degrees | Y up',
    '# Horizontal light rays travel along -Z and +X.',
    '# May contain separate pieces.',
    'o ' + mesh.left + '_' + mesh.right,
  ];
  for (const v of mesh.vertices) lines.push('v ' + v.join(' '));
  for (const { indices } of mesh.faces) {
    lines.push('f ' + indices.map(i => i + 1).join(' '));
  }
  return lines.join('\n') + '\n';
}
