import { markArtwork, markAspect, markBox, markPaint } from '@ghayarly/tokens';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/providers/theme';
import { play, useMotionOn, type Keyframes } from '../motion/motion';
import { Wipe } from '../motion/Wipe';
import { BrandMark, MARK_LABEL } from './BrandMark';

/** The turns of gauze in the order a nurse lays them: from the wrist up. */
const TURNS = markArtwork.hand.gauze.split(/(?=M)/).reverse();
const EACH = 300;
const START = 260;
const WOUND = START + TURNS.length * EACH + 420;

const LEAVE: Keyframes = { '0%': { opacity: 1 }, '88%': { opacity: 1 }, '100%': { opacity: 0 } };
const TAIL: Keyframes = { from: { opacity: 0, transform: [{ rotate: '-50deg' }] }, to: { opacity: 1, transform: [{ rotate: '0deg' }] } };
const WAVE: Keyframes = Object.fromEntries([0, -9, 8, -6, 4, 0].map((d, i) => [`${i * 20}%`, { transform: [{ rotate: `${d}deg` }] }]));

/** The mark, dressed in front of you: the bare hand, its turns of gauze one by one, the loose end, and then it waves. */
export function DressedHand({ size }: { size: number }) {
  const on = useMotionOn();
  const { scheme } = useTheme();
  const [done, setDone] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setDone(true), WOUND + 200);
    return () => clearTimeout(id);
  }, []);
  if (!on) return <BrandMark size={size} />;
  const width = size * 0.92;
  const height = width / markAspect('hand');
  const paint = markPaint({ inverse: scheme === 'dark' });
  const piece = (d: string, fill: string) => (
    <Svg width={width} height={height} viewBox={markBox('hand').join(' ')} aria-hidden>
      <Path d={d} fill={fill} />
    </Svg>
  );
  const place = { position: 'absolute', top: 0, left: 0, width, height } as const;
  return (
    <Animated.View style={{ width: size, height: size, transformOrigin: '46% 92%', ...play(WAVE, { ms: 1100, delay: WOUND, ease: 'inOut' }) }}>
      {done ? (
        <BrandMark size={size} />
      ) : (
        <View accessible accessibilityRole="image" accessibilityLabel={MARK_LABEL} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width, height }}>
            <View style={place}>{piece(markArtwork.hand.ink, paint.ink)}</View>
            {/* The palm under the gauze. It goes once it is covered, so no dark edge shows between the turns. */}
            <Animated.View style={[place, { opacity: 0 }, play(LEAVE, { ms: WOUND, ease: 'linear' })]}>{piece(markArtwork.hand.gauze, paint.ink)}</Animated.View>
            {TURNS.map((d, i) => (
              <Wipe key={d} from={i % 2 ? 'left' : 'right'} ms={EACH + 120} delay={START + i * EACH} style={place}>
                {piece(d, paint.gauze)}
              </Wipe>
            ))}
            <Animated.View style={[place, { transformOrigin: '72% 90%' }, play(TAIL, { ms: 380, delay: WOUND - 380, ease: 'pop' })]}>{piece(markArtwork.hand.fold, paint.fold)}</Animated.View>
          </View>
        </View>
      )}
    </Animated.View>
  );
}
