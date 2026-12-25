import { iconPaths, type ColorTokens, type IconGlyph } from '@ghayarly/tokens';
import Svg, { Path } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';

export type IconName = IconGlyph;

const MIRRORED: Partial<Record<IconName, IconName>> = {
  'chevron-right': 'chevron-left',
  'chevron-left': 'chevron-right',
  'arrow-right': 'arrow-left',
  'arrow-left': 'arrow-right',
};

/** One family of thin outline icons (packages/tokens/src/icons.ts). Arrows turn around by themselves in Arabic. */
export function Icon({ name, size = 20, color = 'text', tint, weight = 1.5 }: { name: IconName; size?: number; color?: keyof ColorTokens; tint?: string; /** Line width in points, the same at every size. */ weight?: number }) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const glyph = isRTL ? (MIRRORED[name] ?? name) : name;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path d={iconPaths[glyph]} fill="none" stroke={tint ?? colors[color]} strokeWidth={(weight * 24) / size} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
