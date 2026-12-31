/**
 * Dress My Wound (غير لي) design tokens — the single source of visual truth for iOS, Android, the web
 * and the admin console.
 *
 * Visual system: MAQAM | مقام, the owner's contemporary Arab design language, in its medical form: Arabic letters
 * and gauze (ADR 0029, docs/design/MAQAM.md).
 *   - Warm ivory paper and hairlines; space does the work that boxes and shadows used to do.
 *   - Dark navy ink. Orange is gauze: the strip of the one main action, the wrap on a portrait, the mark of what is open.
 *   - Each role has its own wall, crossed by one sweep of gauze: navy for doctors, orange for nurses, ivory for patients,
 *     white and orange for the TetraSol store.
 *   - Clinical status colours (success / warning / danger / info) are a SEPARATE scale so a
 *     medical warning always reads as a warning, never as branding.
 *
 * Components consume semantic tokens only (`colors.surface`, `semantic.brand.accent`), so the
 * look can evolve without rewriting components. Contrast pairs are verified by
 * packages/tokens/test/contrast.test.ts (WCAG 2.2 AA).
 */
import { brandConfig } from './brand';

export { brandConfig } from './brand';
export type { BrandConfig } from './brand';
export { markArtwork } from './mark-artwork';
export { markAspect, markBox, markColors, markPaint, markShapes, markSvg } from './mark';
export type { MarkPaint, MarkPart } from './mark';
export { dee, ghayn, penBetween, penPaths, sweeps, type PenDrawing, type PenPart, type PenPaths } from './gauze-pen';
export { iconPaths } from './icons';
export type { IconGlyph } from './icons';
export { nuqtaPath, spiralPath, starPath, stemPath, wrapPaths } from './geometry';

export const palette = {
  navy: { 950: '#060F20', 900: '#0A1D3D', 800: '#0F2648', 700: '#173664', 600: '#264B80', 500: '#4A6C99', 400: '#7089AD', 300: '#9DB0C9', 200: '#C3CFDD', 100: '#DCE3EA', 50: '#EAEEF2' },
  /** Gauze. 500 always carries navy, never white; as text on paper use 700. */
  orange: { 800: '#8F3606', 700: '#B14108', 600: '#D9590F', 500: brandConfig.hues.orange, 400: '#F58345', 300: '#FFB48A', 200: '#F9CDB0', 100: '#FBE8DB' },
  /** Ivory, architectural cream, limestone and sand (the paper the interface is drawn on). */
  stone: { 0: '#FFFEFB', 50: '#F7F4EC', 100: '#F1EBE0', 200: '#E9E1D3', 300: '#DDD2BF', 400: '#C3B395', 500: '#998769' },
  brass: { 700: '#7A5B2C', 600: '#8F6D3A', 500: brandConfig.hues.brass, 400: '#C9AC77', 300: '#DBC69C', 100: '#F1E8D7' },
  ink: { 900: '#10203A', 700: '#45505F', 500: '#5C6370', 300: '#A2A9B1' },
  // Clinical status scale — independent of brand hues.
  green: { 50: '#DFEDE2', 600: '#1D6E46', 300: '#7CCB9F' },
  amber: { 50: '#FBEFCF', 600: '#754C00', 300: '#F2C14E' },
  red: { 50: '#F7E1E1', 600: '#9F1D2C', 300: '#F0918B' },
  blue: { 50: '#E2E9F2', 600: '#2B5A9E', 300: '#8FB2E3' },
} as const;

export type ColorTokens = {
  background: string;
  backgroundElevated: string;
  surface: string;
  surfaceMuted: string;
  surfaceSunken: string;
  surfaceInverse: string;
  border: string;
  borderStrong: string;
  /** Edge of something you can type in or tick: at least 3:1 against the page (WCAG 1.4.11). */
  borderControl: string;
  divider: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  textInverse: string;
  /** Structural primary: navy. Also what is selected (radio, checkbox, switch). */
  primary: string;
  primaryPressed: string;
  textOnPrimary: string;
  primarySoft: string;
  primarySoftText: string;
  navy: string;
  navySoft: string;
  /** Gauze orange: the strip of the one main action, small marks. Too light for text or icons on paper: accentText. */
  accent: string;
  /** The main button while it is pointed at or pressed: lighter, so its navy label stays readable. */
  accentPressed: string;
  textOnAccent: string;
  accentSoft: string;
  accentText: string;
  /** Alia Group brass: the endorsement line only. */
  brass: string;
  brassSoft: string;
  ornament: string;
  heroBackground: string;
  heroText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  demo: string;
  demoSoft: string;
  focusRing: string;
  overlay: string;
  /**
   * Chart series, in fixed order (never cycled). Validated per mode with the data-viz palette
   * checks (lightness band, chroma floor, colour-vision-deficiency separation, contrast vs surface).
   */
  chart1: string;
  chart2: string;
  shadow: string;
  skeleton: string;
  skeletonHighlight: string;
};

