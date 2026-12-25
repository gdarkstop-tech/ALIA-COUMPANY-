/**
 * Dress My Wound (غير لي) design tokens — the single source of visual truth for iOS, Android, the web
 * and the admin console.
 *
 * Visual system: MAQAM | مقام, the owner's contemporary Arab design language, in its medical form
 * (ADR 0029, docs/design/MAQAM.md).
 *   - Warm ivory paper, limestone and hairlines; space does the work that boxes and shadows used to do.
 *   - Navy ink. One orange action per screen. Brass only as a thin architectural detail.
 *   - Each role has its own wall: navy for doctors, deep emerald for nurses, lit limestone for patients.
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
export { dmwArtwork } from './dmw-artwork';
export { dmwAspect, dmwBox, dmwColors, dmwGradients, dmwParts, dmwSvg } from './dmw';
export type { DmwArtwork, DmwPaintOptions, DmwPart } from './dmw';
export { iconPaths } from './icons';
export type { IconGlyph } from './icons';
export { archPath, crossPath, dressingPaths, latticePath, starPath } from './geometry';

export const palette = {
  navy: { 950: '#060F20', 900: '#0A1D3D', 800: '#0F2648', 700: '#173664', 600: '#264B80', 500: '#4A6C99', 400: '#7089AD', 300: '#9DB0C9', 200: '#C3CFDD', 100: '#DCE3EA', 50: '#EAEEF2' },
  emerald: { 950: '#0E211A', 900: '#173B31', 800: '#1D4438', 700: '#275446', 600: '#34695A', 300: '#9CC4B3', 200: '#C2DACF', 100: '#DDE8E1' },
  orange: { 700: '#A8430A', 600: '#C24E0C', 500: brandConfig.hues.orange, 400: '#E8742A', 300: '#F2A06B', 200: '#F6C6A4', 100: '#F9E8D9' },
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
  /** Structural primary: navy, or emerald for nurses (roleColors). */
  primary: string;
  primaryPressed: string;
  textOnPrimary: string;
  primarySoft: string;
  primarySoftText: string;
  navy: string;
  navySoft: string;
  /** The action colour: the one main button of a screen, the marker of what is selected. */
  accent: string;
  accentPressed: string;
  textOnAccent: string;
  accentSoft: string;
  accentText: string;
  /** Alia Group brass — hairlines, ornament, endorsement. */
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
  primary: palette.navy[800],
  primaryPressed: palette.navy[900],
  textOnPrimary: '#FFFFFF',
  primarySoft: palette.navy[50],
  primarySoftText: palette.navy[700],
  navy: palette.navy[800],
  navySoft: palette.navy[50],
  accent: palette.orange[600],
  accentPressed: palette.orange[700],
  textOnAccent: '#FFFFFF',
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
  demo: '#5B3F8F',
  demoSoft: '#ECE6F2',
  focusRing: palette.orange[600],
  overlay: 'rgba(24, 20, 14, 0.46)',
  chart1: palette.blue[600],
  chart2: palette.orange[500],
  shadow: 'rgba(70, 48, 20, 0.10)',
  skeleton: palette.stone[200],
  skeletonHighlight: palette.stone[100],
};

