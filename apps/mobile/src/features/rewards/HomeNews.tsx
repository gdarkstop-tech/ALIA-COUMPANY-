import { radii, spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Icon, PressableScale, Text } from '@/ui';
import { YearNews } from '@/features/membership/YearNews';
import { badgeIcon, REWARDS_KEY, useRewards } from './hooks';
import { Patch } from './Patch';

/** On the home page: what was just reached, until it is looked at or closed. One piece of news at a time; the year with us waits its turn. */
export function HomeNews() {
  const { t, pickL } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useRewards();
  const fresh = (q.data?.achievements ?? []).filter((a) => a.isNew);
  const close = useMutation({ mutationFn: () => api.rewards.seen(), onSuccess: () => qc.invalidateQueries({ queryKey: REWARDS_KEY }) });
  const [first] = fresh;
  if (q.isLoading) return null;
  if (!first || close.isPending || close.isSuccess) return <YearNews />;
  return (
    <View testID="reward-news" style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radii.lg, backgroundColor: colors.primarySoft }}>
      <PressableScale testID="reward-news-open" accessibilityRole="button" onPress={() => router.push('/settings/achievements')} scaleTo={0.99} style={{ flex: 1, minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingStart: spacing.md, paddingVertical: spacing.sm }}>
        <Patch icon={badgeIcon(first)} share={1} size={58} alive />
        <View style={{ flex: 1 }}>
          <Text variant="footnote" color="textSecondary">{t('rewards.freshMany', { count: fresh.length })}</Text>
          <Text variant="callout" weight="semibold">{pickL(first, 'name')}</Text>
          <Text variant="footnote" color="textSecondary">{first.giftPercent ? t('rewards.giftWas', { n: first.giftPercent }) : t('rewards.see')}</Text>
        </View>
      </PressableScale>
      <PressableScale testID="reward-news-close" accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => close.mutate()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="x" size={20} color="textSecondary" />
      </PressableScale>
    </View>
  );
}
