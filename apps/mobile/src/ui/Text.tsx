import { glyphOverflow, typography, type ColorTokens, type TextVariant } from '@ghayarly/tokens';
import { Children, type ReactNode } from 'react';
import { PixelRatio, Platform, Text as RNText, StyleSheet, type TextProps as RNTextProps, type TextStyle } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';

export type Weight = 'light' | 'regular' | 'medium' | 'semibold' | 'bold';

export type TextProps = RNTextProps & {
  variant?: TextVariant;
  weight?: Weight;
  color?: keyof ColorTokens;
  align?: 'auto' | 'center';
  tabular?: boolean;
};

/**
 * Phones cut text at the edge of its view, which took the hamza off أُغلق. Padding widens the view by what the
 * glyphs need and an equal negative margin gives it back, so nothing moves. Whole pixels: with a fraction, Android
 * no longer sees the text as fitting and leaves the padding out of the drawing area.
 */
function drawingRoom(style: TextStyle, maxScale: number): TextStyle | null {
  if (Platform.OS === 'web' || !style.fontSize || !style.lineHeight) return null;
  const { top, bottom } = glyphOverflow(style.fontSize, style.lineHeight);
  const scale = Math.min(PixelRatio.getFontScale(), maxScale);
  const px = (dp: number) => Math.ceil(PixelRatio.getPixelSizeForLayoutSize(dp * scale)) / PixelRatio.get();
  const own = (...values: unknown[]) => values.find((v): v is number => typeof v === 'number') ?? 0;
  return {
    paddingTop: own(style.paddingTop, style.paddingVertical, style.padding) + px(top),
    paddingBottom: own(style.paddingBottom, style.paddingVertical, style.padding) + px(bottom),
    marginTop: own(style.marginTop, style.marginVertical, style.margin) - px(top),
    marginBottom: own(style.marginBottom, style.marginVertical, style.margin) - px(bottom),
  };
}

/** Beside Arabic digits a middle dot reads as a zero ("١ · ١٢٠" became ١٢٠٠١), so Arabic separates with its own comma. */
function arabicSeparators(children: ReactNode): ReactNode {
  return Children.map(children, (c) => (typeof c === 'string' ? c.replaceAll(' · ', '، ') : c));
}

export function Text({ variant = 'body', weight, color = 'text', align = 'auto', tabular, style, maxFontSizeMultiplier = typography.maxFontSizeMultiplier, children, ...rest }: TextProps) {
  const { colors } = useTheme();
  const { isRTL, locale } = useI18n();
  const base: TextStyle = {
    fontFamily: typography.fontFamily[weight ?? typography.weight[variant]],
    fontSize: typography.size[variant],
    lineHeight: typography.lineHeight[variant],
    color: colors[color],
    // The browser aligns each text by its own script, which put "TetraSol" on the left of an Arabic page.
    textAlign: align === 'auto' && Platform.OS === 'web' ? (isRTL ? 'right' : 'left') : align,
    ...(tabular ? { fontVariant: ['tabular-nums'] } : {}),
  };
  // Honour the OS text-size setting (Dynamic Type / font scale) up to a tested ceiling.
  const room = drawingRoom(StyleSheet.flatten([base, style]), maxFontSizeMultiplier || Infinity);
  return <RNText {...rest} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[base, style, room]}>{locale === 'ar' ? arabicSeparators(children) : children}</RNText>;
}
