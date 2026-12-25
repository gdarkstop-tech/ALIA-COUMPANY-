/**
 * The Dress My Wound | غير لي mark, painted from flat outlines (./mark-artwork.ts, built by scripts/brand/build-mark.py).
 *
 *   name — غير لي in Kufic letters. Its last letter is one strip of gauze that also carries "Dress My Wound".
 *   hand — an open hand that has just been dressed: the app icon and every small place.
 *
 * The gaps between turns of gauze are holes, so both sit on any background. One builder serves the asset generator,
 * the admin console and the site; the mobile app draws the same outlines (BrandMark).
 */
import { markArtwork } from './mark-artwork';

export type MarkPart = keyof typeof markArtwork;
export type MarkPaint = { ink: string; gauze: string; fold: string; latin: string };

export const markColors = {
  ink: '#0A1D3D',
  inkInverse: '#FFFFFF',
  gauze: '#F26A1B',
  /** The underside of the gauze, where it folds. */
  fold: '#B9450A',
  ivory: '#F7F4EC',
} as const;

/** `inverse`: on navy or another dark surface. `flat`: one colour for everything (themed icons, stamps). */
export function markPaint({ inverse, flat }: { inverse?: boolean; flat?: string } = {}): MarkPaint {
  if (flat) return { ink: flat, gauze: flat, fold: flat, latin: flat };
  return { ink: inverse ? markColors.inkInverse : markColors.ink, gauze: markColors.gauze, fold: markColors.fold, latin: markColors.ink };
}

/** The shapes of a part in paint order. In one flat colour the Latin name cannot be read on its strip, so it is left out. */
export function markShapes(part: MarkPart, paint: MarkPaint): { d: string; fill: string }[] {
  const a: { ink: string; fold: string; gauze: string; latin?: string } = markArtwork[part];
  return [
    { d: a.ink, fill: paint.ink },
    { d: a.fold, fill: paint.fold },
    { d: a.gauze, fill: paint.gauze },
    ...(a.latin && paint.latin !== paint.gauze ? [{ d: a.latin, fill: paint.latin }] : []),
  ];
}

export const markBox = (part: MarkPart): readonly [number, number, number, number] => markArtwork[part].box;
/** Width over height. */
export const markAspect = (part: MarkPart): number => markBox(part)[2] / markBox(part)[3];

export function markSvg({ part, width, height, title, ...paint }: { part: MarkPart; width?: number; height?: number; title?: string; inverse?: boolean; flat?: string }): string {
  const size = `${width ? ` width="${width}"` : ''}${height ? ` height="${height}"` : ''}`;
  const body = markShapes(part, markPaint(paint)).map((s) => `<path d="${s.d}" fill="${s.fill}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${markBox(part).join(' ')}"${size}${title ? ` role="img" aria-label="${title}"` : ''}>${title ? `<title>${title}</title>` : ''}${body}</svg>`;
}
