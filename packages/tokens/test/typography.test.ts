import { describe, expect, it } from 'vitest';
import { glyphOverflow, isDisplayVariant, typography, type TextVariant } from '../src';

describe('glyphOverflow', () => {
  it('is what the tightest variant lacks around its line box', () => {
    const { top, bottom } = glyphOverflow(typography.size.display, typography.lineHeight.display, 'display');
    // display is 34 on 50 in Alexandria, whose own line is 1.219 em: the rest of the 50 is shared by both sides.
    const spare = (50 - 34 * 1.219) / 2;
    expect(top).toBeCloseTo(34 * 0.412 - spare, 5);
    expect(bottom).toBeCloseTo(34 * 0.343 - spare, 5);
  });

  it('is nothing once the line is tall enough', () => {
    expect(glyphOverflow(10, 30)).toEqual({ top: 0, bottom: 0 });
  });

  it.each(Object.keys(typography.size) as TextVariant[])('%s: stays small enough not to reach a neighbour', (variant) => {
    const { top, bottom } = glyphOverflow(typography.size[variant], typography.lineHeight[variant], isDisplayVariant(variant) ? 'display' : 'text');
    expect(Math.max(top, bottom)).toBeLessThanOrEqual(12);
  });
});
