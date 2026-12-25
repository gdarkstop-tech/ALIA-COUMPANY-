import type { Appointment, PatientDashboard } from '@ghayarly/shared';
import { layout, nicheColors, radii, spacing } from '@ghayarly/tokens';
import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { cairoClock, cairoDay, useVisitTitle } from '@/features/booking/shared';
import { shortName } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Icon, Niche, PressableScale, TetraSolLogo, Text, type IconName } from '@/ui';

/** The patient's front door: one question, one search field, three ways in. */
export function PatientWall() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const me = useMe();
  const router = useRouter();
  return (
    <View style={{ paddingTop: spacing.sm, paddingBottom: spacing.xxl }}>
      <Text variant="callout" color="textSecondary" testID="home-greeting">{t('home.hello', { name: shortName(me.data?.profile.displayName ?? '') })}</Text>
      <Text variant="display" style={{ marginBottom: spacing.lg, maxWidth: 300 }}>{t('home.helpTitle')}</Text>
      <PressableScale testID="home-search" accessibilityRole="search" accessibilityLabel={t('home.searchHint')} onPress={() => router.push({ pathname: '/patient/care', params: { focus: '1' } })} scaleTo={0.99} style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.surface }}>
        <Icon name="search" size={22} color="textSecondary" />
        <Text variant="body" color="textTertiary" numberOfLines={1} style={{ flex: 1 }}>{t('home.searchHint')}</Text>
      </PressableScale>
    </View>
  );
}

const DOORS: { icon: IconName; label: 'home.goDoctor' | 'home.goNurse' | 'home.goStore'; href: Href; testID: string }[] = [
  { icon: 'stethoscope', label: 'home.goDoctor', href: '/patient/care', testID: 'go-doctor' },
  { icon: 'house-plus', label: 'home.goNurse', href: { pathname: '/patient/care', params: { type: 'NURSE' } }, testID: 'go-nurse' },
  { icon: 'shopping-bag', label: 'home.goStore', href: '/patient/store', testID: 'go-store' },
];

/** Three arches on one shelf that runs across the whole screen. */
export function PatientArcade() {
  const { t } = useI18n();
  const { base } = useTheme();
  const router = useRouter();
  return (
    <View style={{ marginHorizontal: -layout.screenPadding, borderBottomWidth: 3, borderBottomColor: nicheColors[base].sill }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: layout.screenPadding, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
        {DOORS.map((d) => (
          <PressableScale key={d.testID} testID={d.testID} accessibilityRole="button" accessibilityLabel={t(d.label)} onPress={() => router.push(d.href)}>
            <Niche width={102} height={146} sill={0}>
              <View style={{ alignItems: 'center', gap: spacing.md, paddingBottom: spacing.lg }}>
                <Icon name={d.icon} size={31} weight={1.35} color="text" />
                <Text variant="callout" weight="semibold" align="center" numberOfLines={1}>{t(d.label)}</Text>
              </View>
            </Niche>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

export function NextAppointment({ a }: { a: Appointment }) {
  const { t, locale, pickL } = useI18n();
  const router = useRouter();
  const title = useVisitTitle();
  const { clock, period } = cairoClock(a.startsAt, locale);
  return (
    <PressableScale testID="home-next-appointment" accessibilityRole="button" onPress={() => router.push({ pathname: '/patient/appointments/[id]', params: { id: a.id } })} scaleTo={0.99} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
      <View style={{ flex: 1 }}>
        <Text variant="footnote" color="textTertiary">{t('home.nextTitle')}</Text>
        <Text variant="title3">{`${cairoDay(a.startsAt, locale)} ${clock} ${period}`}</Text>
        <Text variant="footnote" color="textSecondary">{`${pickL(a.provider, 'displayName')} · ${title(a)}`}</Text>
      </View>
      <Icon name="chevron-right" size={20} color="textTertiary" />
    </PressableScale>
  );
}

/** Four counts from the health file, each linking to it. */
export function HealthSnapshot({ d }: { d: PatientDashboard }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const h = d.healthSnapshot;
  const n = (v: number) => new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-EG').format(v);
  return (
    <PressableScale testID="home-snapshot" accessibilityRole="button" accessibilityLabel={t('home.snapshotTitle')} onPress={() => router.push('/patient/health')} scaleTo={0.99} style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="title2">{t('home.snapshotTitle')}</Text>
        <Icon name="chevron-right" size={20} color="textTertiary" />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {(
          [
            ['health.allergies', h.allergies],
            ['health.conditions', h.conditions],
            ['health.medications', h.medications],
            ['health.surgeries', h.surgeries],
          ] as const
        ).map(([key, v], i) => (
          <View key={key} style={{ flex: 1, paddingStart: i ? spacing.md : 0, borderStartWidth: i ? 1 : 0, borderStartColor: colors.border }}>
            {/* A dash, not a zero: nothing is written in the file, which is not the same as "none". */}
            <Text variant="title1" weight="regular" tabular color={v ? 'text' : 'textTertiary'}>{v ? n(v) : '—'}</Text>
            <Text variant="caption" color="textTertiary">{t(key)}</Text>
          </View>
        ))}
      </View>
      {h.profileCompleteness < 100 ? <Text variant="footnote" color="accentText">{t('home.profileComplete', { percent: h.profileCompleteness })}</Text> : null}
    </PressableScale>
  );
}

/** The store's own brand, on its supplied logo. */
export function TetraSolRow() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <PressableScale testID="home-tetrasol" accessibilityRole="button" onPress={() => router.push('/patient/store')} scaleTo={0.99} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
      <TetraSolLogo height={22} plate testID="home-tetrasol-logo" />
      <Text variant="footnote" color="textSecondary" style={{ flex: 1 }}>{t('home.tetrasolBody')}</Text>
      <Icon name="chevron-right" size={20} color="textTertiary" />
    </PressableScale>
  );
}
