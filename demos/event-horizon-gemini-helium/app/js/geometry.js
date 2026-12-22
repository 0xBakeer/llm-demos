// Procedural WebGL2 geometry builders for spacetime grid, polar jets, billboards, and dynamic buffers.

export function createEmptyVAO(gl) {
  const vao = gl.createVertexArray();
  return vao;
}

export function createQuadVAO(gl) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  const verts = new Float32Array([
    -1, -1,
     1, -1,
    -1,  1,
     1,  1,
  ]);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return { vao, vbo, count: 4 };
}

// High-resolution warped spacetime coordinate lattice: Cartesian cross-hatch + concentric throat rings
export function createSpacetimeGridVAO(gl) {
  const data = [];
  const pushVertex = (x, z, kind) => {
    data.push(x, 0, z, kind);
  };

  const extent = 23.0;
  const stepLine = 1.65;
  const subStep = 0.28;
  const innerCut = 1.15;

  // Cartesian X and Z lines subdivided densely near the throat funnel
  for (let c = -extent; c <= extent + 0.01; c += stepLine) {
    for (let s = -extent; s < extent; s += subStep) {
      const s2 = Math.min(s + subStep, extent);
      const midX1 = c;
      const midZ1 = (s + s2) * 0.5;
      if (Math.hypot(midX1, midZ1) > innerCut && Math.hypot(c, s) <= 25.0 && Math.hypot(c, s2) <= 25.0) {
        pushVertex(c, s, 0.0);
        pushVertex(c, s2, 0.0);
      }
      const midX2 = (s + s2) * 0.5;
      const midZ2 = c;
      if (Math.hypot(midX2, midZ2) > innerCut && Math.hypot(s, c) <= 25.0 && Math.hypot(s2, c) <= 25.0) {
        pushVertex(s, c, 0.0);
        pushVertex(s2, c, 0.0);
      }
    }
  }

  // Concentric contour rings descending cleanly into the gravity-well funnel
  const rings = [1.22, 1.56, 2.0, 2.55, 3.25, 4.15, 5.25, 6.65, 8.4, 10.6, 13.2, 16.4, 20.0];
  for (const r of rings) {
    const segs = Math.max(48, Math.round(r * 14));
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      pushVertex(Math.cos(a0) * r, Math.sin(a0) * r, r < 6.8 ? 1.0 : 0.35);
      pushVertex(Math.cos(a1) * r, Math.sin(a1) * r, r < 6.8 ? 1.0 : 0.35);
    }
  }

  const arr = new Float32Array(data);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);

  const stride = 4 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 12);

  gl.bindVertexArray(null);
  return { vao, vbo, count: arr.length / 4 };
}

// 6 helical magnetic plasma strands (3 rising +Y, 3 descending -Y)
export function createPolarJetVAO(gl) {
  const data = [];
  const strands = 6;
  const segs = 46;

  for (let s = 0; s < strands; s++) {
    for (let i = 0; i < segs; i++) {
      const h0 = i / segs;
      const h1 = (i + 1) / segs;
      // Two triangles per quad segment: (h0,-1),(h0,1),(h1,-1), (h0,1),(h1,1),(h1,-1)
      data.push(h0, -1, s);
      data.push(h0,  1, s);
      data.push(h1, -1, s);

      data.push(h0,  1, s);
      data.push(h1,  1, s);
      data.push(h1, -1, s);
    }
  }

  const arr = new Float32Array(data);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);

  const stride = 3 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 8);

  gl.bindVertexArray(null);
  return { vao, vbo, count: arr.length / 3 };
}

// Pre-allocated GPU dynamic buffer for tidal disruption plasma particles & debris
export function createParticleVAO(gl, maxParticles) {
  const floatsPerVertex = 8; // pos(3), color(3), size(1), alpha(1)
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, maxParticles * floatsPerVertex * 4, gl.DYNAMIC_DRAW);

  const stride = floatsPerVertex * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 28);

  gl.bindVertexArray(null);
  return { vao, vbo, floatsPerVertex };
}

export function createTrajectoryVAO(gl, maxPoints) {
  const floatsPerVertex = 7; // pos(3), color(3), alpha(1)
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, maxPoints * floatsPerVertex * 4, gl.DYNAMIC_DRAW);

  const stride = floatsPerVertex * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 24);

  gl.bindVertexArray(null);
  return { vao, vbo, floatsPerVertex, maxPoints };
}
