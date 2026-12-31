import type { MonthTitle } from '@ghayarly/shared';
import { gauze, radii, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { monthOnly } from '@/lib/day';
import { useI18n } from '@/providers/i18n';
import { Icon, Portrait, PressableScale, RatingLine, Section, Text } from '@/ui';
import { useMonthTitles, useTitleText } from './hooks';

function Holder({ m }: { m: MonthTitle }) {
  const { t, pickL } = useI18n();
  const router = useRouter();
  const title = useTitleText();
  const name = pickL(m, 'name');
  return (
    <PressableScale testID={`month-${m.type}`} accessibilityRole="button" accessibilityLabel={`${title(m)}: ${name}`} onPress={() => router.push({ pathname: '/patient/provider/[id]', params: { id: m.userId } })} scaleTo={0.98} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Portrait name={name} photoId={m.photoId} width={86} height={112} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.xs, backgroundColor: gauze.face, paddingHorizontal: spacing.sm, paddingVertical: 3, marginTop: spacing.sm }}>
        <Icon name="crown" size={15} tint={gauze.ink} alive />
        <Text variant="footnote" weight="semibold" style={{ color: gauze.ink }}>{title(m)}</Text>
      </View>
      <Text variant="body" weight="semibold" align="center" style={{ marginTop: spacing.xs }}>{name}</Text>
      <Text variant="footnote" color="textSecondary" align="center">{m.specialty ? t(`specialty.${m.specialty as 'GENERAL_SURGERY'}`) : t(m.gender === 'FEMALE' ? 'rewards.nurse_FEMALE' : 'rewards.nurse_MALE')}</Text>
      <RatingLine average={m.average} count={m.reviews} />
    </PressableScale>
  );
}

/** Doctor and nurse of the month that has ended, chosen by the patients. Nothing at all in a month nobody reached it. */
export function MonthTitles() {
  const { t, locale } = useI18n();
  const titles = useMonthTitles().data;
  if (!titles?.length) return null;
  return (
    <Section title={t('rewards.bestOf', { month: monthOnly(titles[0]!.month.slice(0, 7), locale) })} testID="month-titles">
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.lg }}>{titles.map((m) => <Holder key={m.type} m={m} />)}</View>
      <Text variant="footnote" color="textTertiary" align="center">{t('rewards.bestHow')}</Text>
    </Section>
  );
}

/** Beside somebody's name wherever they are listed. The order of the list knows nothing of it. */
export function MonthMark({ userId }: { userId: string }) {
  const title = useTitleText();
  const m = useMonthTitles().data?.find((x) => x.userId === userId);
  if (!m) return null;
  return (
    <View testID="month-mark" style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' }}>
      <Icon name="crown" size={16} color="accentText" />
      <Text variant="footnote" weight="semibold" color="accentText">{title(m, true)}</Text>
    </View>
  );
}
