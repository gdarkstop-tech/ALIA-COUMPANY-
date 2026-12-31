import { createContext, useContext, type ReactNode } from 'react';
import Animated from 'react-native-reanimated';
import { play, useMotionOn, type Keyframes } from './motion';

/** Under the mouse on a computer: 0 = not, otherwise how many times it has come (so a movement can play again). Phones have no mouse and stay at 0. */
export const HoverContext = createContext(0);
export const useHovered = () => useContext(HoverContext);

const ROLL: Keyframes = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };
/** What is inside turns once around when the mouse comes to the control it belongs to. */
export function HoverTurn({ children }: { children: ReactNode }) {
  const hovered = useHovered();
  const on = useMotionOn();
  return <Animated.View key={hovered} style={[{ pointerEvents: 'none' }, hovered && on ? play(ROLL, { ms: 900 }) : null]}>{children}</Animated.View>;
}