/** Dark theme: obsidian and midnight charcoal, soft ivory ink, champagne details. */
export const darkColors: ColorTokens = {
  background: '#101820',
  backgroundElevated: '#141E27',
  surface: '#141E27',
  surfaceMuted: '#1B2731',
  surfaceSunken: '#0B1219',
  surfaceInverse: '#F4EFE6',
  border: '#2A3742',
  borderStrong: '#3D4D5A',
  borderControl: '#6C7A86',
  divider: '#26313B',
  text: '#F4EFE6',
  textSecondary: '#C3C6C8',
  textTertiary: '#A2A9B1',
  textInverse: palette.ink[900],
  primary: '#C9D5E6',
  primaryPressed: '#DEE6F0',
  textOnPrimary: palette.navy[950],
  primarySoft: '#1C2C3F',
  primarySoftText: '#C9D5E6',
  navy: '#C9D5E6',
  navySoft: '#1C2C3F',
  accent: palette.orange[400],
  accentPressed: palette.orange[300],
  textOnAccent: '#1A0E05',
  accentSoft: '#33211A',
  accentText: palette.orange[300],
  brass: palette.brass[400],
  brassSoft: '#2A251C',
  ornament: palette.brass[500],
  heroBackground: '#16283F',
  heroText: '#F4EFE6',
  success: palette.green[300],
  successSoft: '#152B22',
  warning: palette.amber[300],
  warningSoft: '#2E2711',
  danger: palette.red[300],
  dangerSoft: '#371B1E',
  info: palette.blue[300],
  infoSoft: '#1B2B40',
  demo: '#C2AEE8',
  demoSoft: '#282136',
  focusRing: palette.orange[400],
  overlay: 'rgba(0, 0, 0, 0.6)',
  chart1: '#4F86D6',
  chart2: '#E8692A',
  shadow: 'rgba(0, 0, 0, 0.35)',
  skeleton: '#1F2C37',
  skeletonHighlight: '#273642',
};

/** What changes between the people who use the app. Everything not listed here is shared. */
export type Role = 'doctor' | 'nurse' | 'patient';
const emeraldLight: Partial<ColorTokens> = {
  primary: palette.emerald[800],
  primaryPressed: palette.emerald[900],
  primarySoft: '#E4ECE5',
  primarySoftText: palette.emerald[700],
  heroBackground: palette.emerald[900],
};
const emeraldDark: Partial<ColorTokens> = {
  primary: '#BFDACE',
  primaryPressed: '#D6E8DF',
  textOnPrimary: palette.emerald[950],
  primarySoft: '#1A2F28',
  primarySoftText: '#BFDACE',
  heroBackground: '#17352B',
};
export const roleColors: Record<Role, { light: ColorTokens; dark: ColorTokens }> = {
  doctor: { light: lightColors, dark: darkColors },
  nurse: { light: { ...lightColors, ...emeraldLight }, dark: { ...darkColors, ...emeraldDark } },
  patient: { light: lightColors, dark: darkColors },
};

/**
 * The wall at the top of a home screen: two stops of its surface, the colour of the light that falls on it
 * through a mashrabiya, and how strong that light is. `ink` says which text set is readable on it.
 */
export type Wall = { from: string; to: string; light: string; lightOpacity: number; ink: 'light' | 'dark' };
export const walls: Record<Role, { light: Wall; dark: Wall }> = {
  doctor: {
    light: { from: '#15305A', to: '#0A1D3D', light: '#6E94C4', lightOpacity: 0.2, ink: 'light' },
    dark: { from: '#10243F', to: '#081427', light: '#7FA6D6', lightOpacity: 0.14, ink: 'light' },
  },
  nurse: {
    light: { from: '#275446', to: '#173B31', light: '#8FC0A9', lightOpacity: 0.18, ink: 'light' },
    dark: { from: '#1B3B30', to: '#0F231C', light: '#8FC0A9', lightOpacity: 0.12, ink: 'light' },
  },
  patient: {
    light: { from: '#F6F1E7', to: '#EAE1D1', light: '#FFFEFA', lightOpacity: 1, ink: 'dark' },
    dark: { from: '#1E2A34', to: '#121B23', light: '#C9AC77', lightOpacity: 0.1, ink: 'light' },
  },
};

/** Recessed niche (photo, product, empty state): plaster, inner shade and the sill that catches the light. */
export const nicheColors = {
  light: { top: '#DCCFB8', bottom: '#F3ECDF', shade: 'rgba(70, 48, 20, 0.34)', sill: '#C3B395', ink: '#0A1D3D' },
  dark: { top: '#19242E', bottom: '#24313C', shade: 'rgba(0, 0, 0, 0.55)', sill: '#C9AC77', ink: '#EFE7D6' },
} as const;

/**
 * Colours inside a dark card or wall, in either theme: everything drawn there uses this set (HeroTheme in the
 * mobile app), so text, icons, badges and buttons stay readable without special cases.
 */
