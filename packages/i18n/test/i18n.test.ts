import { describe, expect, it } from 'vitest';
import { ar } from '../src/ar';
import { en } from '../src/en';
import { direction, translate } from '../src';

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : keys(v as Record<string, unknown>, `${prefix}${k}.`)));
}

describe('i18n', () => {
  it('Arabic and English dictionaries have identical keys', () => {
    expect(keys(ar).sort()).toEqual(keys(en).sort());
  });
  it('keeps placeholders consistent between languages', () => {
    const enKeys = keys(en);
    for (const k of enKeys) {
      const ph = (s: string) => (s.match(/\{\w+/g) ?? []).sort().join(',');
      expect(ph(translate('ar', k)), k).toBe(ph(translate('en', k)));
    }
  });
  it('interpolates with locale digits', () => {
    expect(translate('en', 'home.profileComplete', { percent: 80 })).toBe('Profile 80% complete');
    expect(translate('ar', 'home.profileComplete', { percent: 80 })).toBe('الملف مكتمل بنسبة ٨٠٪');
  });
  it('writes Arabic decimals with the Arabic separator', () => {
    expect(translate('ar', 'reviews.outOfFive', { value: 4.6 })).toBe('٤٫٦ من ٥');
    expect(translate('en', 'reviews.outOfFive', { value: 4.6 })).toBe('4.6 out of 5');
  });
  it('makes the noun agree with the number', () => {
    const say = (n: number) => translate('ar', 'reviews.count', { count: n });
    expect([1, 2, 3, 10, 11, 99, 100].map(say)).toEqual(['رأي واحد', 'رأيان', '٣ آراء', '١٠ آراء', '١١ رأيًا', '٩٩ رأيًا', '١٠٠ رأي']);
    expect([1, 2, 18].map((n) => translate('en', 'reviews.count', { count: n }))).toEqual(['1 review', '2 reviews', '18 reviews']);
  });
  it('gives every counted Arabic phrase all five forms and every English one two', () => {
    for (const [dict, n] of [[ar, 5], [en, 2]] as const) {
      for (const k of keys(dict)) for (const m of translate(dict === ar ? 'ar' : 'en', k).matchAll(/\{\w+:([^}]*)\}/g)) expect(m[1]!.split('|'), k).toHaveLength(n);
    }
  });
  it('reports direction', () => {
    expect(direction('ar')).toBe('rtl');
    expect(direction('en')).toBe('ltr');
  });
});
