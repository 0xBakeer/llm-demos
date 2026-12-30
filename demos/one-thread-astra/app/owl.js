// A front-facing great horned owl. All tones are darkness, from paper (0) to ink (1).
const clamp = t => Math.max(0, Math.min(1, t));

function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function noise(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function grain(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smooth(0, 1, x - i);
  const v = smooth(0, 1, y - j);
  return mix(mix(noise(i,j), noise(i+1,j), u), mix(noise(i,j+1), noise(i+1,j+1), u), v);
}

function plumage(x, y) {
  const row = Math.floor(y);
  const f = x + row * .5;
  const col = Math.floor(f);
  const u = (f - col) * 2 - 1;
  const v = y - row;
  const barb = Math.abs(u) + .3 * Math.sin(24 * v + Math.abs(u) * 10);
  return smooth(.86, .35, barb + v * v * .6) * (.5 + .5 * noise(col,row));
}

function portrait(sx, y) {
  const x = Math.abs(sx);
  const speckle = grain(sx * 111, y * 111);
  const wisp = grain((sx + sx * y * .3) * 85, y * 26);
  const rough = (wisp - .5) * .028 + (speckle - .5) * .014;

  // Shoulders and flecked breast.
  const chest = y - .42 - .42 * x * x;
  const bib = y + .48 * x * x + rough;
  const feathers = plumage(8 * x - y * .4, 6.8 * bib);
  let d = (.10 + .54 * feathers + .14 * wisp + .21 * smooth(.21, .5, x))
    * smooth(-.12, .08, chest);
  d *= 1 - .6 * smooth(.83, 1, y);

  // The head and the two swept ear tufts.
  const skull = Math.hypot(x * .96, (y + .045) * 1.025) + rough;
  const head = smooth(.732, .705, skull);
  const brow = -.192 - .94 * x + .47 * x * x;
  const upper = -.223 - .681 * x;
  const tip = .702 + (y + .7) * .18;
  const horn = smooth(upper - .02, upper + .02, y + rough)
    * smooth(tip, tip - .044, x + rough) * smooth(-.17, -.34, y);
  let base = .76 + .2 * wisp + .15 * (speckle - .5);
  const crown = y + .68 - .67 * x * x;
  base -= smooth(-.02, .08, crown) * smooth(.49, .21, crown)
    * (.34 + .55 * plumage(16 * x + y, crown * 9));
  d = mix(d, base, Math.max(head, horn));

  const dx = x - .319;
  const dy = y + .082;
  const r = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const rays = grain(angle * 31, r * 9);
  const disk = Math.hypot(dx, dy * .77) + .026 * (rays - .5);
  const edge = disk + .13 * (y - .18) * x;
  // Dark border around each facial disc and radiating cheek feathers.
  let cheek = .13 + .33 * rays + .1 * speckle;
  cheek += .57 * smooth(.264, .221, r) + .47 * smooth(.315, .349, edge);
  cheek += .26 * smooth(.15, .55, x) - .16 * smooth(.13, .36, y);
  cheek -= .22 * smooth(.32, .06, x);
  d = mix(d, cheek, smooth(.384, .34, edge) * smooth(-.32, -.08, y));
  d = mix(d, .08 + .52 * rays + .17 * wisp,
    smooth(.54,.44,disk) * smooth(.36,.421,disk) * smooth(.05,.21,y) * head);
  d = mix(d, .995, smooth(.294,.218,r));

  // The white ridges framing the eyes come to a point over the bill.
  const ridge = y - brow + rough + .024 * (grain(x * 35, (y - brow) * 62) - .5);
  const flare = smooth(.71, .51, x) * smooth(.009, .116, -y);
  d = mix(d, .01 + .11 * wisp, smooth(-.21, -.106, ridge) * smooth(.005,-.017,ridge) * flare);
  d = mix(d, .95 + .05 * speckle, smooth(-.01,.018,ridge)
    * smooth(.207,.083,ridge) * smooth(.705,.634,x)*smooth(tip,tip-.03,x+rough));

  // Light irises with a limbal ring, deep pupils and reflected highlights.
  const lid = -.052 - .84 * x + .36 * x * x;
  if (r < .219 && y > lid) {
    d = .995;
    let iris = .002 + .05 * grain(angle * 32, r * 6) + .05 * smooth(.05, -.126, dy);
    iris += .43 * smooth(.183, .208, r) + .23 * smooth(.128, .099, r);
    d = mix(d, iris, smooth(.197,.19,r));
    d = mix(d, 1, smooth(.112,.104,Math.hypot(dx + .009,dy + .003)));
    d = mix(d, 1, smooth(lid + .042,lid,y));
    const glint = Math.hypot(dx + Math.sign(sx) * .042, dy + .045);
    d = mix(d, .005, smooth(.029,.023,glint));
  }

  // Pale whiskers and a curved, sharply tapered beak.
  const veil = .08 + .51 * (y + .018) + rough;
  const white = smooth(veil + .07, veil - .02, x)
    * smooth(-.08, .036, y) * smooth(.53,.393,y + x * .19);
  d = mix(d, .022 + .13 * wisp, white);
  const bill = .113 * Math.sqrt(clamp((y + .052) / .145)) - .425 * Math.max(0,y - .093);
  if (x < bill && y > -.059 && y < .412) {
    d = 1 - .065 * smooth(.06,.0,x) * smooth(.28,.11,y)
      - .224 * smooth(.016,.0,Math.abs(sx + .035 - .09*y)) * smooth(.24,.08,y);
  }
  return clamp(d + .045 * (speckle - .5));
}

export function owl(size) {
  const target = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (2 * i + 1) / size - 1;
      const y = (2 * j + 1) / size - 1;
      target[j * size + i] = Math.round(portrait(x, y) * 255);
    }
  }
  return target;
}
