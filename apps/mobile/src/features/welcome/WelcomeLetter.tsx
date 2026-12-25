import { dee, gauze, ghayn, markColors, penPaths, spiralPath } from '@ghayarly/tokens';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { DECORATIVE } from '@/ui/brand/svg';

const CLOTH = '#F1EBDF';
const LETTERS = { ar: ghayn, en: dee } as const;
export const letterHeight = (locale: 'ar' | 'en', width: number) => (width * LETTERS[locale].box[1]) / LETTERS[locale].box[0];

/**
 * The first letter of the name, written once in gauze: غ in Arabic, D in English. Its roll is the only strong colour:
 * the dot of the غ. The cloth comes down from the roll when the screen opens, and then nothing moves.
 */
export function WelcomeLetter({ locale, width }: { locale: 'ar' | 'en'; width: number }) {
  const letter = LETTERS[locale];
  const [w, h] = letter.box;
  const height = letterHeight(locale, width);
  const parts = useMemo(() => letter.parts.map((p) => penPaths(p, { weft: 6, warp: 10 })), [letter]);
  const [x, y, r] = letter.dot;
  const reduced = useReducedMotion();
  const laid = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    laid.value = 0;
    laid.value = withDelay(200, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }));
  }, [locale, reduced, laid]);
  const reveal = useAnimatedStyle(() => ({ height: height * laid.value }));
  const svg = { width, height, viewBox: `0 0 ${w} ${h}` };
  return (
    <View {...DECORATIVE} style={{ width, height, direction: 'ltr' }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width, overflow: 'hidden' }, reveal]}>
        <Svg {...svg} aria-hidden>
          {parts.map((p) => (
            <G key={p.edges.slice(0, 24)}>
              <Path d={p.cloth} fill={CLOTH} stroke={CLOTH} strokeWidth={0.6} />
              <Path d={p.threads} fill="none" stroke={markColors.ink} strokeOpacity={0.22} strokeWidth={0.7} />
              <Path d={p.edges} fill="none" stroke={CLOTH} strokeWidth={2.4} strokeLinejoin="round" />
            </G>
          ))}
        </Svg>
      </Animated.View>
      <Svg {...svg} style={{ position: 'absolute', top: 0, left: 0 }} aria-hidden>
        <Circle cx={x} cy={y} r={r} fill={gauze.face} />
        <Path d={spiralPath(x, y, r * 0.13, r * 0.82, 2.3)} fill="none" stroke={markColors.ink} strokeWidth={r * 0.11} strokeLinecap="round" />
      </Svg>
    </View>
  );
}
