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

/**
 * The part of the style that sizes the control inside its parent. It belongs to the outer view: on the inner one
 * `flex: 1` did nothing, so equal segments and side-by-side cards shrank to their text.
 */
function layoutOf(style: StyleProp<ViewStyle>): ViewStyle | null {
  const { flex, flexGrow, flexShrink, flexBasis, width } = StyleSheet.flatten(style) ?? {};
  const own = {
    ...(flex === undefined ? {} : { flex }),
    ...(flexGrow === undefined ? {} : { flexGrow }),
    ...(flexShrink === undefined ? {} : { flexShrink }),
    ...(flexBasis === undefined ? {} : { flexBasis }),
    ...(typeof width === 'string' ? { width } : {}),
  };
  return Object.keys(own).length ? own : null;
}

/** Pressable with a soft scale micro-interaction and optional light haptic on native. */
export function PressableScale({ style, children, haptic, scaleTo = motion.pressScale, onPressIn, onPressOut, onPress, disabled, ...rest }: Props) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const layout = layoutOf(style);
  return (
    <RNPressable
      {...rest}
      style={layout}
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
      <Animated.View style={[style, layout ? { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', width: '100%' } : null, animated, disabled ? { opacity: 0.5 } : null]}>{children}</Animated.View>
    </RNPressable>
  );
}
