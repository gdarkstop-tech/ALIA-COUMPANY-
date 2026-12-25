import { glyphOverflow, isDisplayVariant, typography, type ColorTokens, type TextVariant } from '@ghayarly/tokens';
import { PixelRatio, Platform, Text as RNText, StyleSheet, type TextProps as RNTextProps, type TextStyle } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';

export type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

export type TextProps = RNTextProps & {
  variant?: TextVariant;
  weight?: Weight;
  color?: keyof ColorTokens;
  align?: 'auto' | 'center';
  tabular?: boolean;
};

/** Titles are set in Alexandria: large ones light, smaller ones regular, medium when a screen asks for more weight. */
function family(variant: TextVariant, weight?: Weight): string {
  const f = typography.fontFamily;
  if (!isDisplayVariant(variant)) return f[weight ?? 'regular'];
  if (!weight) return variant === 'hero' || variant === 'display' ? f.displayLight : f.displayRegular;
  return weight === 'regular' ? f.displayRegular : f.displayMedium;
}

/**
 * Phones cut text at the edge of its view, which took the dots off a final ي. Padding widens the view by what the
 * glyphs need and an equal negative margin gives it back, so nothing moves. Whole pixels: with a fraction, Android
 * no longer sees the text as fitting and leaves the padding out of the drawing area.
 */
function drawingRoom(style: TextStyle, maxScale: number, display: boolean): TextStyle | null {
  if (Platform.OS === 'web' || !style.fontSize || !style.lineHeight) return null;
  const { top, bottom } = glyphOverflow(style.fontSize, style.lineHeight, display ? 'display' : 'text');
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

export function Text({ variant = 'body', weight, color = 'text', align = 'auto', tabular, style, maxFontSizeMultiplier = typography.maxFontSizeMultiplier, ...rest }: TextProps) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const base: TextStyle = {
    fontFamily: family(variant, weight),
    fontSize: typography.size[variant],
    lineHeight: typography.lineHeight[variant],
    color: colors[color],
    // The browser aligns each text by its own script, which put "TetraSol" on the left of an Arabic page.
    textAlign: align === 'auto' && Platform.OS === 'web' ? (isRTL ? 'right' : 'left') : align,
    ...(tabular ? { fontVariant: ['tabular-nums'] } : {}),
  };
  // Honour the OS text-size setting (Dynamic Type / font scale) up to a tested ceiling.
  const room = drawingRoom(StyleSheet.flatten([base, style]), maxFontSizeMultiplier || Infinity, isDisplayVariant(variant));
  return <RNText {...rest} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[base, style, room]} />;
}