/** Light theme (ADR 0029): sheets and hairlines on warm ivory, navy ink, one orange action. */
export const lightColors: ColorTokens = {
  background: palette.stone[50],
  backgroundElevated: palette.stone[0],
  surface: palette.stone[0],
  surfaceMuted: palette.stone[100],
  surfaceSunken: palette.stone[200],
  surfaceInverse: palette.navy[900],
  border: palette.stone[300],
  borderStrong: palette.stone[400],
  borderControl: palette.stone[500],
  divider: '#E4DBCB',
  text: palette.ink[900],
  textSecondary: palette.ink[700],
  textTertiary: palette.ink[500],
  textInverse: '#F4EFE6',
  primary: palette.navy[900],
  primaryPressed: palette.navy[950],
  textOnPrimary: '#FFFFFF',
  primarySoft: palette.navy[50],
  primarySoftText: palette.navy[700],
  navy: palette.navy[900],
  navySoft: palette.navy[50],
  accent: palette.orange[500],
  accentPressed: palette.orange[400],
  textOnAccent: palette.navy[900],
  accentSoft: palette.orange[100],
  accentText: palette.orange[700],
  brass: palette.brass[500],
  brassSoft: palette.brass[100],
  ornament: palette.brass[400],
  heroBackground: palette.navy[900],
  heroText: '#F4EFE6',
  success: palette.green[600],
  successSoft: palette.green[50],
  warning: palette.amber[600],
  warningSoft: palette.amber[50],
  danger: palette.red[600],
  dangerSoft: palette.red[50],
  info: palette.blue[600],
  infoSoft: palette.blue[50],
  demo: palette.ink[700],
  demoSoft: palette.stone[200],
  focusRing: palette.orange[700],
  overlay: 'rgba(24, 20, 14, 0.46)',
  chart1: palette.blue[600],
  chart2: palette.orange[500],
  shadow: 'rgba(70, 48, 20, 0.10)',
  skeleton: palette.stone[200],
  skeletonHighlight: palette.stone[100],
};

/**
 * Dark theme: one family of navy, ivory ink. Orange is the only other colour: the gauze itself, what to press and where
 * you are. Notices keep their colour in the icon and the title, never in the ground.
 */
export const darkColors: ColorTokens = {
  background: '#0F1D35',
  backgroundElevated: '#162745',
  surface: '#162745',
  surfaceMuted: '#1D3154',
  surfaceSunken: '#0B1628',
  surfaceInverse: '#F4EFE6',
  border: '#2C4367',
  borderStrong: '#446088',
  borderControl: '#7D90AC',
  divider: '#243A5C',
  text: '#F4EFE6',
  textSecondary: '#CBD3DF',
  textTertiary: '#A9B5C6',
  textInverse: palette.ink[900],
  primary: '#C9D5E6',
  primaryPressed: '#DEE6F0',
  textOnPrimary: palette.navy[950],
  primarySoft: '#22385E',
  primarySoftText: '#C9D5E6',
  navy: '#C9D5E6',
  navySoft: '#22385E',
  accent: palette.orange[500],
  accentPressed: palette.orange[400],
  textOnAccent: palette.navy[900],
  accentSoft: '#1D3154',
  accentText: palette.orange[300],
  brass: palette.brass[400],
  brassSoft: '#1D3154',
  ornament: palette.brass[500],
  heroBackground: '#1D3154',
  heroText: '#F4EFE6',
  success: palette.green[300],
  successSoft: '#1D3154',
  warning: palette.amber[300],
  warningSoft: '#1D3154',
  danger: palette.red[300],
  dangerSoft: '#3A2338',
  info: palette.blue[300],
  infoSoft: '#1D3154',
  demo: '#CBD3DF',
  demoSoft: '#1D3154',
  focusRing: palette.orange[400],
  overlay: 'rgba(4, 10, 22, 0.62)',
  chart1: '#4F86D6',
  chart2: '#E8692A',
  shadow: 'rgba(4, 10, 22, 0.4)',
  skeleton: '#1D3154',
  skeletonHighlight: '#2C4367',
};

/** The people who use the app. Colours are shared; each has a wall and a home screen of their own. */
export type Role = 'doctor' | 'nurse' | 'patient';

/**
 * The wall at the top of a home screen: one flat colour with a single sweep of gauze laid across it by the pen
 * (./gauze-pen.ts). `cloth` is the strength of the fabric and `weave` of its threads; it never competes with the text on
 * it. `ink` names the text set that is readable on the wall: the page's own, the dark set (heroColors) or navy on
 * orange (gauzeColors).
 */
