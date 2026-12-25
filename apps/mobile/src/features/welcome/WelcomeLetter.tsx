import { dee, gauze, ghayn, markAspect, markBox, markColors, markPaint, markShapes, penPaths, spiralPath } from '@ghayarly/tokens';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { DECORATIVE } from '@/ui/brand/svg';

const CLOTH = '#F1EBDF';
const LETTERS = { ar: ghayn, en: dee } as const;
/** Where the hand stands in each letter, in the letter's own units: left, top, height. */
const HANDS = { ar: [112, 366, 262], en: [120, 298, 204] } as const;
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
  const parts = useMemo(() => letter.parts.map((p) => penPaths(p, { weft: 6, warp: 10 })), [letter]);
  const [x, y, r] = letter.dot;
  const [handX, handY, handHeight] = HANDS[locale].map((n) => (n * width) / w) as [number, number, number];
  const reduced = useReducedMotion();
  const still = reduced || already;
  const laid = useSharedValue(still ? 1 : 0);
  const shown = useSharedValue(hand && still ? 1 : 0);
  useEffect(() => {
    if (still) return;
    laid.value = 0;
    laid.value = withDelay(150, withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.cubic) }));
    // The language can change here: the new letter is laid again, but the opening itself is not repeated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);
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
      <Path d={spiralPath(x, y, r * 0.13, r * 0.82, 2.3)} fill="none" stroke={markColors.ink} strokeWidth={r * 0.11} strokeLinecap="round" />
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
            {parts.map((p) => (
              <G key={p.edges.slice(0, 24)}>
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
