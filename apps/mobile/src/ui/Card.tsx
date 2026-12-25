import { elevation, heroColors, radii, spacing } from '@ghayarly/tokens';
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { HeroTheme, useTheme } from '@/providers/theme';
import { PressableScale } from './Pressable';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  /** `hero`: solid navy, for the ONE card that leads a screen. Its content switches to light-on-navy by itself. */
  tone?: 'surface' | 'muted' | 'primary' | 'accent' | 'hero';
  testID?: string;
  accessibilityLabel?: string;
};

export function Card({ children, onPress, style, padded = true, tone = 'surface', testID, accessibilityLabel }: Props) {
  const { colors, scheme } = useTheme();
  const bg = { surface: colors.surface, muted: colors.surfaceMuted, primary: colors.primarySoft, accent: colors.accentSoft, hero: heroColors.background }[tone];
  const raised = scheme === 'light' && (tone === 'surface' || tone === 'hero');
  const base: ViewStyle = {
    backgroundColor: bg,
    borderRadius: radii.xl,
    padding: padded ? spacing.xl : 0,
    borderWidth: 1,
    borderColor: tone === 'surface' ? (scheme === 'light' ? colors.divider : colors.border) : 'transparent',
    ...(raised ? { ...elevation.card, shadowColor: colors.shadow } : {}),
  };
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
