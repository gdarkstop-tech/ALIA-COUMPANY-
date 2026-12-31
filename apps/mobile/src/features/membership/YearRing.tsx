import { blocks, gauze, walls } from '@ghayarly/tokens';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { HeroTheme, useTheme } from '@/providers/theme';
import { DrawnPath, Icon, Pop, Text } from '@/ui';
import { Roll } from '@/ui/brand/Gauze';
import { play, useMotionOn, type Keyframes } from '@/ui/motion/motion';

const BOX = 200;
const C = BOX / 2;
const R = 84;
const MS = 1700;
const DELAY = 300;

/** A point on the ring, `share` of the way round from the top. */
const at = (share: number) => [C + R * Math.sin(share * 2 * Math.PI), C - R * Math.cos(share * 2 * Math.PI)] as const;
function strip(share: number) {
  const s = Math.min(0.9999, Math.max(0.004, share));
  const [x, y] = at(s);
  return `M${C} ${C - R}A${R} ${R} 0 ${s > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
}

/**
 * The years with us as gauze going round: one full turn for a full year, fastened at the top. Before the first year is over
 * the strip stands where the year stands, with its roll at the end.
 */
export function YearRing({ size, years, left, share }: { size: number; years: number; left: number; share: number }) {
  const { t } = useI18n();
  const { base, colors, role } = useTheme();
  const on = useMotionOn();
  const k = size / BOX;
  const full = years > 0;
  const part = full ? 1 : share;
  const ground = walls[role][base].base;
  // Orange gauze does not show on the nurses' orange wall: there it is white, like the threads of that wall.
  const face = ground === gauze.face ? walls[role][base].thread : gauze.face;
  const turn: Keyframes = { from: { transform: [{ rotate: `${-part * 360}deg` }] }, to: { transform: [{ rotate: '0deg' }] } };
  const [x, y] = at(part);
  const roll = 34;
  const badge = 48;
  const [big, small] = full ? [t('membership.big', { count: years }), t('membership.small', { count: years })] : [t('membership.daysLeft', { count: left }), t('membership.toFirst')];
  return (
    <View testID="year-ring" accessible accessibilityRole="image" accessibilityLabel={`${big} ${small}`} style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', width: size, height: size, direction: 'ltr' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${BOX} ${BOX}`} aria-hidden>
          <Circle cx={C} cy={C} r={R} stroke={colors.borderStrong} strokeWidth={1.2} fill="none" />
          <DrawnPath d={strip(part)} length={2 * Math.PI * R * Math.min(1, part) + 1} ms={MS} delay={DELAY} stroke={face} strokeWidth={15} fill="none" />
          <DrawnPath d={strip(part)} length={2 * Math.PI * R * Math.min(1, part) + 1} ms={MS} delay={DELAY} stroke={gauze.stitch} strokeOpacity={0.35} strokeWidth={0.8} fill="none" />
        </Svg>
        {full ? (
          <View style={{ position: 'absolute', left: C * k - badge / 2, top: (C - R) * k - badge / 2 }}>
            <Pop delay={DELAY + MS} ms={520}>
              <View testID="year-badge" style={{ width: badge, height: badge, borderRadius: badge / 2, borderWidth: 3, borderColor: face, backgroundColor: blocks[base], alignItems: 'center', justifyContent: 'center' }}>
                <HeroTheme><Icon name="award" size={24} color="text" /></HeroTheme>
              </View>
            </Pop>
          </View>
        ) : (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, on ? play(turn, { ms: MS, delay: DELAY, ease: 'inOut' }) : null]}>
            <View style={{ position: 'absolute', left: x * k - roll / 2, top: y * k - roll / 2 }}><Roll size={roll} face={face} edge={ground} /></View>
          </Animated.View>
        )}
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: size * 0.16 }}>
        <Text variant="display" align="center" tabular maxFontSizeMultiplier={1.1}>{big}</Text>
        <Text variant="callout" color="textSecondary" align="center" maxFontSizeMultiplier={1.1}>{small}</Text>
      </View>
    </View>
  );
}
