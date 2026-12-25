import { heroColors, radii, spacing } from '@ghayarly/tokens';
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { HeroTheme, useTheme } from '@/providers/theme';
import { PressableScale } from './Pressable';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  /** `hero`: solid navy, for the ONE card that leads a screen. Its content switches to light by itself. */
  tone?: 'surface' | 'muted' | 'primary' | 'accent' | 'hero';
  testID?: string;
  accessibilityLabel?: string;
};

/**
 * A flat sheet on the paper: a hairline, no shadow. `padded={false}` holds a list of rows that bring their own side
 * padding; a list needs no box, so it is drawn straight on the page and lines up with the text around it.
 */
export function Card({ children, onPress, style, padded = true, tone = 'surface', testID, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const bg = { surface: colors.surface, muted: colors.surfaceMuted, primary: colors.primarySoft, accent: colors.accentSoft, hero: heroColors.background }[tone];
  const base: ViewStyle = padded
    ? { backgroundColor: bg, borderRadius: radii.lg, padding: spacing.xl, borderWidth: 1, borderColor: tone === 'surface' ? colors.border : 'transparent' }
    : { marginHorizontal: -spacing.lg };
  const content = tone === 'hero' ? <HeroTheme>{children}</HeroTheme> : children;
  if (onPress) {
    return (
      <PressableScale testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} scaleTo={0.985} style={[base, style]}>
        {content}
      </PressableScale>
    );
  }
  return (
    <View testID={testID} style={[base, style]}>
      {content}
    </View>
  );
}
