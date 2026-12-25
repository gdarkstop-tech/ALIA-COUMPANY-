import type { Appointment, PatientDashboard } from '@ghayarly/shared';
import { layout, radii, spacing, walls } from '@ghayarly/tokens';
import { useRouter, type Href } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { cairoClock, cairoDay, daysFromToday, useVisitTitle } from '@/features/booking/shared';
import { shortName } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { BrandMark, Button, Icon, Pad, PressableScale, Roll, Tape, TetraSolLogo, Text, type IconName } from '@/ui';

/** The patient's front door: one question beside the dressed hand, and the strip that answers it. */
export function PatientWall() {
  const { t } = useI18n();
  const { base } = useTheme();
  const { width } = useWindowDimensions();
  const me = useMe();
  const router = useRouter();
  const hand = Math.min(158, Math.min(width, layout.maxContentWidth) * 0.38);
  return (
    <View style={{ paddingTop: spacing.xs, paddingBottom: spacing.xxl }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
        <View style={{ flex: 1, paddingBottom: spacing.xl }}>
          <Text variant="callout" color="textSecondary" testID="home-greeting">{t('home.hello', { name: shortName(me.data?.profile.displayName ?? '') })}</Text>
          <Text variant="display" accessibilityRole="header">{t('home.woundTitle')}</Text>
        </View>
        <View style={{ marginEnd: -spacing.sm }}>
          <BrandMark size={hand} />
        </View>
      </View>
      <Button testID="go-nurse" label={t('home.requestDressing')} onPress={() => router.push({ pathname: '/patient/care', params: { type: 'NURSE' } })} unroll edge={walls.patient[base].base} />
    </View>
  );
}

const DOORS: { icon: IconName; label: 'home.goDoctor' | 'home.goAppointments' | 'home.goStore'; href: Href; testID: string }[] = [
  { icon: 'stethoscope', label: 'home.goDoctor', href: '/patient/care', testID: 'go-doctor' },
  { icon: 'calendar', label: 'home.goAppointments', href: '/patient/appointments', testID: 'go-appointments' },
  { icon: 'shopping-bag', label: 'home.goStore', href: '/patient/store', testID: 'go-store' },
];
const DOOR = { width: 104, height: 138 };

/** Three gauze pads held to the page by one strip that runs across the whole screen. */
export function PatientDoors() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <View style={{ marginHorizontal: -layout.screenPadding }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: layout.screenPadding, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
        {DOORS.map((d) => (
          <PressableScale key={d.testID} testID={d.testID} accessibilityRole="button" accessibilityLabel={t(d.label)} onPress={() => router.push(d.href)}>
            <Pad {...DOOR}>
              <View style={{ alignItems: 'center', gap: spacing.sm, paddingBottom: 8 }}>
                <Icon name={d.icon} size={31} weight={1.35} color="text" />
                <Text variant="callout" weight="semibold" align="center" numberOfLines={1} maxFontSizeMultiplier={1.2}>{t(d.label)}</Text>
              </View>
            </Pad>
          </PressableScale>
        ))}
      </View>
      <Tape height={18} style={{ position: 'absolute', bottom: 7, left: 0, right: 0 }} />
    </View>
  );
}

/** Search by name, specialty or area, above the doctors. */
export function FindField() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <PressableScale testID="home-search" accessibilityRole="search" accessibilityLabel={t('home.searchHint')} onPress={() => router.push({ pathname: '/patient/care', params: { focus: '1' } })} scaleTo={0.99} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.surface }}>
      <Icon name="search" size={21} color="textSecondary" />
      <Text variant="callout" color="textTertiary" numberOfLines={1} style={{ flex: 1 }}>{t('home.searchHint')}</Text>
    </PressableScale>
  );
}

/** How long until the next visit, beside a roll of gauze that is waiting for it. */
export function NextAppointment({ a }: { a: Appointment }) {
  const { t, locale, pickL } = useI18n();
  const router = useRouter();
  const title = useVisitTitle();
  const { clock, period } = cairoClock(a.startsAt, locale);
  const days = daysFromToday(a.startsAt);
  return (
    <PressableScale testID="home-next-appointment" accessibilityRole="button" onPress={() => router.push({ pathname: '/patient/appointments/[id]', params: { id: a.id } })} scaleTo={0.99} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
      <Roll size={62} />
      <View style={{ flex: 1 }}>
        <Text variant="title2">{days > 0 ? t('home.nextInDays', { count: days }) : t('home.nextToday')}</Text>
        <Text variant="footnote" color="textSecondary">{`${days > 0 ? `${cairoDay(a.startsAt, locale)} ` : ''}${clock} ${period}`}</Text>
        <Text variant="footnote" color="textSecondary">{`${title(a)} · ${pickL(a.provider, 'displayName')}`}</Text>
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
        <Text variant="title3">{t('home.snapshotTitle')}</Text>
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
            <Text variant="title1" tabular color={v ? 'text' : 'textTertiary'}>{v ? n(v) : '—'}</Text>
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