export type Wall = { base: string; thread: string; cloth: number; weave: number; ink: 'page' | 'hero' | 'gauze' };
export type WallKind = Role | 'store';
/** At night every wall is the same navy and only its cloth differs: a whole orange wall is too much light in the dark. */
export const walls: Record<WallKind, { light: Wall; dark: Wall }> = {
  doctor: {
    light: { base: '#0A1D3D', thread: '#DCE6F5', cloth: 0.1, weave: 0.17, ink: 'hero' },
    dark: { base: '#162745', thread: '#DCE6F5', cloth: 0.06, weave: 0.13, ink: 'page' },
  },
  nurse: {
    light: { base: palette.orange[500], thread: '#FFFFFF', cloth: 0.15, weave: 0.3, ink: 'gauze' },
    dark: { base: '#162745', thread: palette.orange[500], cloth: 0.14, weave: 0.3, ink: 'page' },
  },
  patient: {
    light: { base: '#EFE8DA', thread: '#0A1D3D', cloth: 0.035, weave: 0.1, ink: 'page' },
    dark: { base: '#162745', thread: '#F4EFE6', cloth: 0.05, weave: 0.1, ink: 'page' },
  },
  /** The TetraSol store: its own white and orange, in our cloth. */
  store: {
    light: { base: '#FFFFFF', thread: palette.orange[500], cloth: 0.12, weave: 0.3, ink: 'page' },
    dark: { base: '#162745', thread: palette.orange[500], cloth: 0.12, weave: 0.26, ink: 'page' },
  },
};

/** A gauze pad (what to do, the visit a nurse is on, pictures of empty screens) and the ground of every portrait: one tint, so that people are told apart by their letter and photo. */
export const padColors = {
  light: { fill: '#FFFDF7', thread: 'rgba(10, 29, 61, 0.09)', edge: '#CDBFA6', portrait: '#D3DCE6', ink: '#0A1D3D' },
  dark: { fill: '#162745', thread: 'rgba(244, 239, 230, 0.06)', edge: '#2F4870', portrait: '#2A4169', ink: '#F4EFE6' },
} as const;

/** A solid piece of navy on the page: the leaf of a calendar, today, an ad, the tape a nurse's day hangs on. */
export const blocks = { light: palette.navy[900], dark: '#253C63' } as const;

/** Orange gauze and its underside, the same in both themes. */
export const gauze = { face: palette.orange[500], fold: palette.orange[700], stitch: 'rgba(10, 29, 61, 0.34)', ink: palette.navy[900] } as const;

/** Blood in the drawing of a blood type: the only red that is not a warning, and it is used for nothing else. White on it reads at 7:1. */
export const blood = { full: '#B01E28', deep: '#8C1620', light: '#D9636B', on: '#FFFFFF' } as const;

/**
 * Colours inside a dark card or wall, in either theme: everything drawn there uses this set (HeroTheme in the
 * mobile app), so text, icons, badges and buttons stay readable without special cases.
 */
export const heroColors: ColorTokens = {
  ...darkColors,
  background: palette.navy[900],
  backgroundElevated: palette.navy[900],
  surface: '#1A3560',
  surfaceMuted: '#1A3560',
  surfaceSunken: '#071630',
  border: '#345384',
  borderStrong: '#54708F',
  borderControl: '#8397AE',
  divider: '#24406D',
  text: '#FFFFFF',
  textSecondary: '#D3DCEB',
  textTertiary: '#BCC5CF',
  primarySoft: '#1A3560',
  navySoft: '#1A3560',
  heroBackground: palette.navy[900],
};

/** Navy on the orange wall of nurses, in either theme. Status is said in words there, so its colours are navy too. */
export const gauzeColors: ColorTokens = {
  ...lightColors,
  background: palette.orange[500],
  backgroundElevated: palette.orange[500],
  surface: palette.orange[500],
  surfaceMuted: palette.orange[500],
  border: '#B14108',
  borderStrong: palette.navy[900],
  borderControl: palette.navy[900],
  divider: '#C94F0C',
  text: palette.navy[900],
  textSecondary: palette.navy[900],
  textTertiary: palette.navy[900],
  primary: palette.navy[900],
  accent: palette.navy[900],
  textOnAccent: '#FFFFFF',
  accentText: palette.navy[900],
  success: palette.navy[900],
  warning: palette.navy[900],
  danger: palette.navy[900],
  info: palette.navy[900],
  demo: palette.navy[900],
  focusRing: palette.navy[900],
};

/**
 * Semantic token view using the corporate naming scheme (brand.* / surface.* / text.* /
 * border.* / status.*). Prefer these names in new components.
 */
