/* Illustrated sky chart: real island layout, compass, player marker, clickable destinations. */
(function (global) {
  'use strict';
  const P = global.SM.PAL;

  function create(canvas, scene) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const base = document.createElement('canvas');
    base.width = W; base.height = H;
    const b = base.getContext('2d');
    // Soft radial chart projection: spreads the near kingdoms while keeping distant ones in view.
    function map(x, z) {
      const nx = Math.sign(x) * Math.pow(Math.abs(x) / 1050, 0.62);
      const nz = Math.sign(z) * Math.pow(Math.abs(z) / 1000, 0.62);
      return [18 + (nx * 0.5 + 0.5) * (W - 36), 14 + (nz * 0.5 + 0.5) * (H - 28)];
    }
    let pins = [];
    let builtDiscovered = null;

    function drawBase(discovered) {
      b.clearRect(0, 0, W, H);
      const bg = b.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#15243c'); bg.addColorStop(0.55, '#1c2f48'); bg.addColorStop(1, '#142238');
      b.fillStyle = bg; b.fillRect(0, 0, W, H);
      // Fine chart graticule.
      b.strokeStyle = 'rgba(240,201,120,.13)'; b.lineWidth = 1;
      for (let x = -1000; x <= 1000; x += 250) {
        const p = map(x, 0);
        b.beginPath(); b.moveTo(p[0], 0); b.lineTo(p[0], H); b.stroke();
      }
      for (let z = -1000; z <= 1000; z += 250) {
        const p = map(0, z);
        b.beginPath(); b.moveTo(0, p[1]); b.lineTo(W, p[1]); b.stroke();
      }
      // Rhumb lines from the capital.
      const c = map(0, 0);
      b.strokeStyle = 'rgba(240,201,120,.09)';
      for (let a = 0; a < 16; a++) {
        const th = a / 16 * Math.PI * 2;
        b.beginPath(); b.moveTo(c[0], c[1]);
        b.lineTo(c[0] + Math.cos(th) * W, c[1] + Math.sin(th) * W); b.stroke();
      }

      // Real island positions and sizes from the generated world.
      for (const isl of scene.islands) {
        const g = isl.grid, sc = g.scale;
        const wx = g.origin[0] + g.sx * sc * 0.5;
        const wz = g.origin[2] + g.sz * sc * 0.5;
        const wy = g.origin[1] + (g.topY || g.sy * 0.5) * sc;
        const p = map(wx, wz);
        const pEdge = map(wx + g.sx * sc * 0.36, wz);
        const rr = Math.max(2.2, Math.min(18, Math.abs(pEdge[0] - p[0])));
        let col = '#6f9b70';
        if (wy > 100) col = '#b8d3e6';
        else if (wy < -110) col = '#54c9bf';
        else if (wy < -30) col = '#b99a6b';
        b.fillStyle = 'rgba(6,12,24,.55)';
        b.beginPath(); b.ellipse(p[0] + 1, p[1] + 2, rr * 1.05, rr * 0.72, 0, 0, 7); b.fill();
        b.fillStyle = col;
        b.globalAlpha = 0.88;
        b.beginPath(); b.ellipse(p[0], p[1], rr, rr * 0.68, 0, 0, 7); b.fill();
        b.strokeStyle = 'rgba(255,244,214,.32)'; b.lineWidth = 0.8; b.stroke();
        b.globalAlpha = 1;
      }

      // Named destinations, with the hidden cavern kept secret until found.
      pins = [];
      const isMajor = l => l.name === 'Aurelia' || l.name === 'Cloudspire Citadel' || l.name === 'The Verdant Port';
      const list = scene.landmarks.filter(l => !l.secret || discovered)
        .sort((a, c) => (isMajor(c) ? 1 : 0) - (isMajor(a) ? 1 : 0));
      const boxes = [[2, 2, 72, 70]]; // reserve compass rose corner
      for (const l of list) {
        const target = l.look || l.eye;
        const p = map(target[0], target[2]);
        pins.push({ x: p[0], y: p[1], landmark: l });
        const major = isMajor(l);
        b.save();
        b.translate(p[0], p[1]);
        b.fillStyle = major ? '#ffd884' : '#ffe6ad';
        b.strokeStyle = 'rgba(18,28,44,.9)'; b.lineWidth = 1.3;
        b.beginPath(); b.moveTo(0, -6); b.lineTo(5, 0); b.lineTo(0, 6); b.lineTo(-5, 0); b.closePath();
        b.fill(); b.stroke();
        if (major) {
          b.strokeStyle = 'rgba(255,216,132,.65)'; b.lineWidth = 1;
          b.beginPath(); b.arc(0, 0, 9, 0, 7); b.stroke();
        }
        b.restore();
        b.font = (major ? '600 ' : '') + (major ? '10' : '9') + 'px system-ui, sans-serif';
        const tw = b.measureText(l.name).width, th = 12;
        const candidates = [
          [10, -10], [10, 5], [-tw - 10, -10], [-tw - 10, 5],
          [10, -24], [-tw - 10, -24], [10, 19], [-tw - 10, 19],
          [10, -36], [-tw - 10, -36], [10, 32], [-tw - 10, 32],
          [-tw * 0.5, -26], [-tw * 0.5, 26]
        ];
        let chosen = null;
        for (const [dx, dy] of candidates) {
          const lx = p[0] + dx, ly = p[1] + dy;
          if (lx < 4 || lx + tw > W - 4 || ly < 11 || ly > H - 4) continue;
          const box = [lx, ly - th + 2, tw, th];
          let overlap = false;
          for (const u of boxes) {
            if (box[0] < u[0] + u[2] + 3 && box[0] + box[2] + 3 > u[0] &&
                box[1] < u[1] + u[3] + 2 && box[1] + box[3] + 2 > u[1]) { overlap = true; break; }
          }
          if (!overlap) { chosen = [lx, ly, box]; break; }
        }
        if (!chosen) chosen = [p[0] + 10, p[1] - 10, [p[0] + 10, p[1] - 20, tw, th]];
        boxes.push(chosen[2]);
        const [lx, ly] = chosen;
        if (Math.hypot(lx - p[0], ly - p[1]) > 22) {
          b.strokeStyle = 'rgba(240,201,120,.4)'; b.lineWidth = 0.8;
          b.beginPath(); b.moveTo(p[0], p[1]); b.lineTo(lx < p[0] ? lx + tw : lx, ly - 3); b.stroke();
        }
        b.textAlign = 'left';
        b.lineWidth = 2.6; b.strokeStyle = 'rgba(12,20,34,.94)';
        b.strokeText(l.name, lx, ly);
        b.fillStyle = major ? '#ffe7ad' : '#f4efe2';
        b.fillText(l.name, lx, ly);
      }

      // Elegant compass rose in the upper-left corner.
      const cx = 36, cy = 36, R = 22;
      b.strokeStyle = 'rgba(240,201,120,.65)'; b.lineWidth = 1;
      b.beginPath(); b.arc(cx, cy, R, 0, 7); b.stroke();
      b.beginPath(); b.arc(cx, cy, R - 5, 0, 7); b.stroke();
      for (let i = 0; i < 8; i++) {
        const th = i / 8 * Math.PI * 2 - Math.PI / 2;
        const len = (i % 2 === 0) ? R - 2 : R - 9;
        b.fillStyle = (i % 2 === 0) ? '#f4cf7c' : 'rgba(240,201,120,.45)';
        b.beginPath();
        b.moveTo(cx + Math.cos(th) * len, cy + Math.sin(th) * len);
        b.lineTo(cx + Math.cos(th + 0.22) * 4, cy + Math.sin(th + 0.22) * 4);
        b.lineTo(cx + Math.cos(th - 0.22) * 4, cy + Math.sin(th - 0.22) * 4);
        b.closePath(); b.fill();
      }
      b.font = '700 9px system-ui, sans-serif'; b.textAlign = 'center';
      b.fillStyle = '#ffe7ad';
      b.fillText('N', cx, cy - R - 5);
      b.fillText('S', cx, cy + R + 11);
      b.fillText('E', cx + R + 7, cy + 3);
      b.fillText('W', cx - R - 7, cy + 3);
      builtDiscovered = discovered;
    }

    function draw(cam, discovered) {
      if (builtDiscovered !== discovered) drawBase(discovered);
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(base, 0, 0);
      // Player marker with heading.
      const p = map(cam.pos[0], cam.pos[2]);
      const fx = Math.sin(cam.yaw || 0), fy = -Math.cos(cam.yaw || 0);
      const pulse = 6 + Math.sin(performance.now() * 0.004) * 2;
      ctx.strokeStyle = 'rgba(255,228,150,.55)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p[0], p[1], pulse + 4, 0, 7); ctx.stroke();
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(Math.atan2(fy, fx) + Math.PI / 2);
      ctx.fillStyle = '#fff6da'; ctx.strokeStyle = '#16243a'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(12,20,34,.95)';
      ctx.strokeText('YOU', p[0] + 9, p[1] + 4);
      ctx.fillStyle = '#fff6da'; ctx.fillText('YOU', p[0] + 9, p[1] + 4);
    }

    function hitTest(cx, cy) {
      let best = null, bestD = 22;
      for (const pin of pins) {
        const d = Math.hypot(pin.x - cx, pin.y - cy);
        if (d < bestD) { bestD = d; best = pin.landmark; }
      }
      return best;
    }

    return { draw, hitTest, pins };
  }

  global.SM.ATLAS = { create };
})(window);
