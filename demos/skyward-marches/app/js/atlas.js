const WIDTH = 1000, HEIGHT = 620, PAD = 72;
const LABEL_PLACEMENTS = [
  [-65, -5, 'end'], [70, -5, 'start'], [-45, 45, 'end'], [-20, -24, 'end'],
  [20, -24, 'start'], [70, 5, 'start'], [25, 30, 'start'],
  [-160, -20, 'end', 'M 0 0 L 0 85 L -160 85 L -160 -16'],
];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function altitudeColor(y) {
  if (y > 220) return '#d9e4dc';
  if (y > 80) return '#88a36f';
  if (y > 0) return '#6f9b8a';
  return '#668a9e';
}

export function createAtlas(world) {
  const islands = world.grids.map(grid => {
    const center = grid.worldCenter(
      (grid.min[0] + grid.max[0]) * 0.5,
      (grid.min[1] + grid.max[1]) * 0.5,
      (grid.min[2] + grid.max[2]) * 0.5,
    );
    return {
      name: grid.name,
      center,
      rx: grid.sx * grid.scale * 0.5,
      rz: grid.sz * grid.scale * 0.5,
      altitude: center[1],
    };
  });
  const minX = Math.min(...islands.map(island => island.center[0] - island.rx)) - 130;
  const maxX = Math.max(...islands.map(island => island.center[0] + island.rx)) + 130;
  const minZ = Math.min(...islands.map(island => island.center[2] - island.rz)) - 130;
  const maxZ = Math.max(...islands.map(island => island.center[2] + island.rz)) + 130;
  const scale = Math.min((WIDTH - PAD * 2) / (maxX - minX), (HEIGHT - PAD * 2) / (maxZ - minZ));
  const offsetX = (WIDTH - (maxX - minX) * scale) * 0.5;
  const offsetY = (HEIGHT - (maxZ - minZ) * scale) * 0.5;
  const project = point => [offsetX + (point[0] - minX) * scale, offsetY + (point[2] - minZ) * scale];

  function render(discovered, cameraPos, cameraForward) {
    const destinations = world.landmarks.map((landmark, index) => ({ landmark, index }))
      .filter(entry => !entry.landmark.hidden || discovered)
      .map(entry => ({
        index: entry.index,
        name: entry.landmark.name,
        pos: entry.landmark.pos.slice(),
        target: entry.landmark.target.slice(),
        point: project(entry.landmark.target),
        viewPoint: project(entry.landmark.pos),
      }));
    const islandMarkup = islands.map(island => {
      const [x, y] = project(island.center);
      const rx = Math.max(3, island.rx * scale), ry = Math.max(2, island.rz * scale);
      const color = altitudeColor(island.altitude);
      const angle = ((Math.round(island.center[0] * 0.13 + island.center[2] * 0.07) % 17) - 8) * 0.6;
      return `<g class="atlas-island" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(2)})">
        <title>${escapeHtml(island.name)} · ALT ${Math.round(island.altitude)}</title>
        <path d="M ${(-rx * 0.72).toFixed(2)} 0 L 0 ${(ry * 1.25 + 8).toFixed(2)} L ${(rx * 0.72).toFixed(2)} 0 Z" fill="${color}" opacity="0.28"/>
        <ellipse rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="${color}" fill-opacity="0.76" stroke="#d8c9ae" stroke-opacity="0.46" stroke-width="1.2"/>
        <ellipse rx="${(rx * 0.72).toFixed(2)}" ry="${(ry * 0.72).toFixed(2)}" fill="none" stroke="#102c3a" stroke-opacity="0.34" stroke-width="1"/>
        <ellipse rx="${(rx * 0.42).toFixed(2)}" ry="${(ry * 0.42).toFixed(2)}" fill="none" stroke="#f4eee0" stroke-opacity="0.22" stroke-width="0.8"/>
      </g>`;
    }).join('');
    const destinationMarkup = destinations.map(destination => {
      const [x, y] = destination.point;
      const [labelX, labelY, anchor, leaderPath] = LABEL_PLACEMENTS[destination.index];
      const leaderEndX = labelX + (anchor === 'start' ? -4 : 4);
      const leader = leaderPath || `M 0 0 L ${leaderEndX} ${labelY - 4}`;
      return `<g id="atlas-dest-${destination.index}" class="atlas-destination" data-landmark="${destination.index}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})" role="button" tabindex="0" aria-label="Travel to ${escapeHtml(destination.name)}">
        <title>${escapeHtml(destination.name)}</title>
        <path d="${leader}" class="atlas-leader" fill="none"/>
        <circle r="25" fill="transparent" stroke="none"/>
        <circle class="atlas-marker" r="11" fill="#102c3a" stroke="#e5b65c" stroke-width="1.5"/>
        <path class="atlas-marker-gem" d="M 0 -6 L 6 0 L 0 6 L -6 0 Z" fill="#e5b65c"/>
        <text x="${labelX}" y="${labelY}" text-anchor="${anchor}" class="atlas-label">${escapeHtml(destination.name)}</text>
      </g>`;
    }).join('');
    const [playerX, playerY] = project(cameraPos);
    const heading = Math.atan2(cameraForward[0], -cameraForward[2]) * 180 / Math.PI;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Real island layout chart">
      <defs>
        <radialGradient id="atlas-bg" cx="46%" cy="42%" r="78%"><stop offset="0" stop-color="#214b55"/><stop offset="0.65" stop-color="#153744"/><stop offset="1" stop-color="#0b2331"/></radialGradient>
        <pattern id="atlas-grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M 50 0 H 0 V 50" fill="none" stroke="#d8c9ae" stroke-opacity="0.055" stroke-width="1"/></pattern>
      </defs>
      <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#atlas-bg)"/>
      <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#atlas-grid)"/>
      <path d="M 40 486 C 230 420 330 520 520 464 S 820 410 970 472" fill="none" stroke="#d8c9ae" stroke-opacity="0.10" stroke-width="1.2"/>
      <path d="M 20 512 C 230 446 350 548 540 490 S 830 440 980 500" fill="none" stroke="#d8c9ae" stroke-opacity="0.07" stroke-width="1"/>
      <g>${islandMarkup}</g>
      <line id="atlas-route" x1="0" y1="0" x2="0" y2="0" stroke="#ffe49a" stroke-width="2" stroke-dasharray="7 7" stroke-opacity="0.85" style="display:none"/>
      <g>${destinationMarkup}</g>
      <g transform="translate(884 92)" class="atlas-compass" aria-label="Compass">
        <circle r="47" fill="#102c3a" fill-opacity="0.58" stroke="#d8c9ae" stroke-opacity="0.52"/>
        <circle r="34" fill="none" stroke="#d8c9ae" stroke-opacity="0.28"/>
        <path d="M 0 -39 L 6 -6 L 39 0 L 6 6 L 0 39 L -6 6 L -39 0 L -6 -6 Z" fill="none" stroke="#e5b65c" stroke-width="1.4"/>
        <path d="M 0 -31 L 5 0 L 0 31 L -5 0 Z" fill="#e5b65c" opacity="0.82"/>
        <text x="0" y="-55" text-anchor="middle" class="atlas-compass-text">N</text>
        <text x="58" y="4" text-anchor="middle" class="atlas-compass-text">E</text>
        <text x="0" y="66" text-anchor="middle" class="atlas-compass-text">S</text>
        <text x="-58" y="4" text-anchor="middle" class="atlas-compass-text">W</text>
      </g>
      <g id="atlas-player" transform="translate(${playerX.toFixed(2)} ${playerY.toFixed(2)}) rotate(${heading.toFixed(2)})">
        <circle r="16" fill="#ffe49a" opacity="0.14"/>
        <path d="M 0 -11 L 8 9 L 0 5 L -8 9 Z" fill="#ffe49a" stroke="#102c3a" stroke-width="1.5"/>
        <text x="15" y="-13" class="atlas-player-label">YOU</text>
      </g>
    </svg>`;
    return { svg, destinations };
  }

  return { render, project };
}