export function semanticColors(c: ColorTokens) {
  return {
    brand: { primary: c.primary, secondary: c.brass, accent: c.accent, onPrimary: c.textOnPrimary, onAccent: c.textOnAccent },
    surface: { default: c.surface, elevated: c.backgroundElevated, muted: c.surfaceMuted, canvas: c.background, inverse: c.surfaceInverse, hero: c.heroBackground },
    text: { primary: c.text, secondary: c.textSecondary, tertiary: c.textTertiary, inverse: c.textInverse },
    border: { subtle: c.border, strong: c.borderStrong, divider: c.divider },
    status: { success: c.success, warning: c.warning, danger: c.danger, info: c.info },
  } as const;
}
export type SemanticColors = ReturnType<typeof semanticColors>;

export const spacing = { none: 0, xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, '3xl': 32, '4xl': 40, '5xl': 48, '6xl': 64 } as const;
export type SpacingToken = keyof typeof spacing;

/** Small details 6–10, controls 12–14, sheets 18, feature surfaces 26. `pill` is for dots and switches only. */
export const radii = { xs: 6, sm: 10, md: 12, lg: 14, xl: 18, xxl: 26, pill: 999 } as const;

/**
 * One typeface for Arabic, English and numbers: Alyamama, cut from Arabic handwriting (SIL OFL 1.1). Large titles are
 * light, small ones medium. Arabic letters are joined, so nothing here ever adds letter spacing.
 */
export const typography = {
  fontFamily: {
    light: 'Alyamama_300Light',
    regular: 'Alyamama_400Regular',
    medium: 'Alyamama_500Medium',
    semibold: 'Alyamama_600SemiBold',
    bold: 'Alyamama_600SemiBold',
    webStack: "'Alyamama', 'Noto Naskh Arabic', Georgia, 'Times New Roman', serif",
  },
  size: { hero: 48, display: 36, title1: 28, title2: 23, title3: 19, body: 17, callout: 16, footnote: 15, caption: 14, micro: 13 },
  lineHeight: { hero: 68, display: 53, title1: 42, title2: 35, title3: 29, body: 27, callout: 26, footnote: 23, caption: 21, micro: 19 },
  /** Weight of a variant when a screen does not ask for one. */
  weight: { hero: 'light', display: 'light', title1: 'regular', title2: 'medium', title3: 'medium', body: 'regular', callout: 'regular', footnote: 'regular', caption: 'regular', micro: 'regular' },
  letterSpacing: { tight: 0, normal: 0, wide: 0, eyebrow: 1.2 },
  /** Dynamic Type: text scales with the OS setting up to this multiplier (layouts are tested at it). */
  maxFontSizeMultiplier: 1.8,
} as const;
export type TextVariant = keyof typeof typography.size;

export const motion = {
  duration: { instant: 90, fast: 160, normal: 240, slow: 380, gentle: 520 },
  /** cubic-bezier control points (standard / decelerate / emphasized). */
  easing: { standard: [0.2, 0, 0, 1], decelerate: [0, 0, 0, 1], emphasized: [0.3, 0, 0, 1] },
  pressScale: 0.97,
} as const;

/** Sheets lie flat on the paper; only what really floats (a dialog, a toast) casts a soft shadow downwards. */
export const elevation = {
  card: { shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 },
  raised: { shadowOpacity: 1, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 5 },
} as const;

/** Minimum interactive target (WCAG 2.5.5 AAA / platform guidance). */
export const touchTarget = { min: 48, comfortable: 56 } as const;

export const layout = { maxContentWidth: 720, maxWideWidth: 1200, screenPadding: 20 } as const;

/** Details of gauze, in points. */
export const ornament = {
  /** Distance between two threads of a gauze pad. */
  padThread: 5,
  /** Height of the strip of the main action; its roll is as wide. */
  strip: 60,
  stitch: [4, 3],
  hairline: 1,
} as const;

export const theme = { light: lightColors, dark: darkColors } as const;
export type ThemeName = keyof typeof theme;

/** CSS custom properties for web surfaces (admin console). */
export function cssVariables(colors: ColorTokens): string {
  return Object.entries(colors)
    .map(([key, value]) => `--color-${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${value};`)
    .join('\n');
}

/**
 * How far Alyamama draws from the baseline, in units of the font size. Measured by shaping every Arabic word of the
 * app in every weight used: highest أُ (أُغلق), lowest ٍ under غ (ألغِ).
 */
const GLYPH = { ascent: 0.9, descent: 0.53, highest: 1.077, lowest: 0.5 } as const;

/**
 * Space the glyphs need above and below a line box. Phones cut text at the edge of its view (browsers do not),
 * so without it a first line loses its hamza and damma.
 */
export function glyphOverflow(size: number, lineHeight: number): { top: number; bottom: number } {
  const halfLeading = (lineHeight - (GLYPH.ascent + GLYPH.descent) * size) / 2;
  return {
    top: Math.max(0, (GLYPH.highest - GLYPH.ascent) * size - halfLeading),
    bottom: Math.max(0, (GLYPH.lowest - GLYPH.descent) * size - halfLeading),
  };
}
