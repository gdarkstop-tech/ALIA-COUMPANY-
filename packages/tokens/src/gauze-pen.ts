/**
 * Gauze laid by a reed pen. A strip of cloth follows a line while its edge keeps the angle of the pen, exactly as a
 * broad pen writes an Arabic letter: wide where it turns across the pen, thin where it runs along it. The threads of
 * the cloth follow the stroke, so it reads as gauze and as handwriting at once.
 *
 * It draws the letter of the welcome screen and one quiet sweep behind the top of each home screen. A sweep is not a
 * letter or a word: there is nothing in it to be read.
 */
export type PenPart = {
  /** Start point, then cubic curves: x, y, (c1x, c1y, c2x, c2y, x, y)… */
  line: readonly number[];
  width: number;
  /** Angle of the pen's edge, in degrees from the horizontal. */
  angle: number;
  /** The share of the stroke over which it grows at its start and thins at its end. */
  taper?: readonly [start: number, end: number];
};
export type PenDrawing = { box: readonly [width: number, height: number]; parts: readonly PenPart[] };
export type PenPaths = { cloth: string; threads: string; edges: string };

const f = (n: number) => Number(n.toFixed(1));

function samples(line: readonly number[], step: number): [number, number][] {
  const out: [number, number][] = [[line[0]!, line[1]!]];
  for (let i = 2; i + 5 < line.length; i += 6) {
    const [x0, y0] = out[out.length - 1]!;
    const [ax, ay, bx, by, x, y] = line.slice(i, i + 6) as [number, number, number, number, number, number];
    const length = Math.hypot(ax - x0, ay - y0) + Math.hypot(bx - ax, by - ay) + Math.hypot(x - bx, y - by);
    const n = Math.max(6, Math.round(length / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      out.push([p * x0 + q * ax + r * bx + s * x, p * y0 + q * ay + r * by + s * y]);
    }
  }
  return out;
}

/** `weft`: distance between threads across the strip; `warp`: number of gaps between threads along it. */
export function penPaths(part: PenPart, { weft = 7, warp = 9 }: { weft?: number; warp?: number } = {}): PenPaths {
  return strip(samples(part.line, weft), part, warp);
}

/** The line of a strip as `n` points that lie equally far apart, so that two letters can be laid point on point. */
function even(line: readonly number[], n: number): [number, number][] {
  const pts = samples(line, 3);
  const run = [0];
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const whole = run[run.length - 1]!;
  let k = 1;
  return Array.from({ length: n }, (_, i) => {
    const at = (whole * i) / (n - 1);
    while (k < pts.length - 1 && run[k]! < at) k++;
    const t = (at - run[k - 1]!) / (run[k]! - run[k - 1]! || 1);
    return [pts[k - 1]![0] + t * (pts[k]![0] - pts[k - 1]![0]), pts[k - 1]![1] + t * (pts[k]![1] - pts[k - 1]![1])] as [number, number];
  });
}

/** One letter turning into the other: the same strips of gauze, moved. `t` goes from 0 (the first) to 1 (the second). */
export function penBetween(from: PenDrawing, to: PenDrawing, { points = 64, warp = 6 }: { points?: number; warp?: number } = {}): (t: number) => PenPaths[] {
  const pairs = from.parts.map((a, i) => ({ a, b: to.parts[i]!, p: even(a.line, points), q: even(to.parts[i]!.line, points) }));
  return (t) =>
    pairs.map(({ a, b, p, q }) => {
      const mix = (x: number, y: number) => x + (y - x) * t;
      const ends = (e: 0 | 1) => mix(a.taper?.[e] ?? 0, b.taper?.[e] ?? 0);
      return strip(p.map(([x, y], i) => [mix(x, q[i]![0]), mix(y, q[i]![1])]), { width: mix(a.width, b.width), angle: mix(a.angle, b.angle), taper: [ends(0), ends(1)] }, warp);
    });
}

function strip(pts: [number, number][], { width, angle, taper = [0, 0] }: Omit<PenPart, 'line'>, warp: number): PenPaths {
  const last = pts.length - 1;
  const a = (angle * Math.PI) / 180;
  const [nx, ny] = [Math.cos(a), -Math.sin(a)];
  const half = pts.map((_, i) => {
    const t = i / last;
    let k = 1;
    if (taper[0] && t < taper[0]) k = 0.35 + 0.65 * Math.sin(((t / taper[0]) * Math.PI) / 2);
    if (taper[1] && t > 1 - taper[1]) k = Math.min(k, 0.12 + 0.88 * Math.sin((((1 - t) / taper[1]) * Math.PI) / 2));
    return (width * k) / 2;
  });
  const at = (i: number, q: number) => `${f(pts[i]![0] + nx * half[i]! * q)} ${f(pts[i]![1] + ny * half[i]! * q)}`;
  const along = (q: number) => pts.map((_, i) => `${i ? 'L' : 'M'}${at(i, q)}`).join('');
  let cloth = '';
  let threads = '';
  for (let i = 1; i <= last; i++) {
    // All pieces turn the same way, so the cloth stays whole where the strip crosses itself.
    const s = (pts[i]![0] - pts[i - 1]![0]) * ny - (pts[i]![1] - pts[i - 1]![1]) * nx > 0 ? 1 : -1;
    cloth += `M${at(i - 1, s)}L${at(i, s)}L${at(i, -s)}L${at(i - 1, -s)}Z`;
  }
  for (let q = 1; q < warp; q++) threads += along(-1 + (2 * q) / warp);
  for (let i = 0; i <= last; i++) threads += `M${at(i, 1)}L${at(i, -1)}`;
  return { cloth, threads, edges: along(1) + along(-1) };
}

/** غ without its dot: the dot is the roll the gauze came from. */
export const ghayn: PenDrawing & { dot: readonly [x: number, y: number, r: number] } = {
  box: [390, 690],
  dot: [196, 62, 31],
  parts: [
    { line: [296, 196, 258, 132, 146, 132, 134, 206, 128, 262, 206, 278, 318, 256], width: 68, angle: 58 },
    { line: [318, 256, 176, 284, 58, 372, 58, 502, 58, 640, 196, 678, 356, 596], width: 68, angle: 58, taper: [0, 0.3] },
  ],
};

/** D of Dress, written the same way with the pen of Latin letters. */
export const dee: PenDrawing & { dot: readonly [x: number, y: number, r: number] } = {
  box: [390, 690],
  dot: [70, 86, 31],
  parts: [
    { line: [96, 176, 92, 320, 92, 460, 84, 604], width: 74, angle: 34 },
    { line: [44, 196, 180, 120, 344, 190, 344, 392, 344, 560, 210, 640, 52, 604], width: 74, angle: 34, taper: [0.1, 0] },
  ],
};

/** The sweep on each wall, drawn for a right-to-left page and mirrored for English. It keeps clear of the words. */
export const sweeps: Record<'doctor' | 'nurse' | 'patient' | 'store' | 'ad' | 'corner', PenDrawing> = {
  doctor: { box: [390, 270], parts: [{ line: [30, -60, -50, 90, 10, 262, 170, 266, 290, 270, 400, 262, 450, 236], width: 100, angle: 56 }] },
  nurse: { box: [390, 170], parts: [{ line: [-60, 40, 10, 66, 36, 150, 170, 214], width: 92, angle: 62 }] },
  patient: { box: [390, 270], parts: [{ line: [-60, 176, 40, 160, 126, 96, 150, -60], width: 84, angle: 44 }] },
  store: { box: [390, 250], parts: [{ line: [-60, 150, 30, 256, 160, 268, 440, 246], width: 72, angle: 60 }] },
  corner: { box: [390, 220], parts: [{ line: [-60, 60, 10, 84, 60, 40, 84, -60], width: 74, angle: 40 }] },
  ad: { box: [360, 130], parts: [{ line: [-50, 30, 20, 40, 60, 120, 190, 158], width: 80, angle: 60 }] },
};
