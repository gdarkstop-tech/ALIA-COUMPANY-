import { useReducedMotion, cubicBezier, type CSSAnimationKeyframes } from 'react-native-reanimated';
import { createContext, useContext, useState } from 'react';
import { usePreferences } from '@/providers/preferences';

/**
 * Movement in the app. Three rules:
 *   - What is on the screen after a movement is what would be there without it. A piece only describes where it comes
 *     from; when nothing plays (switched off, not supported, interrupted) it simply stands in its place.
 *   - Only `transform` and `opacity` move, and the dash of a drawn line: the cheapest things for a weak phone.
 *   - A number never counts up or passes through another value. It may slide in; it is never wrong.
 */

/** Movement is on: the person has not switched it off here, and the phone does not ask for less of it. */
export function useMotionOn(): boolean {
  const { motionOn } = usePreferences();
  const reduced = useReducedMotion();
  return motionOn && !reduced;
}

const EASE = {
  out: cubicBezier(0.22, 1, 0.36, 1),
  inOut: cubicBezier(0.6, 0, 0.3, 1),
  /** Goes a little too far and comes back. */
  pop: cubicBezier(0.34, 1.5, 0.64, 1),
  fall: cubicBezier(0.5, 0, 0.9, 0.55),
  linear: 'linear',
} as const;

export type Keyframes = CSSAnimationKeyframes;
type Play = { ms: number; delay?: number; ease?: keyof typeof EASE; times?: number; /** Every second time backwards: there and back. */ back?: boolean; run?: boolean };

/** The style (or the animated props of a drawing) that plays keyframes once, from the state before to the piece as it is. */
export function play(name: Keyframes, { ms, delay = 0, ease = 'out', times = 1, back, run = true }: Play) {
  return {
    animationName: name,
    animationDuration: ms,
    animationDelay: delay,
    animationTimingFunction: EASE[ease],
    animationIterationCount: times === Infinity ? 'infinite' : times,
    animationDirection: back ? 'alternate' : 'normal',
    animationFillMode: 'backwards',
    animationPlayState: run ? 'running' : 'paused',
  } as const;
}

/** A change of place or colour that glides, when the same piece is drawn again with other values. */
export function glide(property: 'transform' | 'opacity' | 'backgroundColor' | ('transform' | 'opacity' | 'backgroundColor')[], ms = 260) {
  return { transitionProperty: property, transitionDuration: ms, transitionTimingFunction: EASE.out } as const;
}

const STEP = 45;
const LONGEST = 420;
let turn = 0;
let last = 0;

/** Pieces that appear together come one after the other, in reading order; a piece that comes later starts at once. */
export function useTurn(): number {
  const [delay] = useState(() => {
    const now = Date.now();
    if (now - last > 120) turn = 0;
    last = now;
    return Math.min(turn++ * STEP, LONGEST);
  });
  return delay;
}

const RISE: Keyframes = { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
const POP: Keyframes = { from: { opacity: 0, transform: [{ scale: 0.6 }] }, '60%': { opacity: 1 }, to: { opacity: 1, transform: [{ scale: 1 }] } };

/** How a block of a page comes in. Spread it on an `Animated.View`. */
export function useRise(ms = 420) {
  const on = useMotionOn();
  const delay = useTurn();
  return on ? play(RISE, { ms, delay }) : null;
}

/** A small thing that pops up in its place. */
export function usePop(delay = 0, ms = 380) {
  const on = useMotionOn();
  return on ? play(POP, { ms, delay, ease: 'pop' }) : null;
}

/** When the block around a small mark comes in: the mark starts after it, and waits until the block is in view. */
export const Moment = createContext<{ delay: number; run: boolean }>({ delay: 0, run: true });
export const useMoment = () => useContext(Moment);
