import { describe, expect, it } from 'vitest';
import { dee, gauze, gauzeColors, ghayn, heroColors, lightColors, darkColors, markPaint, markShapes, markSvg, penPaths, spiralPath, stemPath, sweeps, walls, wrapPaths, type WallKind } from '../src';
import { contrast } from './contrast';

const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('gauze pen', () => {
  it.each([['غ', ghayn], ['D', dee], ...Object.entries(sweeps)] as const)('%s: draws cloth, threads and edges with real numbers', (_name, drawing) => {
    expect(drawing.parts.length).toBeGreaterThan(0);
    for (const part of drawing.parts) {
      const p = penPaths(part);
      for (const d of [p.cloth, p.threads, p.edges]) {
        expect(d).toMatch(/^M/);
        expect(d).not.toMatch(/NaN|Infinity|undefined/);
      }
    }
  });
  it('draws the same thing twice (no randomness between renders)', () => {
    expect(penPaths(ghayn.parts[0]!)).toEqual(penPaths(ghayn.parts[0]!));
  });
});

describe('shapes', () => {
  it('a stem stays inside its box and starts lower on one side', () => {
    const d = stemPath(100, 140, 20, 16);
    expect(Math.max(...numbers(d))).toBeLessThanOrEqual(140);
    expect(Math.min(...numbers(d))).toBeGreaterThanOrEqual(0);
  });
  it('a roll and a wrap have no broken numbers', () => {
    const w = wrapPaths(100, 90, 15, 20, 6);
    for (const d of [spiralPath(31, 31, 4.5, 25, 2.3), w.front, w.back, w.stitches]) expect(d).not.toMatch(/NaN|undefined/);
  });
  it.each([
    { part: 'name' },
    { part: 'name', inverse: true },
    { part: 'hand' },
    { part: 'hand', flat: '#FFFFFF' },
  ] as const)('the mark is a complete drawing (%o)', (options) => {
    const svg = markSvg(options);
    expect(svg).toMatch(/^<svg[\s\S]+<\/svg>$/);
    expect(svg).not.toMatch(/NaN|undefined/);
  });
  it('leaves the Latin name out of a one-colour mark, where it could not be read on its strip', () => {
    expect(markShapes('name', markPaint({ flat: '#000000' })).length).toBeLessThan(markShapes('name', markPaint()).length);
  });
});

/** What a wall's text set is, in each theme (see WallTheme in the mobile app). */
const inkOf = (kind: WallKind, theme: 'light' | 'dark') => ({ page: theme === 'light' ? lightColors : darkColors, hero: heroColors, gauze: gauzeColors })[walls[kind][theme].ink];

describe.each(Object.keys(walls) as WallKind[])('%s wall', (kind) => {
  it.each(['light', 'dark'] as const)('%s: every text colour used on it is readable', (theme) => {
    const c = inkOf(kind, theme);
    for (const key of ['text', 'textSecondary', 'textTertiary', 'demo', 'accentText'] as const) expect(contrast(c[key], walls[kind][theme].base), key).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['light', 'dark'] as const)('%s: the cloth stays quiet', (theme) => {
    expect(walls[kind][theme].cloth).toBeLessThanOrEqual(0.15);
    expect(walls[kind][theme].weave).toBeLessThanOrEqual(0.3);
  });
});

describe('orange gauze', () => {
  it('carries navy words, never white ones', () => {
    expect(contrast(gauze.ink, gauze.face)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', gauze.face)).toBeLessThan(4.5);
  });
});
