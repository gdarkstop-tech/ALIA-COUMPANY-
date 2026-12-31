import type { CareDay } from '@ghayarly/shared';
import { gauze, walls } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { isLate } from '@/features/care/hooks';
import { minutesInCairo } from '@/lib/day';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { DressedHand, DrawnPath, Icon, Pop, PressableScale } from '@/ui';
import { Roll } from '@/ui/brand/Gauze';
import { play, useMotionOn, type Keyframes } from '@/ui/motion/motion';

/** The drawing's own units; midnight at the foot, noon at the top, and round with the clock in both languages. */
const BOX = 200;
const C = BOX / 2;
const R = 88;
const DAY = 24 * 60;
/** Kept free at noon and midnight for the sun and the moon. */
const GAP = 40;
const point = (minute: number) => {
  const a = (minute / DAY) * 2 * Math.PI;
  return [C - R * Math.sin(a), C + R * Math.cos(a)] as const;
};
function arc(from: number, to: number) {
  const [a, b] = [point(from), point(to)];
  return `M${a[0].toFixed(2)} ${a[1].toFixed(2)}A${R} ${R} 0 ${to - from > DAY / 2 ? 1 : 0} 1 ${b[0].toFixed(2)} ${b[1].toFixed(2)}`;
}
const lengthOf = (minutes: number) => (minutes / DAY) * 2 * Math.PI * R;

type Bead = { minute: number; state: 'DONE' | 'LATE' | 'AHEAD' };
function beads(day: CareDay | undefined): Bead[] {
  const at = new Map<number, Bead>();
  for (const i of day?.items ?? []) {
    if (i.type === 'WOUND_PHOTO') continue;
    const minute = i.type === 'REMINDER' ? i.minute : minutesInCairo(i.at);
    const state = i.type === 'VISIT' ? (Date.parse(i.at) < Date.now() ? 'DONE' : 'AHEAD') : i.done ? 'DONE' : isLate(i) ? 'LATE' : 'AHEAD';
    const known = at.get(minute);
    // Two things at one hour are one bead, shown as the one that still needs the person.
    if (!known || known.state === 'DONE' || state === 'LATE') at.set(minute, { minute, state });
  }
  return [...at.values()].sort((a, b) => a.minute - b.minute);
}

const MS = 1500;
const DELAY = 350;

/**
 * The day, going round the dressed hand: the gauze runs from midnight to this moment and its roll stands at now; each
 * thing of the day is a bead at its hour. The list under it says the same in words.
 */
export function DayRing({ size, day }: { size: number; day: CareDay | undefined }) {
  const { t } = useI18n();
  const { base, colors } = useTheme();
  const router = useRouter();
  const on = useMotionOn();
  const [now, setNow] = useState(() => minutesInCairo(new Date().toISOString()));
  useEffect(() => {
    const id = setInterval(() => setNow(minutesInCairo(new Date().toISOString())), 60_000);
    return () => clearInterval(id);
  }, []);
  // Where the strip ended when the page opened: it is drawn once, then simply follows the clock.
  const [first] = useState(now);
  const k = size / BOX;
  const ground = walls.patient[base].base;
  const strip = arc(0, Math.max(1, now));
  const roll = 26;
  const turn: Keyframes = { from: { transform: [{ rotate: `${-(first / DAY) * 360}deg` }] }, to: { transform: [{ rotate: '0deg' }] } };
  const [x, y] = point(now);
  const list = beads(day);
  const due = day?.items.filter((i) => i.type === 'REMINDER') ?? [];
  const label = due.length ? `${t('day.title')}: ${t('day.todayDone', { done: due.filter((i) => i.type === 'REMINDER' && i.done).length, due: due.length })}` : t('day.title');
  return (
    <PressableScale testID="day-ring" accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push('/patient/reminders')} scaleTo={0.98} style={{ width: size, height: size }}>
      <View style={{ width: size, height: size, direction: 'ltr' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${BOX} ${BOX}`} aria-hidden>
          <Path d={arc(0, DAY / 2)} stroke={colors.borderStrong} strokeWidth={1.4} fill="none" />
          <Path d={arc(DAY / 2, DAY - 0.01)} stroke={colors.borderStrong} strokeWidth={1.4} fill="none" />
          <DrawnPath d={strip} length={lengthOf(now)} ms={MS} delay={DELAY} stroke={gauze.face} strokeWidth={9} fill="none" />
          <Path d={arc(DAY / 2 - GAP, DAY / 2 + GAP)} stroke={ground} strokeWidth={12} fill="none" />
          <Path d={arc(DAY - GAP, DAY - 0.01)} stroke={ground} strokeWidth={12} fill="none" />
          <Path d={arc(0, GAP)} stroke={ground} strokeWidth={12} fill="none" />
        </Svg>
        <View style={{ position: 'absolute', left: C * k - 9, top: (C - R) * k - 9 }}><Icon name="sun" size={18} color="textSecondary" /></View>
        <View style={{ position: 'absolute', left: C * k - 9, top: (C + R) * k - 9 }}><Icon name="moon" size={18} color="textSecondary" /></View>
        <View style={{ position: 'absolute', left: size * 0.17, top: size * 0.16 }}><DressedHand size={size * 0.66} /></View>
        {/* The roll goes round with the strip, on a layer that turns about the middle. */}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, on ? play(turn, { ms: MS, delay: DELAY, ease: 'inOut' }) : null]}>
          <View style={{ position: 'absolute', left: x * k - roll / 2, top: y * k - roll / 2 }}><Roll size={roll} edge={ground} /></View>
        </Animated.View>
        {list.map((b, i) => {
          const [bx, by] = point(b.minute);
          const d = 16;
          const fill = b.state === 'DONE' ? colors.success : ground;
          return (
            <View key={b.minute} style={{ position: 'absolute', left: bx * k - d / 2, top: by * k - d / 2 }}>
              <Pop delay={DELAY + MS + i * 110} ms={420}>
                <View testID={`day-bead-${b.state}`} style={{ width: d, height: d, borderRadius: d / 2, borderWidth: 2.5, borderColor: b.state === 'DONE' ? colors.success : b.state === 'LATE' ? colors.warning : colors.primary, backgroundColor: fill }} />
              </Pop>
            </View>
          );
        })}
      </View>
    </PressableScale>
  );
}
