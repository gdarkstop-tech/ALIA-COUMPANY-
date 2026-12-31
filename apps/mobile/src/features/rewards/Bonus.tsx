import type { NurseBonus } from '@ghayarly/shared';
import { blocks, radii, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { monthOnly } from '@/lib/day';
import { money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Icon, Laid, Pop, PressableScale, Section, Text } from '@/ui';
import { useRewards } from './hooks';

const DOT = 26;

function useBonusLine() {
  const { t, locale } = useI18n();
  return (b: NurseBonus) => {
    const next = b.steps.find((s) => b.done < s.visits);
    return next ? t('rewards.bonusLeft', { count: next.visits - b.done, amount: money(next.bonusPiasters, locale) }) : t('rewards.bonusAll');
  };
}

/** The month as one strip of gauze that is laid from step to step; at each step stands what it brings. */
export function BonusTrack({ bonus }: { bonus: NurseBonus }) {
  const { t, locale } = useI18n();
  const { colors, base } = useTheme();
  const line = useBonusLine();
  return (
    <Section title={t('rewards.bonus', { month: monthOnly(bonus.month.slice(0, 7), locale) })} testID="nurse-bonus">
      <View>
        <Text variant="title1" testID="bonus-done">{bonus.done ? t('rewards.bonusDone', { count: bonus.done }) : t('rewards.bonusNone')}</Text>
        <Text variant="callout" color="textSecondary" testID="bonus-line">{line(bonus)}</Text>
      </View>
      <View style={{ flexDirection: 'row', paddingTop: spacing.sm }}>
        {bonus.steps.map((s, i) => {
          const from = bonus.steps[i - 1]?.visits ?? 0;
          const reached = bonus.done >= s.visits;
          return (
            <View key={s.visits} style={{ flex: 1 }} testID={`bonus-step-${s.visits}`}>
              <View style={{ height: DOT, justifyContent: 'center' }}>
                <Laid value={(bonus.done - from) / (s.visits - from)} height={8} delay={160 + i * 520} />
                <View style={{ position: 'absolute', end: 0, top: 0 }}>
                  <Pop delay={320 + i * 520}>
                    <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2, borderColor: reached ? blocks[base] : colors.borderStrong, backgroundColor: reached ? blocks[base] : colors.background, alignItems: 'center', justifyContent: 'center' }}>
                      {reached ? <Icon name="check" size={15} tint="#FFFFFF" weight={2.4} /> : null}
                    </View>
                  </Pop>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', paddingTop: spacing.xs }}>
                <Text variant="body" weight="semibold" tabular>{money(s.bonusPiasters, locale)}</Text>
                <Text variant="footnote" color="textSecondary">{t(s.given ? 'rewards.bonusGiven' : 'rewards.bonusStep', { count: s.visits })}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <Text variant="footnote" color="textTertiary">{t('rewards.bonusHow')}</Text>
    </Section>
  );
}

/** One line of it on the nurse's home page. */
export function BonusRow() {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const line = useBonusLine();
  const b = useRewards().data?.bonus;
  if (!b) return null;
  const next = b.steps.find((s) => b.done < s.visits);
  return (
    <PressableScale testID="home-bonus" accessibilityRole="button" onPress={() => router.push('/settings/achievements')} scaleTo={0.99} style={{ gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Icon name="gift" size={24} color="primary" alive />
        <View style={{ flex: 1 }}>
          <Text variant="body" weight="semibold">{t('rewards.bonus', { month: monthOnly(b.month.slice(0, 7), locale) })}</Text>
          <Text variant="footnote" color="textSecondary">{line(b)}</Text>
        </View>
        <Icon name="chevron-right" size={18} color="textTertiary" />
      </View>
      <Laid value={next ? b.done / next.visits : 1} height={6} />
    </PressableScale>
  );
}
