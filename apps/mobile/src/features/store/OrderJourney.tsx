import type { Governorate, Order } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Icon, Pop, Text } from '@/ui';
import { DeliveryMap, type Leg } from './DeliveryMap';

const STAGES = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as const;
type Stage = (typeof STAGES)[number];
const LEG: Record<Stage, Leg> = { CONFIRMED: 'READY', PROCESSING: 'READY', SHIPPED: 'MOVING', DELIVERED: 'ARRIVED' };

/** From "your checkout is approved" to the door. Shown only once the server says the order is paid. */
export function OrderJourney({ order }: { order: Order }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  if (!order.paid || !(STAGES as readonly string[]).includes(order.status)) return null;
  const stage = order.status as Stage;
  const reached = STAGES.indexOf(stage);
  return (
    <View testID="order-journey" style={{ gap: spacing.lg }}>
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }} accessibilityLiveRegion="polite">
        <Pop key={stage}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={stage === 'SHIPPED' ? 'map-pin' : stage === 'DELIVERED' ? 'house' : 'check'} size={26} color="accentText" alive />
          </View>
        </Pop>
        <View style={{ flex: 1 }}>
          <Text variant="title2" testID="order-journey-title">{t(`orders.go_${stage}`)}</Text>
          <Text variant="callout" color="textSecondary">{t(`orders.goBody_${stage}`)}</Text>
        </View>
      </View>
      <DeliveryMap leg={LEG[stage]} to={t(`governorate.${order.delivery.governorate as Governorate}`)} />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {STAGES.map((s, i) => (
          <View key={s} style={{ flex: 1, gap: spacing.xs }}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= reached ? colors.accent : colors.divider }} />
            <Text variant="caption" weight={i === reached ? 'semibold' : 'regular'} color={i <= reached ? 'text' : 'textTertiary'}>{t(`orders.step_${s}`)}</Text>
          </View>
        ))}
      </View>
      {stage === 'SHIPPED' ? <Text variant="caption" color="textTertiary">{t('orders.mapNote')}</Text> : null}
    </View>
  );
}
