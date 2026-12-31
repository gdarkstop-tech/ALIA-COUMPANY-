import type { TranslationKey } from '@ghayarly/i18n';
import { BOOKING_DAYS_AHEAD, type AppointmentKind } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { api, errorKey } from '@/lib/api';
import { addDays, dayLong, todayInCairo } from '@/lib/day';
import { useI18n } from '@/providers/i18n';
import { Calendar, Chip, EmptyState, ErrorState, LoadingScreen, Rise, Text } from '@/ui';
import { cairoTime } from './shared';

type Visit = { providerUserId: string; kind: AppointmentKind; offeringId?: string | null; serviceId?: string | null };
const keyOf = (v: Visit) => `${v.kind}:${v.offeringId ?? v.serviceId ?? ''}`;

/** Call after a refusal: the days and times shown are asked for again. */
export function useRefreshSlots() {
  const qc = useQueryClient();
  return useCallback(() => Promise.all([qc.invalidateQueries({ queryKey: ['booking-calendar'] }), qc.invalidateQueries({ queryKey: ['availability'] })]), [qc]);
}

/** A day from the calendar (a day whose times are all taken is red and cannot be chosen), then one of its free times. */
export function SlotPicker({ visit, value, onChange }: { visit: Visit; value: string | null; onChange: (startsAt: string | null) => void }) {
  const { t, locale } = useI18n();
  const q = { kind: visit.kind, offeringId: visit.offeringId ?? undefined, serviceId: visit.serviceId ?? undefined };
  const key = keyOf(visit);
  const calendar = useQuery({ queryKey: ['booking-calendar', visit.providerUserId, key], queryFn: () => api.providers.calendar(visit.providerUserId, q) });
  const days = calendar.data?.days;
  const states = useMemo(() => new Map((days ?? []).map((d) => [d.day, d.state])), [days]);
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && states.get(picked) === 'OPEN' ? picked : (days?.find((d) => d.state === 'OPEN')?.day ?? null);
  const times = useQuery({
    queryKey: ['availability', visit.providerUserId, key, day],
    enabled: Boolean(day),
    queryFn: () => api.providers.availability(visit.providerUserId, { ...q, from: day!, days: 1 }),
  });
  const today = todayInCairo();

  if (calendar.isPending) return <LoadingScreen shape="times" />;
  if (calendar.error) return <ErrorState message={t(errorKey(calendar.error))} onRetry={() => void calendar.refetch()} />;
  if (!calendar.data.bookable) return <EmptyState compact icon="calendar" title={t(`booking.block_${calendar.data.blockedReason ?? 'NOT_OFFERED'}` as TranslationKey)} testID="booking-no-slots" />;
  return (
    <View style={{ gap: spacing.lg }}>
      <Calendar
        testID="booking-cal"
        value={day}
        min={today}
        max={addDays(today, BOOKING_DAYS_AHEAD)}
        states={states}
        onPick={(d) => {
          setPicked(d);
          onChange(null);
        }}
      />
      {!day ? (
        <EmptyState compact icon="calendar" title={t('booking.noSlotsAtAll')} testID="booking-no-slots" />
      ) : (
        <View style={{ gap: spacing.md }}>
          <Text variant="callout" weight="semibold">{t('booking.timesOn', { day: dayLong(day, locale) })}</Text>
          {times.isPending ? (
            <LoadingScreen shape="times" />
          ) : times.error ? (
            <ErrorState message={t(errorKey(times.error))} onRetry={() => void times.refetch()} />
          ) : (
            <Rise key={day} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {times.data.slots.map((s, i) => (
                <Chip key={s.startsAt} testID={`booking-slot-${i}`} label={cairoTime(s.startsAt, locale)} selected={value === s.startsAt} onPress={() => onChange(s.startsAt)} />
              ))}
            </Rise>
          )}
          <Text variant="caption" color="textTertiary">{t('booking.timesInCairo')}</Text>
        </View>
      )}
    </View>
  );
}
