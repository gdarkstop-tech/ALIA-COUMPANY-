import type { ScanCircle, ScanCoin, ScanPoint, ScanSuggestion } from '@ghayarly/shared';
import { scanCurve } from '@ghayarly/shared';
import * as jpeg from 'jpeg-js';

/**
 * Finding the edge of a wound on a photo (ADR 0037). Colour arithmetic on our own server: no trained model, nothing sent
 * anywhere. The person taps inside the wound; everything coloured like the taps and unlike the skin around becomes the
 * proposed area, and its edge the proposed line. The person moves the line where it is wrong: what is stored is what they
 * confirmed, never this proposal by itself.
 */
const WORK_SIDE = 220;

type Lab = { width: number; height: number; l: Float32Array; a: Float32Array; b: Float32Array };

const linear = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** The photo at working size, in CIE L*a*b*: distances between colours follow what the eye sees. */
function toLab(img: { width: number; height: number; data: Uint8Array }): Lab {
  const scale = Math.min(1, WORK_SIDE / Math.max(img.width, img.height));
  const width = Math.max(8, Math.round(img.width * scale));
  const height = Math.max(8, Math.round(img.height * scale));
  const n = width * height;
  const out: Lab = { width, height, l: new Float32Array(n), a: new Float32Array(n), b: new Float32Array(n) };
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * img.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * img.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / width));
      let [r, g, b, k] = [0, 0, 0, 0];
      for (let v = y0; v < y1; v++) {
        for (let u = x0; u < x1; u++) {
          const o = (v * img.width + u) * 4;
          r += linear[img.data[o]!]!;
          g += linear[img.data[o + 1]!]!;
          b += linear[img.data[o + 2]!]!;
          k++;
        }
      }
      r /= k;
      g /= k;
      b /= k;
      const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
      const fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
      const fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
      const i = y * width + x;
      out.l[i] = 116 * fy - 16;
      out.a[i] = 500 * (fx - fy);
      out.b[i] = 200 * (fy - fz);
    }
  }
  return smooth(out);
}

/** A 5×5 average: hair, pores and JPEG noise do not get a vote. */
function smooth(m: Lab): Lab {
  const pass = (src: Float32Array) => {
    const { width: w, height: h } = m;
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let [s, k] = [0, 0];
        for (let d = -2; d <= 2; d++) if (x + d >= 0 && x + d < w) [s, k] = [s + src[y * w + x + d]!, k + 1];
        tmp[y * w + x] = s / k;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let [s, k] = [0, 0];
        for (let d = -2; d <= 2; d++) if (y + d >= 0 && y + d < h) [s, k] = [s + tmp[(y + d) * w + x]!, k + 1];
        out[y * w + x] = s / k;
      }
    }
    return out;
  };
  return { ...m, l: pass(m.l), a: pass(m.a), b: pass(m.b) };
}

// Lightness counts for less than colour: a shadow across the skin is not an edge of the wound.
const L_WEIGHT = 0.45;
type Colour = [l: number, a: number, b: number];
const apart = (m: Lab, i: number, c: Colour) => ((m.l[i]! - c[0]) * L_WEIGHT) ** 2 + (m.a[i]! - c[1]) ** 2 + (m.b[i]! - c[2]) ** 2;

