import { motion } from '@ghayarly/tokens';
import * as Haptics from 'expo-haptics';
import { useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable as RNPressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { HoverContext } from './motion/Hover';
import { useMotionOn } from './motion/motion';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  haptic?: boolean;
  scaleTo?: number;
  /** How far it rises under the mouse of a computer, in points. A row (`scaleTo` near 1) only a little. */
  lift?: number;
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

/**
 * Pressable with a soft scale micro-interaction and optional light haptic on native. On a computer it rises towards the
 * mouse, and the icons inside do what they do once more (`HoverContext`).
 */
export function PressableScale({ style, children, haptic, scaleTo = motion.pressScale, lift = scaleTo > 0.98 ? 2 : 4, onPressIn, onPressOut, onPress, onHoverIn, onHoverOut, disabled, ...rest }: Props) {
  const scale = useSharedValue(1);
  const up = useSharedValue(0);
  const on = useMotionOn();
  const came = useRef(0);
  const [hovered, setHovered] = useState(0);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: -lift * up.value }, { scale: scale.value * (1 + (lift > 2 ? 0.025 : 0) * up.value) }] }));
  const { place, look } = split(style);
  return (
    <RNPressable
      {...rest}
      style={place}
      disabled={disabled}
      onHoverIn={(e) => {
        came.current += 1;
        setHovered(came.current);
        if (on) up.value = withTiming(1, { duration: 200 });
        onHoverIn?.(e);
      }}
      onHoverOut={(e) => {
        setHovered(0);
        up.value = withTiming(0, { duration: 260 });
        onHoverOut?.(e);
      }}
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
      <HoverContext.Provider value={disabled ? 0 : hovered}>
        <Animated.View style={[look, animated, disabled ? { opacity: 0.5 } : null]}>{children}</Animated.View>
      </HoverContext.Provider>
    </RNPressable>
  );
}
