import { motion } from '@ghayarly/tokens';
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Platform, Pressable as RNPressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  haptic?: boolean;
  scaleTo?: number;
};

/** What places the control in its parent. The outer view, the one that takes the touch, must have it. */
const PLACEMENT = [
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'width', 'maxWidth', 'position', 'top', 'bottom', 'left', 'right', 'start', 'end', 'zIndex',
  'margin', 'marginTop', 'marginBottom', 'marginStart', 'marginEnd', 'marginHorizontal', 'marginVertical',
] as const;
const SIZING = new Set<string>(['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'width']);

/** Splits a style in two: where the control is (outer) and how it looks (inner). */
function split(style: StyleProp<ViewStyle>) {
  const look: Record<string, unknown> = { ...StyleSheet.flatten(style) };
  const place: Record<string, unknown> = {};
  for (const key of PLACEMENT) {
    if (look[key] === undefined) continue;
    place[key] = look[key];
    delete look[key];
  }
  const sized = Object.keys(place).some((k) => SIZING.has(k));
  return { place: place as ViewStyle, look: (sized ? { ...look, flexGrow: 1, flexShrink: 1, flexBasis: 'auto', width: '100%' } : look) as ViewStyle };
}

/** Pressable with a soft scale micro-interaction and optional light haptic on native. */
export function PressableScale({ style, children, haptic, scaleTo = motion.pressScale, onPressIn, onPressOut, onPress, disabled, ...rest }: Props) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const { place, look } = split(style);
  return (
    <RNPressable
      {...rest}
      style={place}
      disabled={disabled}
      onPressIn={(e) => {
        scale.value = withTiming(scaleTo, { duration: motion.duration.instant });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withTiming(1, { duration: motion.duration.fast });
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic && Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onPress?.(e);
      }}
    >
      <Animated.View style={[look, animated, disabled ? { opacity: 0.5 } : null]}>{children}</Animated.View>
    </RNPressable>
  );
}