/** The few colours that stand for a set of pixels (k-means, started from evenly spread samples: the same photo always gives the same answer). */
function palette(m: Lab, pixels: number[], k: number): Colour[] {
  if (!pixels.length) return [];
  const order = [...pixels].sort((p, q) => m.a[p]! - m.a[q]! || p - q);
  let centres: Colour[] = Array.from({ length: Math.min(k, order.length) }, (_, i) => {
    const p = order[Math.floor(((i + 0.5) * order.length) / k)] ?? order[0]!;
    return [m.l[p]!, m.a[p]!, m.b[p]!];
  });
  const step = Math.max(1, Math.floor(pixels.length / 3000));
  for (let round = 0; round < 8; round++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (let s = 0; s < pixels.length; s += step) {
      const p = pixels[s]!;
      let [best, at] = [Infinity, 0];
      centres.forEach((c, i) => {
        const d = apart(m, p, c);
        if (d < best) [best, at] = [d, i];
      });
      const t = sums[at]!;
      t[0]! += m.l[p]!;
      t[1]! += m.a[p]!;
      t[2]! += m.b[p]!;
      t[3]!++;
    }
    centres = centres.flatMap((_, i) => (sums[i]![3]! > 0 ? [[sums[i]![0]! / sums[i]![3]!, sums[i]![1]! / sums[i]![3]!, sums[i]![2]! / sums[i]![3]!] as Colour] : []));
  }
  return centres;
}

/**
 * The skin's colours from the ring around the circle, without the wound's own. A circle drawn too tight leaves a little of
 * the wound outside it: a colour few of the ring's pixels have, and nearer to the wound's colours than to the rest of the skin's.
 */
function skinOnly(m: Lab, ring: number[], around: Colour[], wound: Colour[]): Colour[] {
  const share = around.map(() => 0);
  for (const p of ring) {
    let [best, at] = [Infinity, 0];
    around.forEach((c, i) => {
      const d = apart(m, p, c);
      if (d < best) [best, at] = [d, i];
    });
    share[at]! += 1 / ring.length;
  }
  const between = (p: Colour, q: Colour) => ((p[0] - q[0]) * L_WEIGHT) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  const main = around[share.indexOf(Math.max(...share))]!;
  const kept = around.filter((c, i) => share[i]! > SPILL || wound.every((v) => between(c, v) > between(c, main)));
  return kept.length ? kept : around;
}
const nearest = (m: Lab, i: number, cs: Colour[]) => {
  let best = Infinity;
  for (const c of cs) best = Math.min(best, apart(m, i, c));
  return best;
};

/** Grow (or, on the outside, shrink) a mask by a disc. */
function grow(mask: Uint8Array, w: number, h: number, r: number, value: 0 | 1): Uint8Array {
  const out = mask.slice();
  const disc: XY[] = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 0.5) disc.push([dx, dy]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x] !== value) continue;
      const edge = (x > 0 && mask[y * w + x - 1] !== value) || (x < w - 1 && mask[y * w + x + 1] !== value) || (y > 0 && mask[(y - 1) * w + x] !== value) || (y < h - 1 && mask[(y + 1) * w + x] !== value);
      if (!edge) continue;
      for (const [dx, dy] of disc) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) out[(y + dy) * w + x + dx] = value;
    }
  }
  return out;
}
type XY = [number, number];

/** Pixels of `mask === value` reachable from the starts, side by side. */
function reach(mask: Uint8Array, w: number, h: number, starts: number[], value: 0 | 1): Uint8Array {
  const seen = new Uint8Array(mask.length);
  const stack = starts.filter((s) => mask[s] === value);
  for (const s of stack) seen[s] = 1;
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q >= 0 && q < mask.length && !seen[q] && mask[q] === value) {
        seen[q] = 1;
        stack.push(q);
      }
    }
  }
  return seen;
}
function fillHoles(mask: Uint8Array, w: number, h: number): Uint8Array {
  const rim: number[] = [];
  for (let x = 0; x < w; x++) rim.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) rim.push(y * w, y * w + w - 1);
  const outside = reach(mask, w, h, rim, 0);
  return Uint8Array.from(outside, (v) => (v ? 0 : 1));
}
const count = (m: Uint8Array) => m.reduce((s, v) => s + v, 0);

