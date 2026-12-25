/**
 * Shapes of the interface as plain SVG path data, shared by the app, the admin console, the site and the asset
 * scripts. They come from two things only: Arabic letters cut with a reed pen, and gauze. No star lattices, no arches.
 */
const f = (n: number) => Number(n.toFixed(2));

/**
 * The stem of an Arabic letter: the pen leaves its top slanted, higher on the right, and the foot turns once at the
 * lower right. Frames of portraits, doors and panels. `foot` 0 lets it stand on an edge.
 */
export function stemPath(width: number, height: number, cut = width * 0.2, foot = width * 0.12): string {
  const [w, h, r] = [f(width), f(height), f(Math.min(foot, height / 2))];
  return `M0 ${h}V${f(cut)}L${w} 0V${f(h - r)}${r ? `Q${w} ${h} ${f(w - r)} ${h}` : ''}Z`;
}

/** The dot of an Arabic letter as the reed pen makes it. Marks the open tab, the days with visits, dividers. */
export function nuqtaPath(cx: number, cy: number, radius: number): string {
  return `M${f(cx)} ${f(cy - radius)}L${f(cx + radius)} ${f(cy)} ${f(cx)} ${f(cy + radius)} ${f(cx - radius)} ${f(cy)}Z`;
}

/** Five-pointed star for ratings, and for nothing else. */
export function starPath(cx: number, cy: number, radius: number): string {
  return `M${Array.from({ length: 10 }, (_, k) => {
    const r = k % 2 ? radius * 0.46 : radius;
    const t = -Math.PI / 2 + (k * Math.PI) / 5;
    return `${f(cx + r * Math.cos(t))} ${f(cy + r * Math.sin(t))}`;
  }).join('L')}Z`;
}

/** The edge of a roll of gauze seen from its end, wound outwards from `inner` to `outer`, as smooth curves. */
export function spiralPath(cx: number, cy: number, inner: number, outer: number, turns: number, start = 90): string {
  const total = turns * 2 * Math.PI;
  const n = Math.max(1, Math.round(turns * 12));
  const h = total / n / 3;
  const grow = (outer - inner) / total;
  const at = (i: number) => {
    const a = (start * Math.PI) / 180 + (total * i) / n;
    const r = inner + ((outer - inner) * i) / n;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return { x: cx + r * c, y: cy + r * s, u: grow * c - r * s, v: grow * s + r * c };
  };
  let d = `M${f(at(0).x)} ${f(at(0).y)}`;
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)];
    d += `C${f(p.x + p.u * h)} ${f(p.y + p.v * h)} ${f(q.x - q.u * h)} ${f(q.y - q.v * h)} ${f(q.x)} ${f(q.y)}`;
  }
  return d;
}

/**
 * One turn of gauze round something of this width, seen from the front: the strip, its two ends folding behind, and
 * the stitches along both edges. `y` is the upper edge at the right side.
 */
export function wrapPaths(width: number, y: number, thickness: number, rise = width * 0.2, out = width * 0.06): { front: string; back: string; stitches: string } {
  const [w, t] = [width, thickness];
  const over = (rise * out) / w;
  const inset = Math.max(2, t * 0.19);
  const line = (dy: number) => `M${f(-out + 2)} ${f(y + rise + dy)}L${f(w + out - 2)} ${f(y - over + dy)}`;
  return {
    front: `M${f(-out)} ${f(y + rise + over)}L${f(w + out)} ${f(y - over)}V${f(y - over + t)}L${f(-out)} ${f(y + rise + over + t)}Z`,
    back: `M${f(-out)} ${f(y + rise + over)}L0 ${f(y + rise)}V${f(y + rise + t)}L${f(-out)} ${f(y + rise + t - out)}ZM${f(w + out)} ${f(y + out)}L${f(w)} ${f(y)}V${f(y + t)}L${f(w + out)} ${f(y + t - over)}Z`,
    stitches: line(inset) + line(t - inset),
  };
}
