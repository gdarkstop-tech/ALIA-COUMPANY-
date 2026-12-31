import { listSeparator } from '@ghayarly/i18n';
import type { Appointment, CareDay, HealthSeries, PatientDashboard, PatientSummary } from '@ghayarly/shared';
import { blocks, heroColors, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { cairoClock, daysFromToday, useVisitTitle } from '@/features/booking/shared';
import { useConsents } from '@/features/compliance/hooks';
import { Today } from '@/features/home/Today';
import { ProfileSwitcher, relationshipLabel } from '@/features/patient/ProfileSwitcher';
import { useAnalytics } from '@/features/readings/hooks';
import { pointValue } from '@/features/readings/TrendChart';
import { formatNumber, ltr } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Drop, Icon, Laid, PadPanel, PressableScale, Rise, StemClip, Text } from '@/ui';

const TZ = 'Africa/Cairo';
const FIRST: (HealthSeries['kind'] | null)[] = ['BLOOD_GLUCOSE', 'BLOOD_PRESSURE', 'PAIN_SCORE'];

/**
 * The patient's own file, the first thing under the wall and always above any ad: whose file it is, the next visit, the
 * latest readings and what the file holds. Values are shown as they were recorded, without judging them.
 */
export function PatientBoard({ d, day, next, patients, onSelect }: { d: PatientDashboard; day: CareDay | undefined; next: Appointment | undefined; patients: PatientSummary[]; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const p = d.activePatient;
  const own = p.relationship === 'SELF';
  return (
    <PadPanel plain testID="patient-board" style={{ paddingTop: 34, paddingBottom: spacing.sm, gap: spacing.lg }}>
      <View style={{ gap: spacing.md }}>
        <PressableScale testID="open-health-file" accessibilityRole="button" onPress={() => router.push('/patient/health')} scaleTo={0.99} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="title2" numberOfLines={1}>{own ? t('home.fileOwn') : t('home.fileOf', { name: p.displayName })}</Text>
            {own ? null : (
              <Text variant="footnote" color="textSecondary" testID="viewing-profile">{`${t('home.viewingProfile', { name: p.displayName })} · ${relationshipLabel(t, p)}`}</Text>
            )}
          </View>
          <Icon name="chevron-right" size={20} color="textTertiary" />
        </PressableScale>
        <ProfileSwitcher patients={patients} activeId={p.id} onSelect={onSelect} />
      </View>
      {day ? <Today day={day} patientId={p.id} /> : null}
      {/* A visit of today is already in the day above. */}
      {next && day?.items.some((i) => i.type === 'VISIT' && i.appointmentId === next.id) ? null : <NextVisit a={next} />}
      <LatestReadings patientId={p.id} />
      <Counts d={d} />
    </PadPanel>
  );
}

/** A leaf of the calendar for the next visit, or the way to book one. */
function NextVisit({ a }: { a: Appointment | undefined }) {
  const { t, locale, pickL } = useI18n();
  const { colors, base } = useTheme();
  const router = useRouter();
  const title = useVisitTitle();
  const row = { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.lg } as const;
  if (!a)
    return (
      <PressableScale testID="home-book-visit" accessibilityRole="button" onPress={() => router.push('/patient/care')} scaleTo={0.99} style={[row, { minHeight: 44 }]}>
        <Icon name="calendar" size={24} color="textSecondary" />
        <Text variant="callout" color="textSecondary" style={{ flex: 1 }}>{t('home.noVisit')}</Text>
        <Text variant="callout" weight="semibold" color="accentText">{t('home.bookVisit')}</Text>
      </PressableScale>
    );
  const tag = locale === 'ar' ? 'ar-EG' : 'en-GB';
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, { timeZone: TZ, ...o }).format(new Date(a.startsAt));
  const { clock, period } = cairoClock(a.startsAt, locale);
  const days = daysFromToday(a.startsAt);
  return (
    <PressableScale testID="home-next-appointment" accessibilityRole="button" onPress={() => router.push({ pathname: '/patient/appointments/[id]', params: { id: a.id } })} scaleTo={0.99} style={row}>
      <Drop delay={260}>
      <StemClip width={58} height={76} cut={11} foot={9} back={blocks[base]}>
        <View style={{ alignItems: 'center', paddingTop: 12 }}>
          <Text variant="title2" weight="semibold" tabular maxFontSizeMultiplier={1} style={{ color: heroColors.text, lineHeight: 30 }}>{part({ day: 'numeric' })}</Text>
          <Text variant="micro" maxFontSizeMultiplier={1} style={{ color: heroColors.textSecondary }}>{part({ month: 'short' })}</Text>
        </View>
      </StemClip>
      </Drop>
      <View style={{ flex: 1 }}>
        <Text variant="title3">{days > 0 ? t('home.nextInDays', { count: days }) : t('home.nextToday')}</Text>
        <Text variant="footnote" color="textSecondary">{`${days > 1 ? `${part({ weekday: 'long' })}${listSeparator(locale)}` : ''}${clock} ${period}`}</Text>
        <Text variant="footnote" color="textSecondary" numberOfLines={1}>{`${title(a)} · ${pickL(a.provider, 'displayName')}`}</Text>
      </View>
      <Icon name="chevron-right" size={20} color="textTertiary" />
    </PressableScale>
  );
}

