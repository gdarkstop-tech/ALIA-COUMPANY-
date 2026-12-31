import type { WeekReading, WeekSummary } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useAllowance } from '@/features/billing/useStoreBilling';
import { cairoDay, cairoTime } from '@/features/booking/shared';
import { useWeek } from '@/features/care/hooks';
import { PlanGate } from '@/features/care/PlanGate';
import { useActivePatient } from '@/features/patient/hooks';
import { ProfileSwitcher } from '@/features/patient/ProfileSwitcher';
import { useArea, useChange } from '@/features/wounds/scan/ScanShapes';
import { errorKey } from '@/lib/api';
import { dayLong } from '@/lib/day';
import { ltr, own } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { ErrorState, Header, Laid, ListRow, LoadingScreen, Rows, Screen, Section, Text } from '@/ui';

const value = (r: { mean: number; mean2: number | null }) => ltr(r.mean2 === null ? `${r.mean}` : `${r.mean}/${r.mean2}`);

function Reading({ r }: { r: WeekReading }) {
  const { t } = useI18n();
  return (
    <View testID={`week-${r.kind}`} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg, paddingVertical: spacing.md }}>
      <View style={{ flex: 1.2 }}>
        <Text variant="body" weight="medium">{t(`readings.kind_${r.kind}`)}</Text>
        <Text variant="footnote" color="textTertiary">{`${t('week.readingCount', { count: r.count })} · ${ltr(r.unit)}`}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="micro" color="textTertiary">{t('week.thisWeek')}</Text>
        <Text variant="title2" weight="semibold" tabular>{value(r)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="micro" color="textTertiary">{t('week.lastWeek')}</Text>
        <Text variant="title3" color="textSecondary" tabular>{r.before ? value(r.before) : '—'}</Text>
      </View>
    </View>
  );
}

function Week({ w }: { w: WeekSummary }) {
  const { t, locale, pickL } = useI18n();
  const router = useRouter();
  const area = useArea();
  const change = useChange();
  const { due, done, before } = w.reminders;
  return (
    <>
      {due ? (
        <Section title={t('week.reminders')} testID="week-reminders">
          <View style={{ gap: spacing.sm }}>
            <Text variant="title1" tabular>{t('week.remindersDone', { done, due })}</Text>
            <Laid value={done / due} height={10} />
            {before ? <Text variant="footnote" color="textSecondary">{t('week.remindersBefore', before)}</Text> : null}
          </View>
        </Section>
      ) : null}
      <Section title={t('week.readings')}>
        {w.readings.length ? <Rows>{w.readings.map((r) => <Reading key={r.kind} r={r} />)}</Rows> : <Text variant="callout" color="textTertiary">{t('week.noReadings')}</Text>}
      </Section>
      {w.wounds.length ? (
        <Section title={t('week.wound')}>
          <Rows>
            {w.wounds.map((x) => (
              <ListRow
                key={x.id}
                testID="week-wound"
                icon="bandage"
                title={`${own(x.label)}: ${x.areaMm2 === null ? t('week.notMeasured') : area(x.areaMm2)}`}
                subtitle={[x.change ? change(x.change) : null, x.photos ? t('week.photos', { count: x.photos }) : t('week.noPhotos')].filter(Boolean).join(' · ')}
                onPress={() => router.push({ pathname: '/patient/wounds/[id]', params: { id: x.id } })}
              />
            ))}
          </Rows>
        </Section>
      ) : null}
      {w.visits.length ? (
        <Section title={t('week.visitsDone')}>
          <Rows>
            {w.visits.map((v) => <ListRow key={v.appointmentId} icon="circle-check" title={t(`booking.kind_${v.kind}`)} subtitle={`${pickL(v, 'providerName')} · ${cairoDay(v.at, locale)}`} onPress={() => router.push({ pathname: '/patient/appointments/[id]', params: { id: v.appointmentId } })} />)}
          </Rows>
        </Section>
      ) : null}
      <Section title={t('week.ahead')} testID="week-ahead">
        {w.ahead.length ? (
          <Rows>
            {w.ahead.map((i) =>
              i.type === 'VISIT' ? (
                <ListRow key={i.appointmentId} icon="calendar" title={t(`booking.kind_${i.kind}`)} subtitle={`${pickL(i, 'providerName')} · ${cairoDay(i.at, locale)} ${cairoTime(i.at, locale)}`} onPress={() => router.push({ pathname: '/patient/appointments/[id]', params: { id: i.appointmentId } })} />
              ) : (
                <ListRow key={i.woundId} icon="camera" title={t('week.photoAhead', { label: own(i.label) })} subtitle={dayLong(i.date, locale)} onPress={() => router.push({ pathname: '/patient/wounds/[id]', params: { id: i.woundId } })} />
              ),
            )}
          </Rows>
        ) : (
          <Text variant="callout" color="textTertiary">{t('week.nothingAhead')}</Text>
        )}
      </Section>
      <Text variant="footnote" color="textTertiary">{t('week.note')}</Text>
    </>
  );
}

/** Seven days on one page, next to the seven before them (Gold and Platinum). */
export default function WeekPage() {
  const { t, locale } = useI18n();
  const { data: patients, active, setActive } = useActivePatient();
  const plan = useAllowance();
  const open = Boolean(plan.allowance?.weeklySummary);
  const q = useWeek(active?.id, open);
  return (
    <Screen testID="week-screen" header={<Header back title={t('week.title')} subtitle={q.data ? t('week.subtitle', { from: dayLong(q.data.from, locale), to: dayLong(q.data.to, locale) }) : undefined} />} refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {plan.isPending || !active ? (
        <LoadingScreen shape="cards" />
      ) : !open ? (
        <PlanGate part="week" icon="calendar-days" />
      ) : (
        <>
          {patients ? <ProfileSwitcher patients={patients} activeId={active.id} onSelect={setActive} /> : null}
          {q.isPending ? <LoadingScreen shape="cards" /> : q.error ? <ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} /> : <Week w={q.data} />}
        </>
      )}
    </Screen>
  );
}
