import { dee, gauze, ghayn, markAspect, markBox, markColors, markPaint, markShapes, penBetween, penPaths, spiralPath, type PenPaths } from '@ghayarly/tokens';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useMotionOn } from '@/ui';
import { DECORATIVE } from '@/ui/brand/svg';

const CLOTH = '#F1EBDF';
const LETTERS = { ar: ghayn, en: dee } as const;
/** Where the hand stands in each letter, in the letter's own units: left, top, height. */
const HANDS = { ar: [112, 366, 262], en: [120, 298, 204] } as const;
/** How long one letter takes to turn into the other. The words are written meanwhile. */
export const TURN_MS = 1150;
const soft = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** After a change of language: the strips of the old letter on their way to the new one. `null` when the letter stands still. */
function useTurning(locale: 'ar' | 'en', on: boolean): { parts: PenPaths[]; dot: [number, number]; turn: number } | null {
  const [now, setNow] = useState(locale);
  const [t, setT] = useState<{ from: 'ar' | 'en'; at: number } | null>(null);
  if (now !== locale) {
    // Set while drawing, so that the new letter is never seen for a moment before it is written.
    setNow(locale);
    if (on) setT({ from: now, at: 0 });
  }
  const from = t?.from;
  useEffect(() => {
    if (!from) return;
    const start = Date.now();
    let frame = 0;
    const step = () => {
      const at = (Date.now() - start) / TURN_MS;
      setT(at >= 1 ? null : { from, at });
      if (at < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [from]);
  const between = useMemo(() => (from ? penBetween(LETTERS[from], LETTERS[from === 'ar' ? 'en' : 'ar']) : null), [from]);
  if (!t || !between || t.from === locale) return null;
  const k = soft(Math.min(1, t.at));
  const [a, b] = [LETTERS[t.from].dot, LETTERS[locale].dot];
  // The roll hops over on its way, and turns as it goes.
  return { parts: between(k), dot: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - Math.sin(Math.PI * k) * 34], turn: k * (b[0] > a[0] ? 360 : -360) };
}

export const letterHeight = (locale: 'ar' | 'en', width: number) => (width * LETTERS[locale].box[1]) / LETTERS[locale].box[0];

/**
 * The first letter of the name, written once in gauze: غ in Arabic, D in English. `hand`: the dressed hand rests inside
 * it; when it leaves, its orange goes to the roll of the letter, so there is only ever one strong colour in the drawing.
 * `laid`: the cloth is already there (it was laid on the screen before this one).
 */
export function WelcomeLetter({ locale, width, hand, laid: already }: { locale: 'ar' | 'en'; width: number; hand: boolean; laid: boolean }) {
  const letter = LETTERS[locale];
  const [w, h] = letter.box;
  const height = letterHeight(locale, width);
  const motion = useMotionOn();
  const turning = useTurning(locale, motion);
  const written = useMemo(() => letter.parts.map((p) => penPaths(p, { weft: 6, warp: 10 })), [letter]);
  const parts = turning?.parts ?? written;
  const [x, y, r] = turning ? [...turning.dot, letter.dot[2]] as const : letter.dot;
  const [handX, handY, handHeight] = HANDS[locale].map((n) => (n * width) / w) as [number, number, number];
  const reduced = !motion;
  const still = reduced || already;
  const laid = useSharedValue(still ? 1 : 0);
  const shown = useSharedValue(hand && still ? 1 : 0);
  useEffect(() => {
    if (still) return;
    laid.value = 0;
    laid.value = withDelay(150, withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.cubic) }));
    // Once: when the language changes, the letter turns into the other one and is not laid again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (reduced) shown.value = hand ? 1 : 0;
    else shown.value = withDelay(hand && !still ? 650 : 0, withTiming(hand ? 1 : 0, { duration: hand ? 600 : 420, easing: Easing.inOut(Easing.quad) }));
  }, [hand, reduced, still, shown]);
  const reveal = useAnimatedStyle(() => ({ height: height * laid.value }));
  const handStyle = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * height * 0.03 }] }));
  const orange = useSharedValue(hand ? 0 : 1);
  useEffect(() => {
    orange.value = reduced ? (hand ? 0 : 1) : withTiming(hand ? 0 : 1, { duration: 420 });
  }, [hand, reduced, orange]);
  const rollStyle = useAnimatedStyle(() => ({ opacity: orange.value }));
  const svg = { width, height, viewBox: `0 0 ${w} ${h}` };
  const roll = (face: string) => (
    <Svg {...svg} aria-hidden>
      <Circle cx={x} cy={y} r={r} fill={face} />
      <Path d={spiralPath(x, y, r * 0.13, r * 0.82, 2.3)} fill="none" stroke={markColors.ink} strokeWidth={r * 0.11} strokeLinecap="round" transform={turning ? `rotate(${turning.turn.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})` : undefined} />
    </Svg>
  );
  return (
    <View {...DECORATIVE} style={{ width, height, direction: 'ltr' }}>
      <Animated.View style={[{ position: 'absolute', left: handX, top: handY }, handStyle]}>
        <Svg width={handHeight * markAspect('hand')} height={handHeight} viewBox={markBox('hand').join(' ')} aria-hidden>
          {/* In غ the wrist goes under the cloth of the letter, so the loose end of the bandage is left out. */}
          {markShapes('hand', markPaint({ inverse: true })).filter((s) => locale === 'en' || s.fill !== markColors.fold).map((s) => (
            <Path key={s.fill + s.d.length} d={s.d} fill={s.fill} />
          ))}
        </Svg>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width, overflow: 'hidden' }, reveal]}>
        {/* A box of the full height, so that the cloth is uncovered and not squeezed. */}
        <View style={{ width, height, flexShrink: 0 }}>
          <Svg {...svg} aria-hidden>
            {parts.map((p, i) => (
              <G key={i}>
                <Path d={p.cloth} fill={CLOTH} stroke={CLOTH} strokeWidth={0.6} />
                <Path d={p.threads} fill="none" stroke={markColors.ink} strokeOpacity={0.18} strokeWidth={0.7} />
                <Path d={p.edges} fill="none" stroke={CLOTH} strokeWidth={2.4} strokeLinejoin="round" />
              </G>
            ))}
          </Svg>
        </View>
      </Animated.View>
      <View style={{ position: 'absolute', top: 0, left: 0 }}>{roll(CLOTH)}</View>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, rollStyle]}>{roll(gauze.face)}</Animated.View>
    </View>
  );
}