/** Up to three measures with their last recorded value and its date. */
function LatestReadings({ patientId }: { patientId: string }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const consents = useConsents();
  const { data } = useAnalytics(patientId, 90);
  // Health data is off in the person's own privacy settings, or not loaded: say nothing here.
  if (!data || consents.data?.healthDataConsented === false) return null;
  const rank = (s: HealthSeries) => (FIRST.includes(s.kind) ? FIRST.indexOf(s.kind) : FIRST.length);
  const shown = data.series.filter((s) => s.kind && s.stats).sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  const day = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' });
  return (
    <PressableScale testID="home-readings" accessibilityRole="button" onPress={() => router.push('/patient/readings')} scaleTo={0.99} style={{ minHeight: 52, gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.lg }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="footnote" color="textSecondary">{t('home.lastReadings')}</Text>
        {shown.length ? <Icon name="chevron-right" size={18} color="textTertiary" /> : <Text variant="callout" weight="semibold" color="accentText">{t('home.addReading')}</Text>}
      </View>
      {shown.length ? (
        <View style={{ flexDirection: 'row' }}>
          {shown.map((s, i) => (
            <Rise key={s.key} style={{ flex: 1, paddingStart: i ? spacing.md : 0, borderStartWidth: i ? 1 : 0, borderStartColor: colors.divider }}>
              <Text variant="caption" color="textSecondary" numberOfLines={1}>{s.kind === 'PAIN_SCORE' ? t('home.pain') : t(`readings.kind_${s.kind!}`)}</Text>
              <Text variant="title2" weight="medium" tabular numberOfLines={1} maxFontSizeMultiplier={1.2}>{ltr(`${pointValue(s.stats!.latest)}${s.kind === 'PAIN_SCORE' ? '/10' : ''}`)}</Text>
              {s.kind === 'PAIN_SCORE' ? null : <Text variant="micro" color="textTertiary" numberOfLines={1}>{ltr(s.unit)}</Text>}
              <Text variant="micro" color="textTertiary" numberOfLines={1}>{day.format(new Date(s.stats!.latest.at))}</Text>
            </Rise>
          ))}
        </View>
      ) : null}
    </PressableScale>
  );
}

/** What the health file holds, in four counts. */
function Counts({ d }: { d: PatientDashboard }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const h = d.healthSnapshot;
  const counts = [['health.allergies', h.allergies], ['health.conditions', h.conditions], ['health.medications', h.medications], ['health.surgeries', h.surgeries]] as const;
  return (
    <PressableScale testID="home-snapshot" accessibilityRole="button" accessibilityLabel={`${t('home.snapshotTitle')}. ${counts.map(([k, v]) => `${t(k)}: ${v ? formatNumber(v, locale) : '—'}`).join('. ')}`} onPress={() => router.push('/patient/health')} scaleTo={0.99} style={{ borderTopWidth: 1, borderTopColor: colors.divider, paddingVertical: spacing.md, gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xxl }}>
      {counts.map(([key, v]) => (
        <View key={key} style={{ width: '44%', flexGrow: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="footnote" color="textSecondary">{t(key)}</Text>
          {/* A dash, not a zero: nothing is written in the file, which is not the same as "none". */}
          <Text variant="callout" weight="semibold" tabular color={v ? 'text' : 'textTertiary'}>{v ? formatNumber(v, locale) : '—'}</Text>
        </View>
      ))}
      </View>
      {h.profileCompleteness < 100 ? (
        <View style={{ marginTop: spacing.xs, gap: 6 }}>
          <Text variant="footnote" weight="medium" color="accentText">{t('home.profileComplete', { percent: formatNumber(h.profileCompleteness, locale) })}</Text>
          <Laid value={h.profileCompleteness / 100} />
        </View>
      ) : null}
    </PressableScale>
  );
}
