import { describe, expect, it } from 'vitest';
import { glyphOverflow, typography, type TextVariant } from '../src';

describe('glyphOverflow', () => {
  it('is what a tight line lacks around its glyphs', () => {
    const { top, bottom } = glyphOverflow(40, 50);
    // Alyamama's own line is 0.9 + 0.53 em, so 40 on 50 is 7.2 short; half of it is taken from each side.
    const lead = (50 - 40 * 1.43) / 2;
    expect(top).toBeCloseTo(40 * (1.077 - 0.9) - lead, 5);
    expect(bottom).toBeCloseTo(40 * (0.5 - 0.53) - lead, 5);
  });

  it('is nothing once the line is tall enough', () => {
    expect(glyphOverflow(10, 30)).toEqual({ top: 0, bottom: 0 });
  });

  it.each(Object.keys(typography.size) as TextVariant[])('%s: stays small enough not to reach a neighbour', (variant) => {
    const { top, bottom } = glyphOverflow(typography.size[variant], typography.lineHeight[variant]);
    expect(Math.max(top, bottom)).toBeLessThanOrEqual(12);
  });
});

describe('type scale', () => {
  it('never adds letter spacing to running text: Arabic letters are joined', () => {
    expect([typography.letterSpacing.tight, typography.letterSpacing.normal, typography.letterSpacing.wide]).toEqual([0, 0, 0]);
  });
  it('keeps the smallest text at 13 points', () => {
    expect(Math.min(...Object.values(typography.size))).toBeGreaterThanOrEqual(13);
  });
});