/** The boundary pixels of the one connected shape in the mask, in order (Moore neighbour tracing). */
function trace(mask: Uint8Array, w: number, h: number): XY[] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  const start = mask.indexOf(1);
  if (start < 0) return [];
  const [sx, sy] = [start % w, Math.floor(start / w)];
  const ring: XY[] = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const path: XY[] = [[sx, sy]];
  let [x, y, from] = [sx, sy, 0];
  for (let guard = 0; guard < w * h * 4; guard++) {
    let moved = false;
    for (let k = 1; k <= 8; k++) {
      const d = (from + k) % 8;
      const [nx, ny] = [x + ring[d]![0], y + ring[d]![1]];
      if (!at(nx, ny)) continue;
      [x, y] = [nx, ny];
      from = (d + 5) % 8;
      moved = true;
      break;
    }
    if (!moved || (x === sx && y === sy)) break;
    path.push([x, y]);
  }
  return path;
}

/** As few points as keep the shape, spread so that each can be taken by a finger. */
function simplify(path: XY[], want: number): XY[] {
  const n = path.length;
  if (n <= want) return path;
  // Smooth the pixel stairs, then keep the points that matter most (Visvalingam: drop the smallest triangle first).
  const reachBy = Math.max(1, Math.round(n / 90));
  let pts: XY[] = path.map((_, i) => {
    let [sx, sy] = [0, 0];
    for (let d = -reachBy; d <= reachBy; d++) {
      const p = path[(i + d + n) % n]!;
      sx += p[0];
      sy += p[1];
    }
    return [sx / (2 * reachBy + 1), sy / (2 * reachBy + 1)];
  });
  const keep = Math.max(1, Math.floor(n / 160));
  pts = pts.filter((_, i) => i % keep === 0);
  const area = (a: XY, b: XY, c: XY) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  while (pts.length > want) {
    let [least, at] = [Infinity, 0];
    for (let i = 0; i < pts.length; i++) {
      const s = area(pts[(i + pts.length - 1) % pts.length]!, pts[i]!, pts[(i + 1) % pts.length]!);
      if (s < least) [least, at] = [s, i];
    }
    pts.splice(at, 1);
  }
  return pts;
}

const decode = (derived: Buffer) => jpeg.decode(derived, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 2 });
type Pixels = { width: number; height: number; data: Uint8Array };

/** The part of the photo around the circle, and the way back from a place on it to a place on the photo. */
function lookAt(img: Pixels, circle: ScanCircle, by: number): { img: Pixels; circle: ScanCircle; back: (x: number, y: number) => ScanPoint } {
  const [cx, cy, r] = [circle.x * img.width, circle.y * img.height, circle.r * img.height * by];
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const width = Math.min(img.width, Math.ceil(cx + r)) - x0;
  const height = Math.min(img.height, Math.ceil(cy + r)) - y0;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) data.set(img.data.subarray(((y + y0) * img.width + x0) * 4, ((y + y0) * img.width + x0 + width) * 4), y * width * 4);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return {
    img: { width, height, data },
    circle: { x: (cx - x0) / width, y: (cy - y0) / height, r: (circle.r * img.height) / height },
    back: (x, y) => ({ x: clamp((x * width + x0) / img.width), y: clamp((y * height + y0) / img.height) }),
  };
}

/**
 * How different each pixel is from the taps' colours, made monotone from the taps outwards: a pixel is reached at the
 * level of the hardest step on the easiest way to it (the way water rises in a basin). Every level is one candidate edge.
 */
function flood(cost: Float32Array, w: number, h: number, starts: number[], blocked: Uint8Array): Float32Array {
  const LEVELS = 256;
  const level = new Float32Array(cost.length).fill(Infinity);
  const queues: number[][] = Array.from({ length: LEVELS }, () => []);
  const slot = (v: number) => Math.min(LEVELS - 1, Math.max(0, Math.floor(v * LEVELS)));
  for (const s of starts) {
    level[s] = 0;
    queues[0]!.push(s);
  }
  for (let k = 0; k < LEVELS; k++) {
    const q = queues[k]!;
    while (q.length) {
      const p = q.pop()!;
      if (slot(level[p]!) < k) continue;
      const x = p % w;
      for (const t of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (t < 0 || t >= cost.length || blocked[t]) continue;
        const v = Math.max(level[p]!, cost[t]!);
        if (v < level[t]!) {
          level[t] = v;
          queues[slot(v)]!.push(t);
        }
      }
    }
  }
  return level;
}

