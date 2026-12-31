import Animated from 'react-native-reanimated';
import { Path, type PathProps } from 'react-native-svg';
import { play, useMotionOn, type Keyframes } from './motion';

export const AnimatedPath = Animated.createAnimatedComponent(Path);

const kept = new Map<number, Keyframes>();
/** A line that starts empty and is drawn to its end. The dash is longer than the line, so nothing of it shows afterwards. */
function drawing(length: number): Keyframes {
  const known = kept.get(length);
  if (known) return known;
  const dash = [length, length + 8];
  const made = { from: { strokeDasharray: dash, strokeDashoffset: length + 4 }, to: { strokeDasharray: dash, strokeDashoffset: 0 } } as unknown as Keyframes;
  kept.set(length, made);
  return made;
}

/** A line that draws itself, or simply stands there for someone who wants no motion. `length`: at least as long as its longest stroke, in the units of the drawing. */
export function DrawnPath({ length, ms = 700, delay = 0, run = true, ease = 'inOut', ...path }: PathProps & { length: number; ms?: number; delay?: number; run?: boolean; ease?: 'inOut' | 'linear' | 'out' }) {
  const on = useMotionOn();
  if (!on) return <Path {...path} />;
  // The library types the keyframes of a drawing by its props; `play` is typed for views.
  return <AnimatedPath {...path} animatedProps={play(drawing(Math.ceil(length)), { ms, delay, run, ease }) as object} />;
}
