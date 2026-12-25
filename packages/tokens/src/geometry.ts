/**
 * Geometry of the MAQAM details, as plain SVG path data shared by the app, the admin console, the site and the
 * asset scripts. Everything comes from two figures of the same tiling: the eight-pointed star, and the pointed
 * cross left between four stars.
 */
const f = (n: number) => Number(n.toFixed(2));

/** Eight-pointed star (two squares turned by 45°) around a centre. */
export function starPath(cx: number, cy: number, radius: number): string {
  const inner = radius * 0.7654;
  return `M${Array.from({ length: 16 }, (_, k) => {
    const r = k % 2 ? inner : radius;
    const t = (k * Math.PI) / 8;
    return `${f(cx + r * Math.cos(t))} ${f(cy + r * Math.sin(t))}`;
  }).join('L')}Z`;
}

const CROSS = [[0, -0.5], [0.1464, -0.3536], [0.1464, -0.1464], [0.3536, -0.1464], [0.5, 0], [0.3536, 0.1464], [0.1464, 0.1464], [0.1464, 0.3536], [0, 0.5], [-0.1464, 0.3536], [-0.1464, 0.1464], [-0.3536, 0.1464], [-0.5, 0], [-0.3536, -0.1464], [-0.1464, -0.1464], [-0.1464, -0.3536]] as const;

/** The opening between four neighbouring stars of the lattice. Only ever drawn as part of the lattice, never alone. */
export function crossPath(cx: number, cy: number, cell: number, scale = 1): string {
  return `M${CROSS.map(([x, y]) => `${f(cx + x * cell * scale)} ${f(cy + y * cell * scale)}`).join('L')}Z`;
}

/** Four-centred arch: tight shoulders, then a nearly straight rise to a calm point. `extend` continues the jambs below. */
export function archPath(width: number, height: number, shoulder: number, extend = 0): string {
  const [w, h, r] = [width, height + extend, Math.min(shoulder, height)];
  return `M0 ${f(h)}V${f(r)}C0 ${f(r * 0.44)} ${f(w * 0.17)} ${f(r * 0.23)} ${f(w / 2)} 0C${f(w * 0.83)} ${f(r * 0.23)} ${f(w)} ${f(r * 0.44)} ${f(w)} ${f(r)}V${f(h)}Z`;
}

/**
 * Light that came through a mashrabiya: a field of stars and crosses slanted by `angle` degrees, as one path. Fill it
 * with a gradient that fades to nothing (Wall in the app), so no mask or blur is needed.
 */
export function latticePath(width: number, height: number, cell: number, angle: number): string {
  const slope = Math.tan((angle * Math.PI) / 180);
  const tall = cell * 1.12;
  const slant = (d: string) => d.replace(/([ML])(-?[\d.]+) (-?[\d.]+)/g, (_m, c: string, x: string, y: string) => `${c}${x} ${f(Number(y) * 1.12 + Number(x) * slope)}`);
  const drop = Math.max(0, -slope * width);
  const rise = Math.max(0, slope * width);
  let d = '';
  for (let i = 0; i * cell < width; i++) {
    for (let j = -Math.ceil(rise / tall); j * tall < height + drop; j++) {
      const y = j * tall + (i + 0.5) * cell * slope;
      if (y > height + tall || y < -2 * tall) continue;
      d += slant(starPath((i + 0.5) * cell, (j + 0.5) * cell, cell * 0.43)) + slant(crossPath(i * cell, j * cell, cell, 0.8));
    }
  }
  return d;
}

/** The star of eight folded dressings, one path per dressing, in a 200 × 200 box. The loader renews one at a time. */
export function dressingPaths(gap = 6, inner = 36, skew = 26): string[] {
  const R = 95;
  const q = R * 0.7654;
  const at = (r: number, a: number): [number, number] => [100 + r * Math.cos((a * Math.PI) / 180), 100 + r * Math.sin((a * Math.PI) / 180)];
  const cut = (u: [number, number], v: [number, number], side: 1 | -1): [[number, number], [number, number]] => {
    const [dx, dy] = [v[0] - u[0], v[1] - u[1]];
    const l = Math.hypot(dx, dy);
    const [nx, ny] = [((-dy / l) * gap * side) / 2, ((dx / l) * gap * side) / 2];
    return [[u[0] + nx, u[1] + ny], [v[0] + nx, v[1] + ny]];
  };
  return Array.from({ length: 8 }, (_, k) => {
    const a = k * 45 - 90;
    const [a1, b1] = cut(at(q, a - 22.5), at(inner, a - 22.5 + skew), -1);
    const [a2, b2] = cut(at(q, a + 22.5), at(inner, a + 22.5 + skew), 1);
    return `M${[a1, at(R, a), a2, b2, b1].map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
  });
}