/** The change of `cost` across each pixel, measured a few pixels apart so that soft edges count too. */
function steepness(cost: Float32Array, w: number, h: number, d = 3): Float32Array {
  const out = new Float32Array(cost.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = cost[y * w + Math.min(w - 1, x + d)]! - cost[y * w + Math.max(0, x - d)]!;
      const gy = cost[Math.min(h - 1, y + d) * w + x]! - cost[Math.max(0, y - d) * w + x]!;
      out[y * w + x] = Math.hypot(gx, gy);
    }
  }
  return out;
}

/** Of all the candidate edges, the one along which the colour changes most. */
function bestLevel(cost: Float32Array, w: number, h: number, starts: number[], blocked: Uint8Array, room: number, from: number, to: number): Uint8Array {
  const n = cost.length;
  const level = flood(cost, w, h, starts, blocked);
  const steep = steepness(cost, w, h);
  let [best, mask] = [-1, new Uint8Array(n)];
  for (let s = 0; s < 24; s++) {
    const t = from + ((to - from) * s) / 23;
    let [size, edge, sum] = [0, 0, 0];
    const now = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (level[i]! <= t) now[i] = 1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!now[i]) continue;
        size++;
        const rim = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        // Along the person's circle there is no edge of the wound's own: it counts as none.
        if (rim || !now[i - 1] || !now[i + 1] || !now[i - w] || !now[i + w]) {
          edge++;
          if (!rim && !blocked[i - 1] && !blocked[i + 1] && !blocked[i - w] && !blocked[i + w]) sum += steep[i]!;
        }
      }
    }
    if (size < room * 0.05) continue;
    const score = (sum / Math.max(1, edge)) * Math.pow(size / room, 0.05) * Math.pow((4 * Math.PI * size) / (edge * edge), 0.1);
    if (score > best) [best, mask] = [score, now];
  }
  return mask;
}

// Half-way (0.5) is where a pixel looks as much like the skin as like the wound; the edge is searched around it.
const LEVEL_FROM = 0.3;
const LEVEL_TO = 0.6;
const SPILL = 0.25;

/**
 * The wound inside the person's circle, as a mask at working size. The figures in here were chosen on 100 pictures of the
 * public Foot Ulcer Segmentation Challenge and checked on others (docs/adr/0037-wound-scan.md).
 */
