import { radii, spacing } from '@ghayarly/tokens';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { addMonths, dayLong, dayNumber, monthName, monthOf, monthOnly, monthWeeks, todayInCairo, weekdayNames, type Day } from '@/lib/day';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Icon } from './Icon';
import { play, Pop, useMotionOn, type Keyframes } from './motion';
import { PressableScale } from './Pressable';
import { Text } from './Text';

export type DayState = 'OPEN' | 'FULL' | 'OFF';

type Props = {
  /** The chosen day, or the first of a range. */
  value: Day | null;
  /** The last day of a range. */
  until?: Day | null;
  onPick: (day: Day) => void;
  min?: Day;
  max?: Day;
  /** What is known about each day. FULL is filled with red, OFF is pale; neither can be chosen. */
  states?: ReadonlyMap<Day, DayState>;
  testID?: string;
};

const SLIDE = (from: number): Keyframes => ({ from: { opacity: 0, transform: [{ translateX: from }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } });
const [NEXT, BEFORE] = [SLIDE(28), SLIDE(-28)];

/** A month at a time: arrows to the next and the one before, and the name of the month opens the months of the year. */
export function Calendar({ value, until, onPick, min, max, states, testID = 'calendar' }: Props) {
  const { t, locale, isRTL } = useI18n();
  const { colors } = useTheme();
  const on = useMotionOn();
  const today = todayInCairo();
  const [month, setMonth] = useState(monthOf(value ?? (min && min > today ? min : max && max < today ? max : today)));
  const [ahead, setAhead] = useState<boolean | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [first, last] = [min ? monthOf(min) : '1900-01', max ? monthOf(max) : '2200-12'];
  const go = (to: string) => {
    if (to < first || to > last) return;
    setAhead(to > month);
    setMonth(to);
  };
  const year = Number(month.slice(0, 4));
  const step = (n: number) => (choosing ? go(clamp(addMonths(month, 12 * n), first, last)) : go(addMonths(month, n)));
  const canStep = (n: number) => (choosing ? (n < 0 ? `${year - 1}-12` >= first : `${year + 1}-01` <= last) : n < 0 ? month > first : month < last);
  const slide = on && ahead !== null ? play(ahead !== isRTL ? NEXT : BEFORE, { ms: 260 }) : null;
  const arrow = (n: number) => (
    <PressableScale
      testID={`${testID}-${n < 0 ? 'before' : 'next'}`}
      accessibilityRole="button"
      accessibilityLabel={t(choosing ? (n < 0 ? 'calendar.yearBefore' : 'calendar.yearNext') : n < 0 ? 'calendar.monthBefore' : 'calendar.monthNext')}
      disabled={!canStep(n)}
      onPress={() => step(n)}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={n < 0 ? 'chevron-left' : 'chevron-right'} size={22} color="textSecondary" />
    </PressableScale>
  );
  return (
    <View testID={testID} style={{ gap: spacing.sm, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow(-1)}
        <PressableScale
          testID={`${testID}-month`}
          accessibilityRole="button"
          accessibilityLabel={`${monthName(month, locale)}, ${t('calendar.chooseMonth')}`}
          aria-expanded={choosing}
          onPress={() => setChoosing((c) => !c)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: spacing.md }}
        >
          <Text variant="title3">{choosing ? new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { useGrouping: false }).format(year) : monthName(month, locale)}</Text>
          <Icon name={choosing ? 'chevron-up' : 'chevron-down'} size={18} color="textSecondary" />
        </PressableScale>
        {arrow(1)}
      </View>

      {choosing ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).map((m) => {
            const off = m < first || m > last;
            const here = m === month;
            return (
              <Pressable
                key={m}
                testID={`${testID}-m-${m}`}
                accessibilityRole="button"
                aria-selected={here}
                disabled={off}
                onPress={() => {
                  go(m);
                  setChoosing(false);
                }}
                style={{ width: '33.33%', minHeight: 56, alignItems: 'center', justifyContent: 'center' }}
              >
                <View style={{ minHeight: 44, minWidth: 88, paddingHorizontal: spacing.md, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: here ? colors.primary : 'transparent' }}>
                  <Text variant="callout" weight={here ? 'semibold' : 'regular'} style={{ color: here ? colors.textOnPrimary : off ? colors.textTertiary : colors.text, opacity: off ? 0.5 : 1 }}>{monthOnly(m, locale)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Animated.View key={month} style={slide}>
          <View style={{ flexDirection: 'row' }} aria-hidden importantForAccessibility="no-hide-descendants">
            {weekdayNames(locale).map((w) => (
              <View key={w} style={{ flex: 1, alignItems: 'center', paddingVertical: 6 }}>
                <Text variant="caption" color="textTertiary" maxFontSizeMultiplier={1.2} numberOfLines={1}>{w}</Text>
              </View>
            ))}
          </View>
          {monthWeeks(month).map((week, i) => (
            <View key={i} style={{ flexDirection: 'row' }}>
              {week.map((day, j) =>
                day ? (
                  <DayCell
                    key={day}
                    day={day}
                    state={(min && day < min) || (max && day > max) ? 'OFF' : states ? (states.get(day) ?? 'OFF') : 'OPEN'}
                    today={day === today}
                    edge={day === value || day === until}
                    inside={Boolean(value && until && day > value && day < until)}
                    onPick={onPick}
                    testID={`${testID}-d-${day}`}
                  />
                ) : (
                  <View key={j} style={{ flex: 1 }} />
                ),
              )}
            </View>
          ))}
        </Animated.View>
      )}

      {states ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, rowGap: 6, paddingTop: 4 }}>
          <Key colour={colors.success} label={t('calendar.open')} />
          <Key colour={colors.danger} label={t('calendar.full')} />
          <Key colour={colors.borderStrong} label={t('calendar.off')} />
        </View>
      ) : null}
    </View>
  );
}

const clamp = (m: string, a: string, b: string) => (m < a ? a : m > b ? b : m);

function Key({ colour, label }: { colour: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colour }} />
      <Text variant="caption" color="textSecondary">{label}</Text>
    </View>
  );
}

function DayCell({ day, state, today, edge, inside, onPick, testID }: { day: Day; state: DayState; today: boolean; edge: boolean; inside: boolean; onPick: (d: Day) => void; testID: string }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const full = state === 'FULL';
  const free = state === 'OPEN';
  const number = (
    <View
      style={{
        width: 42,
        height: 42,
        borderRadius: radii.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: edge ? colors.primary : inside ? colors.primarySoft : full ? colors.danger : 'transparent',
        borderWidth: today && !edge ? 1.5 : 0,
        borderColor: colors.accent,
      }}
    >
      <Text
        variant="body"
        tabular
        weight={edge || today ? 'semibold' : 'regular'}
        maxFontSizeMultiplier={1.2}
        style={{ color: edge ? colors.textOnPrimary : full ? colors.surface : free ? colors.text : colors.textTertiary, opacity: state === 'OFF' ? 0.55 : 1 }}
      >
        {dayNumber(day, locale)}
      </Text>
    </View>
  );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${dayLong(day, locale)}${full ? `, ${t('calendar.full')}` : state === 'OFF' ? `, ${t('calendar.off')}` : ''}`}
      aria-selected={edge || inside}
      aria-disabled={!free}
      disabled={!free}
      onPress={() => onPick(day)}
      style={({ hovered }: { hovered?: boolean; pressed: boolean }) => ({ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', transform: [{ scale: hovered && free ? 1.08 : 1 }] })}
    >
      {edge ? <Pop ms={260}>{number}</Pop> : number}
    </Pressable>
  );
}
