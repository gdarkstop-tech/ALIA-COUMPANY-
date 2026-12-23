import { describe, expect, it } from 'vitest';
import { glyphOverflow, typography, type TextVariant } from '../src';

describe('glyphOverflow', () => {
  it('is what the tightest variant lacks around its line box', () => {
    const { top, bottom } = glyphOverflow(typography.size.display, typography.lineHeight.display);
    // display is 32 on 44, so the font's own 48 is squeezed by 2 on each side.
    expect(top).toBeCloseTo(32 * 0.183 + 2, 5);
    expect(bottom).toBeCloseTo(32 * 0.226 + 2, 5);
  });

  it('is nothing once the line is tall enough', () => {
    expect(glyphOverflow(10, 30)).toEqual({ top: 0, bottom: 0 });
  });

  it.each(Object.keys(typography.size) as TextVariant[])('%s: stays small enough not to reach a neighbour', (variant) => {
    const { top, bottom } = glyphOverflow(typography.size[variant], typography.lineHeight[variant]);
    expect(Math.max(top, bottom)).toBeLessThanOrEqual(12);
  });
});