function region(m: Lab, circle: ScanCircle): Uint8Array | null {
  const { width: w, height: h } = m;
  const n = w * h;
  const [cx, cy, r] = [circle.x * w, circle.y * h, circle.r * h];
  const inPixels: number[] = [];
  const ring: number[] = [];
  const starts: number[] = [];
  const blocked = new Uint8Array(n);
  let room = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (d > 1.04) blocked[i] = 1;
      else room++;
      if (d <= 0.25) inPixels.push(i);
      else if (d > 0.97 && d <= 1.35) ring.push(i);
    }
  }
  if (inPixels.length < 9 || ring.length < 9) return null;
  let wound = palette(m, inPixels, 3);
  let around = skinOnly(m, ring, palette(m, ring, 4), wound);
  const cost = new Float32Array(n);
  let mask: Uint8Array = new Uint8Array(n);
  for (let round = 0; round < 3; round++) {
    let [least, first] = [Infinity, -1];
    for (let i = 0; i < n; i++) {
      if (blocked[i]) {
        cost[i] = 1;
        continue;
      }
      const [dw, da] = [Math.sqrt(nearest(m, i, wound)), Math.sqrt(nearest(m, i, around))];
      cost[i] = dw / (dw + da + 1e-3);
    }
    // Start where the wound is surest: the most wound-coloured place near the middle of the circle.
    for (const i of inPixels) if (cost[i]! < least) [least, first] = [cost[i]!, i];
    starts.length = 0;
    for (const i of inPixels) if (cost[i]! < Math.max(LEVEL_FROM, least + 0.02)) starts.push(i);
    if (!starts.length) starts.push(first);
    let next = bestLevel(cost, w, h, starts, blocked, room, LEVEL_FROM, LEVEL_TO);
    const open = Math.max(1, Math.round((circle.r * h) / 30));
    next = Uint8Array.from(grow(grow(next, w, h, open, 0), w, h, open, 1));
    next = Uint8Array.from(largest(next, w, h));
    next = Uint8Array.from(fillHoles(grow(grow(next, w, h, open + 1, 1), w, h, open + 1, 0), w, h));
    if (count(next) < 12) break;
    const same = next.every((v, i) => v === mask[i]);
    mask = next;
    if (same) break;
    // Learn again: the wound's colours from well inside the edge, the skin's from just outside it.
    const core = grow(mask, w, h, 2, 0);
    const halo = grow(mask, w, h, Math.max(5, Math.round(r * 0.5)), 1);
    const gap = grow(mask, w, h, 2, 1);
    const inner: number[] = [];
    const outer: number[] = [];
    for (let i = 0; i < n; i++) {
      if (core[i]) inner.push(i);
      else if (halo[i] && !gap[i]) outer.push(i);
    }
    if (inner.length < 9 || outer.length < 9) break;
    wound = palette(m, inner, 3);
    around = palette(m, outer, 4);
  }
  return count(mask) ? mask : null;
}

/** The biggest connected part of a mask. */
function largest(mask: Uint8Array, w: number, h: number): Uint8Array {
  const left = mask.slice();
  let [best, size] = [new Uint8Array(mask.length) as Uint8Array, 0];
  for (let i = left.indexOf(1); i >= 0; i = left.indexOf(1, i)) {
    const part = reach(left, w, h, [i], 1);
    const k = count(part);
    if (k > size) [best, size] = [part, k];
    for (let p = i; p < left.length; p++) if (part[p]) left[p] = 0;
  }
  return best;
}

function edgeContrast(m: Lab, mask: Uint8Array): number {
  const { width: w, height: h } = m;
  const [inner, outer] = [grow(mask, w, h, 3, 0), grow(mask, w, h, 4, 1)];
  const [sin, sout] = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < mask.length; i++) {
    const t = mask[i] && !inner[i] ? sin : !mask[i] && outer[i] ? sout : null;
    if (!t) continue;
    t[0]! += m.l[i]!;
    t[1]! += m.a[i]!;
    t[2]! += m.b[i]!;
    t[3]!++;
  }
  if (!sin[3] || !sout[3]) return 0;
  return Math.hypot(...[0, 1, 2].map((k) => sin[k]! / sin[3]! - sout[k]! / sout[3]!));
}

