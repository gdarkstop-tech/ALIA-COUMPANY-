import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useI18n } from '@/providers/i18n';
import { play, useMotionOn, usePop, useRise, type Keyframes } from './motion';

/** A block of a page that comes in from a little below, in its turn. */
export function Rise({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <Animated.View testID={testID} style={[style, useRise()]}>
      {children}
    </Animated.View>
  );
}

/** A small mark that pops up in its place. */
export function Pop({ children, style, delay, ms }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number; ms?: number }) {
  return <Animated.View style={[style, usePop(delay, ms)]}>{children}</Animated.View>;
}

const GROW: Keyframes = { from: { transform: [{ scaleX: 0 }] }, to: { transform: [{ scaleX: 1 }] } };

/** A bar or a line that grows from where a line of text starts. */
export function Grow({ children, style, delay = 0, ms = 620, run = true }: { children?: ReactNode; style?: StyleProp<ViewStyle>; delay?: number; ms?: number; run?: boolean }) {
  const on = useMotionOn();
  const { isRTL } = useI18n();
  return <Animated.View style={[style, { transformOrigin: isRTL ? '100% 50%' : '0% 50%' }, on ? play(GROW, { ms, delay, run }) : null]}>{children}</Animated.View>;
}

const DROP: Keyframes = { '0%': { opacity: 0, transform: [{ translateY: -26 }, { rotate: '-7deg' }] }, '45%': { opacity: 1, transform: [{ translateY: 2 }, { rotate: '3deg' }] }, '72%': { opacity: 1, transform: [{ translateY: 0 }, { rotate: '-1.5deg' }] }, '100%': { opacity: 1, transform: [{ translateY: 0 }, { rotate: '0deg' }] } };

/** A leaf hung from above: it falls into place and swings to rest. */
export function Drop({ children, style, delay = 0, ms = 760 }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number; ms?: number }) {
  const on = useMotionOn();
  return <Animated.View style={[style, { transformOrigin: '50% 0%' }, on ? play(DROP, { ms, delay, ease: 'inOut' }) : null]}>{children}</Animated.View>;
}
