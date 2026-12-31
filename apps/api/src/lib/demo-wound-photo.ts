import * as jpeg from 'jpeg-js';

/**
 * A drawn picture of a wound on skin with a one-pound coin beside it, for demo accounts and tests. It is a drawing: it
 * shows no person, and the size of everything in it is known, so a measurement of it can be checked.
 */
export type DrawnWound = { lengthMm: number; widthMm: number; turn?: number; yellow?: number; skin?: [number, number, number]; light?: number };
export const DRAWN = { width: 1200, height: 900, pxPerMm: 9, coinMm: 25 } as const;

/** A steady pseudo-random field: the same drawing every time. */
function noise(seed: number) {
  const at = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 1442695040) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const [xi, yi] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [s(x - xi), s(y - yi)];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v - 0.5;
  };
}
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const step = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Where the edge of the drawn wound is, as a multiple of the ellipse: a wound is never a perfect oval. */
const wobble = (angle: number) => 1 + 0.05 * Math.sin(3 * angle + 0.6) + 0.035 * Math.sin(5 * angle + 2);

export function demoWoundPhoto(o: DrawnWound): Buffer {
  const { width, height, pxPerMm, coinMm } = DRAWN;
  const data = new Uint8Array(width * height * 4);
  const [n1, n2, n3] = [noise(1), noise(2), noise(3)];
  const skin = o.skin ?? [203, 158, 128];
  const [cx, cy] = [width * 0.42, height * 0.5];
  const [a, b] = [(o.lengthMm / 2) * pxPerMm, (o.widthMm / 2) * pxPerMm];
  const turn = ((o.turn ?? 18) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const coin = { x: width * 0.83, y: height * 0.76, r: (coinMm / 2) * pxPerMm };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [dx, dy] = [x - cx, y - cy];
      const [u, v] = [(dx * cos + dy * sin) / a, (-dx * sin + dy * cos) / b];
      const angle = Math.atan2(v, u);
      const d = Math.hypot(u, v) / wobble(angle);
      const away = (d - 1) * b; // pixels outside the edge, roughly
      // Skin: soft light from one side, broad colour changes, fine grain.
      const shade = 1 + 0.12 * (0.5 - x / width) + 0.08 * (0.5 - y / height) + 0.06 * n1(x / 190, y / 190) + 0.05 * n2(x / 9, y / 9);
      let c: RGB = [skin[0] * shade, skin[1] * shade, skin[2] * shade];
      c = mix(c, [skin[0] * 1.02, skin[1] * 0.72, skin[2] * 0.7], 0.55 * (1 - step(0, 46, away))); // the pink rim
      if (d < 1.06) {
        const bed = mix([156, 42, 38], [186, 66, 52], n1(x / 34, y / 34) + 0.5);
        const patch = step(0.5 - (o.yellow ?? 0.3), 0.72 - (o.yellow ?? 0.3), n3(x / 52, y / 52) + 0.5 * (1 - d));
        const inner = mix(bed, [206, 172, 96], (o.yellow ?? 0.3) > 0 ? patch * 0.85 : 0);
        const grain = 1 + 0.14 * n2(x / 7, y / 7) + 0.1 * n1(x / 3.1, y / 3.1);
        const wet = 34 * step(0.16, 0.4, n3(x / 23 + 40, y / 17));
        c = mix(c, [inner[0] * grain + wet, inner[1] * grain + wet, inner[2] * grain + wet], 1 - step(-3, 3, away));
      }
      const r = Math.hypot(x - coin.x, y - coin.y);
      if (r < coin.r + 14) {
        c = mix(c, [c[0] * 0.62, c[1] * 0.6, c[2] * 0.6], 0.7 * (1 - step(coin.r, coin.r + 14, r + (coin.x - x) * 0.05)));
        if (r < coin.r) {
          // The Egyptian pound: a pale ring around a yellow centre. Kept close in colour, as a dull coin in daylight is.
          const shine = 1 + 0.12 * ((coin.x - x + coin.y - y) / coin.r) + 0.04 * n2(x / 5, y / 5);
          const ring = r > coin.r * 0.68;
          const metal: RGB = ring ? [182, 184, 186] : [186, 172, 128];
          c = [metal[0] * shine, metal[1] * shine, metal[2] * shine];
          if (Math.abs(r - coin.r * 0.68) < 1.5 || r > coin.r - 2.5) c = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
        }
      }
      const i = (y * width + x) * 4;
      const light = o.light ?? 1;
      for (let k = 0; k < 3; k++) data[i + k] = Math.max(0, Math.min(255, Math.round(c[k]! * light)));
      data[i + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 88).data);
}

/** The true size of the drawing, from its own formula (area by summing the wobbling edge). */
export function drawnSize(o: DrawnWound): { areaMm2: number; circle: { x: number; y: number; r: number }; coin: { x: number; y: number; r: number } } {
  let area = 0;
  for (let k = 0; k < 720; k++) area += (wobble((k / 720) * 2 * Math.PI) ** 2 / 2) * ((2 * Math.PI) / 720);
  return {
    areaMm2: (area * o.lengthMm * o.widthMm) / 4,
    circle: { x: 0.42, y: 0.5, r: ((o.lengthMm / 2) * DRAWN.pxPerMm * 1.25) / DRAWN.height },
    coin: { x: 0.83, y: 0.76, r: ((DRAWN.coinMm / 2) * DRAWN.pxPerMm * 1.3) / DRAWN.height },
  };
}
