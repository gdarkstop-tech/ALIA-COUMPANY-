import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { play, useMotionOn, type Keyframes } from './motion';

type From = 'left' | 'right' | 'top' | 'bottom';
const slide = (axis: 'translateX' | 'translateY', from: string): Keyframes => ({ from: { transform: [{ [axis]: from }] }, to: { transform: [{ [axis]: '0%' }] } }) as unknown as Keyframes;
/** The window goes one way and what is in it goes the other, so the picture stands still while it is uncovered. */
const MOVES: Record<From, [Keyframes, Keyframes]> = {
  left: [slide('translateX', '-100%'), slide('translateX', '100%')],
  right: [slide('translateX', '100%'), slide('translateX', '-100%')],
  top: [slide('translateY', '-100%'), slide('translateY', '100%')],
  bottom: [slide('translateY', '100%'), slide('translateY', '-100%')],
};

/** `fill`: the content is as high as the window, for a window whose own style gives its height. */
type Props = { from: From; ms?: number; delay?: number; run?: boolean; fill?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> };

/** Uncovers its content from one side, the way a strip of gauze is laid. Without movement it adds nothing. */
export function Wipe({ from, ms = 520, delay = 0, run = true, fill, children, style }: Props) {
  const on = useMotionOn();
  if (!on) return <View style={style}>{children}</View>;
  const [window, content] = MOVES[from];
  const timing = { ms, delay, run, ease: 'inOut' } as const;
  return (
    <Animated.View style={[{ overflow: 'hidden' }, style, play(window, timing)]}>
      <Animated.View style={[fill ? { flex: 1 } : null, play(content, timing)]}>{children}</Animated.View>
    </Animated.View>
  );
}
