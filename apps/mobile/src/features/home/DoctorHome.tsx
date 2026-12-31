import type { Appointment } from '@ghayarly/shared';
import { blocks, layout, radii, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { AppointmentRow, cairoClock, cairoDay, cairoDayKey, isTodayInCairo, useStartsIn, useVisitTitle } from '@/features/booking/shared';
import { formatNumber, greetingKey, shortName } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { HeroTheme, useTheme } from '@/providers/theme';
import { Button, EmptyState, Nuqta, Pop, Portrait, PressableScale, Rows, Section, Text } from '@/ui';
import { AllAppointments, LatestReview, ManageWork, RatingAndEarnings, RequestsRow, WallTop, type ClinicianHomeProps } from './ClinicianParts';

/** The doctor's desk: their portrait stands on the edge of the wall, in front of one sweep of gauze. */
export function DoctorWall({ upcoming, status }: { upcoming: Appointment[] | undefined; status: string | undefined }) {
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const me = useMe();
  const name = me.data?.profile.displayName ?? '';
  const today = upcoming?.filter((a) => isTodayInCairo(a.startsAt)).length;
  const portrait = Math.min(134, Math.min(width, layout.maxContentWidth) * 0.335);
  return (
    <View style={{ minHeight: 268 }}>
      <WallTop status={status} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xl, flex: 1 }}>
        <View style={{ flex: 1, paddingTop: spacing.sm, paddingBottom: spacing.xxl }}>
          <Text variant="display" testID="clinician-greeting">{t(greetingKey(), { name: shortName(name) })}</Text>
          <Text variant="callout" color="textSecondary" style={{ marginTop: spacing.xs }}>{today === undefined ? ' ' : today ? t('provider.patientsToday', { count: today }) : t('provider.quietDay')}</Text>
        </View>
        <View style={{ justifyContent: 'flex-end', paddingHorizontal: 8 }}>
          <Portrait name={name || '?'} photoId={me.data?.profile.photoId} width={portrait} height={portrait * 1.37} />
        </View>
      </View>
    </View>
  );
}

const DAYS = 6;

/** Six days, today first. Each appointment is the dot of a letter under its day. */
function WeekStrip({ upcoming }: { upcoming: Appointment[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const tag = locale === 'ar' ? 'ar-EG' : 'en-EG';
  const count = new Map<string, number>();
  for (const a of upcoming) count.set(cairoDayKey(a.startsAt), (count.get(cairoDayKey(a.startsAt)) ?? 0) + 1);
  const days = Array.from({ length: DAYS }, (_, i) => {
    const key = cairoDayKey(new Date(Date.now() + i * 864e5).toISOString());
    // Noon UTC of the Cairo day: the same date in any time zone the phone is set to.
    const date = new Date(`${key}T12:00:00Z`);
    const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, { timeZone: 'UTC', ...o }).format(date);
    return { key, name: f({ weekday: 'short' }), full: f({ weekday: 'long' }), n: date.getUTCDate(), visits: count.get(key) ?? 0 };
  });
  return (
    <PressableScale
      testID="week-strip"
      accessibilityRole="button"
      accessibilityLabel={`${t('provider.nextDays')}. ${days.filter((d) => d.visits).map((d) => `${d.full}: ${t('provider.dayCount', { count: d.visits })}`).join('. ')}`}
      onPress={() => router.push('/clinician/appointments')}
      scaleTo={0.99}
      style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -spacing.sm }}
    >
      {days.map((d, i) => {
        const day = <Day key={d.key} name={d.name} n={formatNumber(d.n, locale)} visits={d.visits} today={!i} delay={i * 60} />;
        return i ? day : <HeroTheme key={d.key}>{day}</HeroTheme>;
      })}
    </PressableScale>
  );
}

function Day({ name, n, visits, today, delay }: { name: string; n: string; visits: number; today: boolean; delay: number }) {
  const { base } = useTheme();
  return (
    <Pop delay={delay} style={{ width: 48, alignItems: 'center', paddingTop: 6, paddingBottom: 7, borderRadius: radii.sm, backgroundColor: today ? blocks[base] : undefined }}>
      <Text variant="micro" numberOfLines={1} maxFontSizeMultiplier={1.15} color={today ? 'textSecondary' : 'textTertiary'}>{name}</Text>
      <Text variant="title3" weight="regular" tabular maxFontSizeMultiplier={1.15}>{n}</Text>
      <View style={{ flexDirection: 'row', gap: 2, height: 7 }}>
        {Array.from({ length: Math.min(visits, 4) }, (_, k) => (
          <Pop key={k} delay={delay + 300 + k * 90}><Nuqta size={7} color="textSecondary" /></Pop>
        ))}
      </View>
    </Pop>
  );
}

export function DoctorHome({ d, upcoming, requests, rating, reviews }: ClinicianHomeProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const title = useVisitTitle();
  const [next, ...rest] = upcoming;
  const startsIn = useStartsIn(next?.startsAt);
  const open = (id: string) => router.push({ pathname: '/clinician/appointment/[id]', params: { id } });
  return (
    <>
      <RequestsRow requests={requests} />
      <WeekStrip upcoming={upcoming} />
      {next ? (
        <View style={{ gap: spacing.lg }} testID="next-appointment">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: spacing.lg }}>
            <View style={{ flex: 1 }}>
              <Text variant="footnote" color="textTertiary">{t(next.status === 'IN_PROGRESS' ? 'provider.patientNow' : 'provider.nextPatient')}{startsIn ? ` · ${startsIn}` : ''}</Text>
              <Text variant="title2" numberOfLines={2}>{next.patient.displayName}</Text>
              <Text variant="footnote" color="textTertiary">{title(next)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text variant="hero" tabular>
                {cairoClock(next.startsAt, locale).clock}
                <Text variant="callout" color="textTertiary"> {cairoClock(next.startsAt, locale).period}</Text>
              </Text>
              {isTodayInCairo(next.startsAt) ? null : <Text variant="footnote" color="textTertiary">{cairoDay(next.startsAt, locale)}</Text>}
            </View>
          </View>
          <Button label={t('provider.openAppointment')} onPress={() => open(next.id)} testID="open-next" unroll />
        </View>
      ) : (
        <EmptyState icon="calendar" title={t('provider.noneTitle')} body={t('provider.noneBody')} />
      )}
      {rest.length ? (
        <Section title={t('provider.nextAppointments')} action={<AllAppointments />}>
          <Rows>
            {rest.slice(0, 4).map((a) => (
              <AppointmentRow key={a.id} a={a} onPress={() => open(a.id)} />
            ))}
          </Rows>
        </Section>
      ) : null}
      <RatingAndEarnings d={d} rating={rating} period="week" />
      <LatestReview reviews={reviews} />
      <ManageWork d={d} />
    </>
  );
}
