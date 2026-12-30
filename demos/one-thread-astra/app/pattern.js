export const COUNT = 160;
export const DIAMETER = 300;
export const SIZE = 224;
export const LIMIT = 2400;

export const pins = Array.from({ length: COUNT }, (_, number) => {
  const angle = number * (2 * Math.PI / COUNT);
  return [Math.sin(angle), -Math.cos(angle)];
});

export function lengthInMeters(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const [x, y] = pins[path[i - 1]];
    const [u, v] = pins[path[i]];
    total += Math.hypot(u - x, v - y) * DIAMETER / 2;
  }
  return total / 1000;
}

export function sequence(path) {
  return 'step,pin\r\n' + path.map((n, i) => i + ',' + n).join('\r\n') + '\r\n';
}

export function template() {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="340mm" height="360mm" viewBox="0 0 340 360">',
    '<title>One Thread — 160 pins on a 300 mm circle</title>',
    '<rect width="340" height="360" fill="white"/>',
    '<g fill="#191919" text-anchor="middle" font-family="sans-serif">',
    '<text x="170" y="6" font-size="3.5">TOP</text>',
    '<circle id="pin-circle" cx="170" cy="170" r="150" fill="none" stroke="#777" stroke-width=".15"/>',
    '<path d="M20 170H320M170 20V320" fill="none" stroke="#999" stroke-dasharray="2 2" stroke-width=".13"/>',
    '<path d="M23 170l4 -1.3v2.6zM317 170l-4 -1.3v2.6z"/>',
    '<text x="170" y="162" font-size="6">One Thread</text>',
    '<text x="170" y="178" font-size="4">Ø 300 mm · 160 pins · start at 0</text>',
    '<g id="centers" stroke="#191919" stroke-width=".18" font-size="2.85">'
  ];
  for (const [i, [x, y]] of pins.entries()) {
    const cx = (170 + x * 150).toFixed(4);
    const cy = (170 + y * 150).toFixed(4);
    const lx = (170 + x * 156).toFixed(4);
    const ly = (171 + y * 156).toFixed(4);
    // Radial labels keep adjacent three-digit numbers comfortably separated.
    const angle = (i * 360 / COUNT + 90) % 180 - 90;
    svg.push(
      '<circle id="pin-' + i + '" cx="' + cx + '" cy="' + cy + '" r=".55" fill="white"/>',
      '<path d="M' + cx + ' ' + cy + 'm-.9 0h1.8m-.9 -.9v1.8"/>',
      '<text x="' + lx + '" y="' + ly + '" stroke="none" transform="rotate(' + angle +
        ' ' + lx + ' ' + (ly - 1) + ')">' + i + '</text>'
    );
  }
  svg.push(
    '</g>',
    '<path id="scale-check" d="M145 340H195M145 337V343M195 337V343" stroke="#191919" stroke-width=".3"/>',
    '<text x="170" y="348" font-size="3.6">50 mm scale check · Print at 100%</text>',
    '</g></svg>'
  );
  return svg.join('\n');
}
