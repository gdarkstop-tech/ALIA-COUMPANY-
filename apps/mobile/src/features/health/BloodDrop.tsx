import type { BloodType } from '@ghayarly/shared';
import { blood } from '@ghayarly/tokens';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { ltr } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { DECORATIVE } from '@/ui/brand/svg';
import { play, Text, useInView, useMotionOn, type Keyframes } from '@/ui';

/** A drop in a box of 100 × 120, its tip at the top. */
const DROP = 'M50 2C58 20 94 52 94 78A44 40 0 0 1 6 78C6 52 42 20 50 2Z';
/** Everything around that drop: laid over the blood in the colour of the page, it leaves only the drop open. */
const AROUND = `M-4 -4H104V124H-4Z${DROP}`;
/** Two waves side by side; the piece slides by one of them. */
const WAVE = 'M0 8Q25 -2 50 8T100 8T150 8T200 8V140H0Z';

const FALLS = 3;
const EVERY = 420;
const FALL = 460;
const FULL = FALLS * EVERY + FALL + 260;

const falling: Keyframes = { '0%': { opacity: 0, transform: [{ translateY: -4 }, { scale: 0.5 }] }, '25%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] }, '92%': { opacity: 1, transform: [{ translateY: 26 }, { scale: 1 }] }, '100%': { opacity: 0, transform: [{ translateY: 30 }, { scale: 0.7 }] } };
const ring: Keyframes = { '0%': { opacity: 0, transform: [{ scale: 0.2 }] }, '30%': { opacity: 0.8, transform: [{ scale: 0.6 }] }, '100%': { opacity: 0, transform: [{ scale: 1.5 }] } };
const rising: Keyframes = { '0%': { transform: [{ translateY: '100%' }] }, '30%': { transform: [{ translateY: '68%' }] }, '58%': { transform: [{ translateY: '34%' }] }, '100%': { transform: [{ translateY: '0%' }] } };
const waving: Keyframes = { from: { transform: [{ translateX: '0%' }] }, to: { transform: [{ translateX: '-50%' }] } };
const showing: Keyframes = { from: { opacity: 0, transform: [{ scale: 0.4 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } };
const beating: Keyframes = { '0%': { transform: [{ scale: 1 }] }, '30%': { transform: [{ scale: 1.06 }] }, '60%': { transform: [{ scale: 0.99 }] }, '100%': { transform: [{ scale: 1 }] } };

/**
 * A blood type in a drop: drops fall on its tip, it fills up, and the type appears in it. Pressing it plays it again.
 * An unknown type stays an empty outline: nothing falls, and nothing looks like an answer.
 * `back` is the colour behind it. The type is said once, for a screen reader, by the text of the drop itself.
 */
export function BloodDrop({ type, width = 76, back }: { type: BloodType; width?: number; back: string }) {
  const { colors } = useTheme();
  const { locale } = useI18n();
  const on = useMotionOn();
  const { ref, onLayout, seen } = useInView();
  const [round, setRound] = useState(0);
  const height = width * 1.2;
  const known = type !== 'UNKNOWN';
  const room = width * 0.3;
  const move = known && on;
  const at = (delay: number, ms: number, ease?: 'out' | 'pop' | 'fall' | 'inOut' | 'linear') => ({ ms, delay, ease, run: seen });
  return (
    <Pressable testID="blood-drop" focusable={false} tabIndex={-1} disabled={!move} onPress={() => setRound((n) => n + 1)}>
      <View ref={ref} onLayout={onLayout} key={`${type}-${round}`} style={{ width, paddingTop: room, alignItems: 'center' }}>
        {move
          ? Array.from({ length: FALLS }, (_, i) => (
              <Animated.View key={i} {...DECORATIVE} style={[{ position: 'absolute', top: 0, opacity: 0 }, play(falling, at(i * EVERY, FALL, 'fall'))]}>
                <Svg width={width * 0.15} height={width * 0.18} viewBox="0 0 100 120" aria-hidden>
                  <Path d={DROP} fill={blood.full} />
                </Svg>
              </Animated.View>
            ))
          : null}
        <Animated.View style={[{ width, height }, move ? play(beating, at(FULL + 260, 620, 'inOut')) : null]}>
          {known ? (
            <View {...DECORATIVE} style={{ position: 'absolute', width, height }}>
              {/* The blood itself: a block with a moving surface, as high as it is full. It is cut inside the edge of what covers it. */}
              <View style={{ position: 'absolute', top: 1, bottom: 2, left: 2, right: 2, overflow: 'hidden' }}>
                <Animated.View style={[{ position: 'absolute', top: 0, left: -2, width, height }, move ? play(rising, at(FALL - 40, FULL - FALL, 'inOut')) : null]}>
                  <Animated.View style={[{ position: 'absolute', top: -height * 0.1, left: 0, width: width * 2, height: height * 1.2 }, move ? play(waving, { ...at(0, 1150, 'linear'), times: 4 }) : null]}>
                    <Svg width={width * 2} height={height * 1.2} viewBox="0 0 200 144" preserveAspectRatio="none" aria-hidden>
                      <Path d={WAVE} fill={blood.full} />
                    </Svg>
                  </Animated.View>
                </Animated.View>
              </View>
              <Svg width={width} height={height} viewBox="0 0 100 120" style={{ position: 'absolute', top: 0, left: 0 }} aria-hidden>
                <Path d="M93 86A44 40 0 0 1 7 86Q50 116 93 86Z" fill={blood.deep} opacity={0.5} />
                <Path d="M15 73Q17 59 29 42" stroke={blood.light} strokeWidth={5} strokeLinecap="round" fill="none" />
                <Path d={AROUND} fill={back} fillRule="evenodd" />
              </Svg>
            </View>
          ) : null}
          <Svg width={width} height={height} viewBox="0 0 100 120" style={{ position: 'absolute', top: 0, left: 0 }} aria-hidden>
            <Path d={DROP} fill="none" stroke={known ? blood.full : colors.borderStrong} strokeWidth={known ? 2.4 : 2.2} strokeDasharray={known ? undefined : [6, 6]} />
          </Svg>
          {move
            ? Array.from({ length: FALLS }, (_, i) => (
                <Animated.View key={i} {...DECORATIVE} style={[{ position: 'absolute', top: -3, left: width / 2 - 11, opacity: 0 }, play(ring, at(i * EVERY + FALL - 60, 420))]}>
                  <Svg width={22} height={10} viewBox="0 0 22 10" aria-hidden>
                    <Ellipse cx={11} cy={5} rx={9.5} ry={3.6} fill="none" stroke={blood.full} strokeWidth={1.2} />
                  </Svg>
                </Animated.View>
              ))
            : null}
          <View style={{ position: 'absolute', top: height * 0.3, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={move ? play(showing, at(FULL - 180, 460, 'pop')) : null}>
              <Text variant="title2" weight="semibold" align="center" maxFontSizeMultiplier={1.15} testID="blood-type" style={{ color: known ? blood.on : colors.textTertiary }}>
                {known ? ltr(type) : locale === 'ar' ? '؟' : '?'}
              </Text>
            </Animated.View>
          </View>
        </Animated.View>
      </View>
    </Pressable>
  );
}
