// CPU scan conversion, independent of the gallery's camera and shadow drawing.
// Split each face into triangles, intersect with horizontal lines through cell
// centers, then fill centers in the resulting interval. The set is unbounded,
// so a shadow that extends past the target also registers extra samples.
function scanTriangle([ax, ay], [bx, by], [cx, cy], covered) {
  const points = [[ax, ay], [bx, by], [cx, cy]];
  const first = Math.ceil(Math.min(ay, by, cy) - 0.5);
  const last = Math.floor(Math.max(ay, by, cy) - 0.5);
  const epsilon = 1e-8;

  for (let row = first; row <= last; row++) {
    const y = row + 0.5;
    let low = Infinity;
    let high = -Infinity;
    for (let e = 0; e < 3; e++) {
      const [x0, y0] = points[e];
      const [x1, y1] = points[(e + 1) % 3];
      if (y0 === y1 || y < Math.min(y0, y1) || y > Math.max(y0, y1)) continue;
      const x = x0 + (x1 - x0) * (y - y0) / (y1 - y0);
      low = Math.min(low, x);
      high = Math.max(high, x);
    }
    const start = Math.ceil(low - 0.5 - epsilon);
    const end = Math.floor(high - 0.5 + epsilon);
    for (let col = start; col <= end; col++) covered.add(row + ',' + col);
  }
}

export function verify(mesh, degrees) {
  const radians = degrees * Math.PI / 180;
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return mesh.targets.map((target, side) => {
    const offset = target[0].length / 2;
    const projected = mesh.vertices.map(([x, y, z]) => {
      const u = side === 0 ? x * c + z * s : z * c - x * s;
      return [u + offset, y];
    });
    const covered = new Set();
    for (const face of mesh.faces) {
      const [a, b, d, e] = face.indices;
      scanTriangle(projected[a], projected[b], projected[d], covered);
      scanTriangle(projected[a], projected[d], projected[e], covered);
    }
    let missing = 0;
    for (const [row, line] of target.entries()) {
      for (let col = 0; col < line.length; col++) {
        if (line[col] === '#' && !covered.delete(row + ',' + col)) missing++;
      }
    }
    return { missing, extra: covered.size };
  });
}