/** Area of the shape as a share of the shape with its bays filled (its convex hull): 1 for an oval, low for scattered patches. */
function solid(path: XY[], size: number): number {
  const pts = [...path].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list: XY[]) => {
    const out: XY[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const hull = [...half(pts), ...half(pts.reverse())];
  const double = hull.reduce((s, p, i) => s + p[0] * hull[(i + 1) % hull.length]![1] - hull[(i + 1) % hull.length]![0] * p[1], 0);
  return Math.min(1, size / Math.max(1, Math.abs(double) / 2));
}

/** One look: the shape inside the circle, and how far it can be believed. Only the circle and a little around it is read, so a small wound on a wide photo still gets the full working size. */
function look(img: Pixels, circle: ScanCircle) {
  const view = lookAt(img, circle, 1.5);
  const m = toLab(view.img);
  const mask = region(m, view.circle);
  if (!mask) return null;
  const path = trace(mask, m.width, m.height);
  const [cx, cy, r] = [view.circle.x * m.width, view.circle.y * m.height, view.circle.r * m.height];
  // The share of its edge that is only the person's circle: the wound goes on past it.
  const cut = path.filter(([x, y]) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > r * 0.98).length / path.length;
  const size = count(mask);
  return { view, m, mask, path, cut, solid: solid(path, size), fills: size / (Math.PI * r * r) };
}

// When to look again, with how much larger a circle, and how much better the new shape must be. Chosen like the levels above.
const LOOKS = [1, 1.25, 1.5];
const [CUT, SOLID, FILLS, GAIN] = [0.25, 0.72, 0.15, 0.25];

/** A circle drawn smaller than the wound is a common slip: the look is repeated with a larger one, and the better shape is kept. */
export function suggestOutline(derived: Buffer, circle: ScanCircle, points = 18): ScanSuggestion {
  const img = decode(derived);
  let best: (NonNullable<ReturnType<typeof look>> & { small: number; good: number }) | null = null;
  for (const by of LOOKS) {
    const now = look(img, { ...circle, r: circle.r * by });
    if (!now) continue;
    // Against the circle as drawn: a patch far smaller than it is a part of the wound, not the wound.
    const small = Math.max(0, 1 - (now.fills * by * by) / FILLS);
    const good = now.solid - now.cut - small;
    if (!best || good > best.good + GAIN) best = { ...now, small, good };
    if (best.cut < CUT && best.solid > SOLID && best.small === 0) break;
  }
  const path = best ? simplify(best.path, points) : [];
  if (!best || path.length < 6) return { outline: null, reason: 'NOT_FOUND' };
  const { m, view } = best;
  const outline = path.map(([x, y]) => view.back((x + 0.5) / m.width, (y + 0.5) / m.height));
  const sure = edgeContrast(m, best.mask) >= 10 && best.cut < CUT && best.solid > SOLID && best.small === 0;
  return { outline, edge: sure ? 'CLEAR' : 'WEAK' };
}

/** Centre, half-axes and direction of a shape, read as a filled ellipse; `fills` is 1 when it really is one. */
function ellipse(mask: Uint8Array, w: number) {
  const size = count(mask);
  let [sx, sy] = [0, 0];
  for (let i = 0; i < mask.length; i++) if (mask[i]) [sx, sy] = [sx + (i % w), sy + Math.floor(i / w)];
  const [cx, cy] = [sx / size, sy / size];
  let [xx, yy, xy] = [0, 0, 0];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const [dx, dy] = [(i % w) - cx, Math.floor(i / w) - cy];
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  const mean = (xx + yy) / 2 / size;
  const diff = Math.hypot((xx - yy) / 2, xy) / size;
  // For a filled ellipse each half-axis is twice the square root of its second moment.
  const major = 2 * Math.sqrt(mean + diff);
  const minor = 2 * Math.sqrt(Math.max(0, mean - diff));
  return { size, cx, cy, major, minor, turn: Math.atan2(2 * xy, xx - yy) / 2, fills: size / (Math.PI * major * minor) };
}

/**
 * The coin inside the person's circle. The pound has a yellow centre in a white ring, so it cannot be found by its own
 * colour: what is around it is painted away from the circle inwards, and what is left is the coin. Accepted only when it is
 * round, or an oval when the photo was taken at an angle; the long axis of the oval is the true width.
 */
export function findCoin(derived: Buffer, circle: ScanCircle): ScanCoin {
  const view = lookAt(decode(derived), circle, 1.5);
  const m = toLab(view.img);
  const { width: w, height: h } = m;
  const [cx, cy, r] = [view.circle.x * w, view.circle.y * h, view.circle.r * h];
  const ring: number[] = [];
  const rim: number[] = [];
  const beyond = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (d > 1.02 && d <= 1.4) ring.push(y * w + x);
      if (d > 0.96) beyond[y * w + x] = 1;
      if (d > 0.96 && d <= 1.04) rim.push(y * w + x);
    }
  }
  if (ring.length < 40) return { found: false };
  const around = palette(m, ring, 4);
  const unlike = Float32Array.from(beyond, (out, i) => (out ? 0 : Math.sqrt(nearest(m, i, around))));
  const steep = steepness(unlike, w, h);
  let [best, coin] = [0, null as ReturnType<typeof ellipse> | null];
  for (let t = 3; t <= 40; t += 1.5) {
    const low = Uint8Array.from(unlike, (v) => (v <= t ? 1 : 0));
    let left = Uint8Array.from(reach(low, w, h, rim, 1), (v, i) => (v || beyond[i] ? 0 : 1));
    left = Uint8Array.from(largest(grow(grow(left, w, h, 2, 0), w, h, 2, 1), w, h));
    if (count(left) < 200) break;
    const e = ellipse(left, w);
    if (e.minor / e.major < 0.55 || Math.abs(e.fills - 1) > 0.05 || e.major < r * 0.35) continue;
    let [edge, sum] = [0, 0];
    for (let i = w; i < left.length - w; i++) if (left[i] && (!left[i - 1] || !left[i + 1] || !left[i - w] || !left[i + w])) [edge, sum] = [edge + 1, sum + steep[i]!];
    if (sum / edge > best) [best, coin] = [sum / edge, e];
  }
  if (!coin || best < 8) return { found: false };
  const [ux, uy] = [Math.cos(coin.turn) * coin.major, Math.sin(coin.turn) * coin.major];
  const end = (s: 1 | -1) => view.back((coin.cx + s * ux + 0.5) / w, (coin.cy + s * uy + 0.5) / h);
  return { found: true, a: end(-1), b: end(1), tilted: coin.minor / coin.major < 0.88 };
}

