import { describe, expect, it } from 'vitest';
import { typography, type TextVariant } from '../src';

/**
 * IBM Plex Sans Arabic 1.1.x, in units of the font size (hhea table and the glyph uni064A, bold).
 * React Native splits the difference between the line height and ascent + descent equally above and below,
 * and Android cuts everything below the last line.
 */
const ASCENT = 1.085;
const DESCENT = 0.415;
const LOWEST_YEH_DOT = 0.455;

describe('typography', () => {
  it.each(Object.keys(typography.size) as TextVariant[])('%s: a final ي keeps its two dots on a phone', (variant) => {
    const line = typography.lineHeight[variant] / typography.size[variant];
    expect(DESCENT + (line - ASCENT - DESCENT) / 2).toBeGreaterThanOrEqual(LOWEST_YEH_DOT);
  });
});
