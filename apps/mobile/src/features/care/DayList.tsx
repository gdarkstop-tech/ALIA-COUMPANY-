import type { DayItem, DayReminder, ReminderKind } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';
import { cairoClock } from '@/features/booking/shared';
import { own } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, DrawnPath, Icon, PressableScale, Rise, Text, type IconName } from '@/ui';
import { isLate, useTick } from './hooks';

export const REMINDER_ICON: Record<ReminderKind, IconName> = { MEDICATION: 'pill', DRESSING: 'bandage', READING: 'activity', WOUND_PHOTO: 'camera', OTHER: 'bell' };
const RING = 26;

/** The ring a reminder is ticked in: the mark is drawn when it is done. */
function Ring({ done, late }: { done: boolean; late: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1.5, borderColor: done ? colors.success : late ? colors.warning : colors.borderStrong, backgroundColor: done ? colors.success : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
      {done ? (
        <Svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
          <DrawnPath d="M3 8.6l3.2 3.2L13 5" length={15} ms={260} stroke={colors.surface} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      ) : null}
    </View>
  );
}

/** One moment of the day on its thread: the hour, the knot, and what it is. */
function Moment({ at, knot, last, children }: { at: string | null; knot: ReactNode; last: boolean; children: ReactNode }) {
  const { locale } = useI18n();
  const { colors } = useTheme();
  const time = at ? cairoClock(at, locale) : null;
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md, minHeight: 60 }}>
      <View style={{ width: 52, paddingTop: 10 }}>
        {time ? (
          <>
            <Text variant="callout" weight="semibold" tabular maxFontSizeMultiplier={1.3}>{time.clock}</Text>
            <Text variant="micro" color="textTertiary" maxFontSizeMultiplier={1.3}>{time.period}</Text>
          </>
        ) : null}
      </View>
      <View style={{ width: 44, alignItems: 'center' }}>
        {last ? null : <View style={{ position: 'absolute', top: 30, bottom: -14, width: 1.5, backgroundColor: colors.divider }} />}
        {knot}
      </View>
      <View style={{ flex: 1, paddingTop: 10, paddingBottom: spacing.md }}>{children}</View>
    </View>
  );
}

function Mark({ icon }: { icon: IconName }) {
  const { colors } = useTheme();
  return (
    <View style={{ height: 44, justifyContent: 'center', backgroundColor: 'transparent' }}>
      <View style={{ paddingVertical: 4, backgroundColor: colors.surface }}>
        <Icon name={icon} size={22} color="primary" alive />
      </View>
    </View>
  );
}

function ReminderMoment({ r, patientId, last }: { r: DayReminder; patientId: string; last: boolean }) {
  const { t } = useI18n();
  const tick = useTick(patientId);
  const late = isLate(r);
  return (
    <Moment
      at={r.at}
      last={last}
      knot={
        <PressableScale testID={`tick-${r.minute}`} accessibilityRole="checkbox" accessibilityState={{ checked: r.done }} aria-checked={r.done} accessibilityLabel={`${r.title}: ${t(r.done ? 'day.tick' : 'day.untick')}`} onPress={() => tick.mutate({ r, done: !r.done })} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ring done={r.done} late={late} />
        </PressableScale>
      }
    >
      <Text variant="body" weight="medium" color={r.done ? 'textTertiary' : 'text'}>{r.title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Icon name={REMINDER_ICON[r.kind]} size={15} color="textTertiary" />
        <Text variant="footnote" color="textTertiary">{t(`day.kind_${r.kind}`)}</Text>
        {late ? <Badge label={t('day.late')} tone="warning" /> : null}
      </View>
    </Moment>
  );
}

/** Everything the day holds, in order: what has no hour first, then by the clock. */
export function DayList({ items, patientId }: { items: DayItem[]; patientId: string }) {
  const { t, pickL } = useI18n();
  const router = useRouter();
  return (
    <View testID="day-list">
      {items.map((i, n) => {
        const last = n === items.length - 1;
        if (i.type === 'REMINDER') return <Rise key={`${i.reminderId}-${i.minute}`}><ReminderMoment r={i} patientId={patientId} last={last} /></Rise>;
        const visit = i.type === 'VISIT';
        return (
          <Rise key={visit ? i.appointmentId : i.woundId}>
            <Moment at={i.at} last={last} knot={<Mark icon={visit ? (i.kind === 'NURSE_HOME_VISIT' ? 'bandage' : 'stethoscope') : 'camera'} />}>
              <PressableScale
                testID={visit ? 'day-visit' : 'day-photo'}
                accessibilityRole="button"
                scaleTo={0.99}
                onPress={() => router.push(visit ? { pathname: '/patient/appointments/[id]', params: { id: i.appointmentId } } : { pathname: '/patient/wounds/[id]', params: { id: i.woundId } })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 34 }}
              >
                <View style={{ flex: 1 }}>
                  <Text variant="body" weight="medium">{visit ? t(`booking.kind_${i.kind}`) : t('day.photoDue', { label: own(i.label) })}</Text>
                  <Text variant="footnote" color="textTertiary">{visit ? pickL(i, 'providerName') : t('day.photoWhy')}</Text>
                </View>
                {visit && i.awaitsPayment ? <Badge label={t('booking.payToKeep')} tone="warning" /> : null}
                <Icon name="chevron-right" size={18} color="textTertiary" />
              </PressableScale>
            </Moment>
          </Rise>
        );
      })}
    </View>
  );
}
