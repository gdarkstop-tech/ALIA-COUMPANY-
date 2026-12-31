import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { Badge, Button, Icon, Text, type IconName } from '@/ui';

/** What a plan would open here, in one honest paragraph, and the way to the plans. */
export function PlanGate({ part, icon }: { part: 'familyDay' | 'week' | 'report'; icon: IconName }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <View testID={`plan-gate-${part}`} style={{ gap: spacing.md, alignItems: 'flex-start', paddingVertical: spacing.md }}>
      <Icon name={icon} size={34} weight={1.5} color="primary" alive />
      <Badge label={t('plans.gateTag')} tone="accent" icon="crown" />
      <Text variant="title2" accessibilityRole="header">{t(`${part}.gateTitle`)}</Text>
      <Text variant="callout" color="textSecondary">{t(`${part}.gateBody`)}</Text>
      <Button testID="plan-gate-open" label={t('plans.gateAction')} icon="crown" onPress={() => router.push({ pathname: '/settings/subscription', params: { plan: 'GOLD' } })} />
    </View>
  );
}
