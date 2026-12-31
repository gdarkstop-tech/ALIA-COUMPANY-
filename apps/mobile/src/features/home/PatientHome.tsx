import { layout, radii, spacing, walls } from '@ghayarly/tokens';
import { useRouter, type Href } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { AccountButton } from '@/features/account/AccountButton';
import { useDay } from '@/features/care/hooks';
import { DayRing } from '@/features/home/DayRing';
import { useActivePatient } from '@/features/patient/hooks';
import { shortName } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Button, Icon, Pad, Pop, PressableScale, TetraSolLogo, Text, type IconName } from '@/ui';

/** The patient's front door: one question beside the dressed hand, and the strip that answers it. */
export function PatientWall() {
  const { t } = useI18n();
  const { base } = useTheme();
  const { width } = useWindowDimensions();
  const me = useMe();
  const router = useRouter();
  const { active } = useActivePatient();
  const day = useDay(active?.id);
  const ring = Math.min(212, Math.min(width, layout.maxContentWidth) * 0.47);
  return (
    <View style={{ paddingTop: spacing.xs, paddingBottom: spacing.xxl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
        <Text variant="callout" color="textSecondary" testID="home-greeting" numberOfLines={1} style={{ flexShrink: 1 }}>{t('home.hello', { name: shortName(me.data?.profile.displayName ?? '') })}</Text>
        <AccountButton named />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg }}>
        <View style={{ flex: 1 }}>
          <Text variant="display" accessibilityRole="header">{t('home.woundTitle')}</Text>
        </View>
        <DayRing size={ring} day={day.data} />
      </View>
      <Button testID="go-nurse" label={t('home.requestDressing')} onPress={() => router.push({ pathname: '/patient/care', params: { type: 'NURSE' } })} unroll edge={walls.patient[base].base} />
    </View>
  );
}

const ACTIONS: { icon: IconName; label: 'home.goDoctor' | 'home.goReading' | 'home.goStore'; href: Href; testID: string }[] = [
  { icon: 'stethoscope', label: 'home.goDoctor', href: '/patient/care', testID: 'go-doctor' },
  { icon: 'activity', label: 'home.goReading', href: { pathname: '/patient/readings', params: { add: '1' } }, testID: 'go-reading' },
  { icon: 'shopping-bag', label: 'home.goStore', href: '/patient/store', testID: 'go-store' },
];

/** The other things people come for, each named by what it does. Three pads of gauze, side by side. */
export function PatientActions() {
  const { t } = useI18n();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const pad = Math.floor((Math.min(width, layout.maxContentWidth) - 2 * layout.screenPadding - 2 * spacing.md) / 3);
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {ACTIONS.map((a, i) => (
        <Pop key={a.testID} delay={i * 90} ms={460}>
        <PressableScale testID={a.testID} accessibilityRole="button" accessibilityLabel={t(a.label)} onPress={() => router.push(a.href)}>
          <Pad width={pad} height={100} cut={16} foot={14}>
            <View style={{ alignItems: 'center', gap: 6, paddingTop: 12 }}>
              <Icon name={a.icon} size={26} weight={1.5} color="text" alive />
              <Text variant="footnote" weight="semibold" align="center" numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ maxWidth: pad - 12 }}>{t(a.label)}</Text>
            </View>
          </Pad>
        </PressableScale>
        </Pop>
      ))}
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
