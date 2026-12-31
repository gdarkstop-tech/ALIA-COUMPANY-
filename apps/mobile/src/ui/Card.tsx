import { heroColors, radii, spacing } from '@ghayarly/tokens';
import type { ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { HeroTheme, useTheme } from '@/providers/theme';
import { useRise } from './motion';
import { PressableScale } from './Pressable';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** `hero`: solid navy, for the ONE card that leads a screen. Its content switches to light by itself. */
  tone?: 'surface' | 'muted' | 'primary' | 'accent' | 'hero';
  testID?: string;
  accessibilityLabel?: string;
};

/**
 * A flat sheet on the paper: a hairline, no shadow. For one thing that stands out; a list needs no box and goes in
 * `Rows`, straight on the page.
 */
export function Card({ children, onPress, style, tone = 'surface', testID, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const rise = useRise();
  const bg = { surface: colors.surface, muted: colors.surfaceMuted, primary: colors.primarySoft, accent: colors.accentSoft, hero: heroColors.background }[tone];
  const base: ViewStyle = { backgroundColor: bg, borderRadius: radii.lg, padding: spacing.xl, borderWidth: 1, borderColor: tone === 'surface' ? colors.border : 'transparent' };
  const content = tone === 'hero' ? <HeroTheme>{children}</HeroTheme> : children;
  if (onPress) {
    return (
      <Animated.View style={rise}>
        <PressableScale testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} scaleTo={0.985} style={[base, style]}>
          {content}
        </PressableScale>
      </Animated.View>
    );
  }
  return (
    <Animated.View testID={testID} style={[base, style, rise]}>
      {content}
    </Animated.View>
  );
}