/** Share of red, yellow and dark pixels inside the line: the colours of the picture, which light and camera change too. */
export function coloursInside(derived: Buffer, outline: ScanPoint[]): { red: number; yellow: number; dark: number } | null {
  const img = decode(derived);
  const curve = scanCurve(outline).map((p) => [p.x * img.width, p.y * img.height] as XY);
  const n = { red: 0, yellow: 0, dark: 0 };
  let all = 0;
  const step = Math.max(1, Math.round(Math.max(img.width, img.height) / 400));
  for (let y = 0; y < img.height; y += step) {
    const cuts: number[] = [];
    for (let i = 0; i < curve.length; i++) {
      const [x1, y1] = curve[i]!;
      const [x2, y2] = curve[(i + 1) % curve.length]!;
      if (y1 <= y !== y2 <= y) cuts.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    }
    cuts.sort((p, q) => p - q);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      for (let x = Math.ceil(cuts[c]!); x < cuts[c + 1]! && x < img.width; x += step) {
        const o = (y * img.width + x) * 4;
        const [r, g, b] = [img.data[o]! / 255, img.data[o + 1]! / 255, img.data[o + 2]! / 255];
        const max = Math.max(r, g, b);
        const chroma = max - Math.min(r, g, b);
        const hue = chroma === 0 ? 0 : max === r ? (60 * ((g - b) / chroma) + 360) % 360 : max === g ? 60 * ((b - r) / chroma) + 120 : 60 * ((r - g) / chroma) + 240;
        all++;
        if (max < 0.27) n.dark++;
        else if (hue >= 22 && hue < 70) n.yellow++;
        else if (hue < 22 || hue >= 330) n.red++;
      }
    }
  }
  if (all < 20) return null;
  const share = (v: number) => Math.round((v / all) * 100);
  return { red: share(n.red), yellow: share(n.yellow), dark: share(n.dark) };
}
