/**
 * Wound scan: measuring a wound on a photo (ADR 0037). Plain geometry, shared by the app (live preview) and the API
 * (the figures that are stored). The API always works the figures out again from the outline and never takes the app's.
 *
 * It measures. It never says what a wound is, how serious it is, or whether it is healing.
 */
import { z } from 'zod';

/** A place on the photo: 0–1 from the left edge and 0–1 from the top edge. */
export type ScanPoint = { x: number; y: number };
/** The circle a person puts around the wound (or the coin); `r` is a share of the photo's height. */
export type ScanCircle = ScanPoint & { r: number };

/** The things whose size is known. The coin: the Egyptian one-pound coin, 25 mm across. The card: ISO/IEC 7810 ID-1, 85.6 mm long. */
export const SCAN_SCALES = ['COIN', 'CARD', 'RULER'] as const;
export type ScanScaleKind = (typeof SCAN_SCALES)[number];
export const SCAN_KNOWN_MM = { COIN: 25, CARD: 85.6 } as const;
export type ScanScale = { kind: ScanScaleKind; a: ScanPoint; b: ScanPoint; mm: number };

export const SCAN_METHOD_VERSION = 'outline-1';
export const SCAN_MIN_POINTS = 6;
export const SCAN_MAX_POINTS = 40;
/** Two sizes closer than this are shown as "about the same": the camera's angle and the drawn line move the figure by as much. */
export const SCAN_SAME_WITHIN = 0.1;

const point = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
export const scanCircleBody = point.extend({ r: z.number().min(0.02).max(1) });
export const saveScanBody = z
  .object({
    outline: z.array(point).min(SCAN_MIN_POINTS).max(SCAN_MAX_POINTS),
    scale: z.object({ kind: z.enum(SCAN_SCALES), a: point, b: point, mm: z.number().min(2).max(300) }),
    /** SUGGESTED: the line the app proposed, kept as it was. ADJUSTED: moved by hand. DRAWN: no proposal was used. */
    line: z.enum(['SUGGESTED', 'ADJUSTED', 'DRAWN']),
  })
  .refine((b) => b.scale.kind === 'RULER' || b.scale.mm === SCAN_KNOWN_MM[b.scale.kind], { message: 'This object has a fixed size', path: ['scale', 'mm'] });
export type SaveScanBody = z.infer<typeof saveScanBody>;

/** What the server proposes inside the circle. `edge` says how clearly the wound stands out from the skin around it. */
export type ScanSuggestion = { outline: ScanPoint[]; edge: 'CLEAR' | 'WEAK' } | { outline: null; reason: 'NOT_FOUND' };
/** `tilted`: the coin looks like an oval, so the photo was taken at an angle. */
export type ScanCoin = { found: true; a: ScanPoint; b: ScanPoint; tilted: boolean } | { found: false };

export type ScanMeasure = { lengthMm: number; widthMm: number; areaMm2: number; perimeterMm: number };
export type WoundScan = {
  id: string;
  observationId: string;
  imageId: string;
  day: number;
  outline: ScanPoint[];
  scale: ScanScale;
  line: SaveScanBody['line'];
  measure: ScanMeasure;
  /** Share of red, yellow and dark in the photo inside the line, 0–100. Colours of a picture, not kinds of tissue; clinicians only. */
  colours: { red: number; yellow: number; dark: number } | null;
  provenance: 'PATIENT_REPORTED' | 'CAREGIVER_REPORTED' | 'PROFESSIONALLY_VERIFIED';
  /** Against the scan of the earlier photo, when there is one. */
  change: ScanChange | null;
};
export type ScanChange = { sinceDay: number; percent: number; direction: 'SMALLER' | 'LARGER' | 'SAME' };

type XY = [number, number];

/** The closed curve through the points (Catmull–Rom): the line the person sees is the line that is measured. */
export function scanCurve(points: ScanPoint[], perSide = 8): ScanPoint[] {
  const n = points.length;
  if (n < 3) return points;
  const out: ScanPoint[] = [];
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [points[(i + n - 1) % n]!, points[i]!, points[(i + 1) % n]!, points[(i + 2) % n]!];
    for (let k = 0; k < perSide; k++) {
      const t = k / perSide;
      const at = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push({ x: Math.min(1, Math.max(0, at(p0.x, p1.x, p2.x, p3.x))), y: Math.min(1, Math.max(0, at(p0.y, p1.y, p2.y, p3.y))) });
    }
  }
  return out;
}

/** Millimetres covered by one full height of the photo. `aspect` is width ÷ height. */
export function mmPerHeight(scale: ScanScale, aspect: number): number | null {
  const d = Math.hypot((scale.b.x - scale.a.x) * aspect, scale.b.y - scale.a.y);
  return d >= 0.01 ? scale.mm / d : null;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Length is the longest straight line across the wound; width is the widest reading at a right angle to it (the way a
 * nurse measures with a ruler); area is the real area inside the line, not length × width.
 */
export function measureScan(outline: ScanPoint[], scale: ScanScale, aspect: number): ScanMeasure | null {
  const per = mmPerHeight(scale, aspect);
  if (per === null || outline.length < 3) return null;
  const pts: XY[] = scanCurve(outline).map((p) => [p.x * aspect * per, p.y * per]);
  let twice = 0;
  let perimeter = 0;
  let length = 0;
  let dir: XY = [1, 0];
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    const [x2, y2] = pts[(i + 1) % pts.length]!;
    twice += x1 * y2 - x2 * y1;
    perimeter += Math.hypot(x2 - x1, y2 - y1);
    for (let j = i + 1; j < pts.length; j++) {
      const dx = pts[j]![0] - x1;
      const dy = pts[j]![1] - y1;
      const d = Math.hypot(dx, dy);
      if (d > length) [length, dir] = [d, [dx / d, dy / d]];
    }
  }
  let [low, high] = [Infinity, -Infinity];
  for (const [x, y] of pts) {
    const across = -x * dir[1] + y * dir[0];
    low = Math.min(low, across);
    high = Math.max(high, across);
  }
  if (!(length > 0)) return null;
  return { lengthMm: round1(length), widthMm: round1(high - low), areaMm2: round1(Math.abs(twice) / 2), perimeterMm: round1(perimeter) };
}

/** A line that crosses itself has no inside to measure. */
export function outlineCrosses(outline: ScanPoint[]): boolean {
  const n = outline.length;
  const side = (a: ScanPoint, b: ScanPoint, c: ScanPoint) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [outline[i]!, outline[(i + 1) % n]!, outline[j]!, outline[(j + 1) % n]!];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}

/** How the area compares with an earlier one. A difference in size, never a verdict on healing. */
export function scanChange(areaMm2: number, earlier: { areaMm2: number; day: number } | null): ScanChange | null {
  if (!earlier || earlier.areaMm2 <= 0) return null;
  const ratio = areaMm2 / earlier.areaMm2 - 1;
  return { sinceDay: earlier.day, percent: Math.round(Math.abs(ratio) * 100), direction: Math.abs(ratio) < SCAN_SAME_WITHIN ? 'SAME' : ratio < 0 ? 'SMALLER' : 'LARGER' };
}
