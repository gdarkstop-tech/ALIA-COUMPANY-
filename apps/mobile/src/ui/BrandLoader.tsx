import { dressingPaths, spacing } from '@ghayarly/tokens';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Text } from './Text';

const DRESSINGS = dressingPaths();

/**
 * Eight folded dressings around a wound, one of them fresh. It moves on one place at a time, as if each dressing were
 * changed after the other. With Reduce Motion on it stays still and breathes. Announced as a progress indicator.
 */
export function BrandLoader({ size = 56, label, showLabel = false, testID }: { size?: number; label?: string; showLabel?: boolean; testID?: string }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduced) {
      pulse.value = withRepeat(withTiming(0.55, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    } else {
      // The star looks the same every 45°, so each step only passes the fresh dressing on.
      turn.value = withRepeat(withSequence(...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => withDelay(140, withTiming(k * 45, { duration: 320, easing: Easing.inOut(Easing.cubic) })))), -1, false);
    }
    return () => {
      cancelAnimation(turn);
      cancelAnimation(pulse);
    };
  }, [reduced, turn, pulse]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }], opacity: pulse.value }));
  const text = label ?? t('common.loading');
  return (
    <View testID={testID ?? 'brand-loader'} accessible accessibilityRole="progressbar" accessibilityLabel={text} style={{ alignItems: 'center', gap: spacing.md }}>
      <Animated.View style={[{ width: size, height: size }, style]}>
        <Svg width={size} height={size} viewBox="0 0 200 200" aria-hidden>
          {DRESSINGS.map((d, k) => (
            <Path key={d} d={d} fill={k === 1 ? colors.accent : colors.primary} />
          ))}
        </Svg>
      </Animated.View>
      {showLabel ? <Text variant="footnote" color="textSecondary">{text}</Text> : null}
    </View>
  );
}