export const heroColors: ColorTokens = {
  ...darkColors,
  background: palette.navy[800],
  backgroundElevated: palette.navy[800],
  surface: '#1A3560',
  surfaceMuted: '#1A3560',
  surfaceSunken: '#0A1B36',
  border: '#345384',
  borderStrong: '#54708F',
  borderControl: '#8397AE',
  divider: '#24406D',
  textSecondary: '#D3D6D9',
  textTertiary: '#BCC5CF',
  primarySoft: '#1A3560',
  navySoft: '#1A3560',
  heroBackground: palette.navy[900],
};
/** The same on the emerald wall of nurses. */
export const heroColorsNurse: ColorTokens = {
  ...heroColors,
  ...emeraldDark,
  background: palette.emerald[800],
  backgroundElevated: palette.emerald[800],
  surface: '#2A5547',
  surfaceMuted: '#2A5547',
  surfaceSunken: '#153329',
  border: '#457463',
  borderStrong: '#5F8D7C',
  borderControl: '#8CB0A1',
  divider: '#335F50',
  textTertiary: '#BFCFC6',
  primarySoft: '#2A5547',
  heroBackground: palette.emerald[900],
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
 * Two voices: Alexandria (light and regular) for titles, names and numbers; IBM Plex Sans Arabic for everything
 * that is read or typed. Arabic letters are joined, so nothing here ever adds letter spacing.
 */
export const typography = {
  fontFamily: {
    regular: 'IBMPlexSansArabic_400Regular',
    medium: 'IBMPlexSansArabic_500Medium',
    semibold: 'IBMPlexSansArabic_600SemiBold',
    bold: 'IBMPlexSansArabic_700Bold',
    displayLight: 'Alexandria_300Light',
    displayRegular: 'Alexandria_400Regular',
    displayMedium: 'Alexandria_500Medium',
    webStack: "'IBM Plex Sans Arabic', 'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
    webDisplayStack: "'Alexandria', 'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  size: { hero: 46, display: 34, title1: 27, title2: 22, title3: 19, body: 16, callout: 15, footnote: 14, caption: 13, micro: 12 },
  lineHeight: { hero: 70, display: 50, title1: 41, title2: 34, title3: 30, body: 26, callout: 24, footnote: 21, caption: 20, micro: 18 },
  /** Variants set in Alexandria. */
  displayVariants: ['hero', 'display', 'title1', 'title2', 'title3'],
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

/**
 * Architectural details. Light through a mashrabiya falls on a wall at the top of a home screen, never behind
 * paragraphs, forms, tables or numbers.
 */
export const ornament = {
  /** Size of one opening of the mashrabiya, in points. */
  latticeCell: 50,
  /** How far the light is slanted. */
  lightAngle: -26,
  /** Height of the shoulders of a niche arch relative to its width. */
  archShoulder: 0.42,
  hairline: 1,
  sill: 3,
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
 * How far each typeface draws from the baseline, in units of the font size. Measured by shaping every Arabic word
 * of the app in every weight used. Plex: highest أُ (أُوقفت), lowest ٍ (جارٍ). Alexandria: أُ (أُغلق), ٍ (متبقٍ).
 */
const GLYPH = {
  text: { ascent: 1.085, descent: 0.415, highest: 1.268, lowest: 0.641 },
  display: { ascent: 0.968, descent: 0.251, highest: 1.38, lowest: 0.594 },
} as const;

/**
 * Space the glyphs need above and below a line box. Phones cut text at the edge of its view (browsers do not),
 * so without it a last line loses the dots of its final ي or its tanween.
 */
export function glyphOverflow(size: number, lineHeight: number, face: keyof typeof GLYPH = 'text'): { top: number; bottom: number } {
  const g = GLYPH[face];
  const halfLeading = (lineHeight - (g.ascent + g.descent) * size) / 2;
  return {
    top: Math.max(0, (g.highest - g.ascent) * size - halfLeading),
    bottom: Math.max(0, (g.lowest - g.descent) * size - halfLeading),
  };
}

export const isDisplayVariant = (variant: TextVariant): boolean => (typography.displayVariants as readonly TextVariant[]).includes(variant);
