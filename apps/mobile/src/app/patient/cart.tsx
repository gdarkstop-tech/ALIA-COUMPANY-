import { radii, spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useCart } from '@/features/store/hooks';
import { api, errorKey } from '@/lib/api';
import { formatNumber, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useStoreHref } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Badge, Button, EmptyState, ErrorState, Header, Icon, LoadingScreen, Notice, PressableScale, Rows, Screen, Text } from '@/ui';

export default function Cart() {
  const { t, pickL, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const storeHref = useStoreHref();
  const qc = useQueryClient();
  const cart = useCart();
  const update = useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) => (quantity <= 0 ? api.store.removeCartItem(id) : api.store.updateCartItem(id, quantity)),
    onSuccess: (data) => qc.setQueryData(['cart'], data),
  });

  return (
    <Screen
      testID="cart-screen"
      header={<Header back title={t('store.cart')} />}
      footer={
        cart.data?.lines.length ? (
          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="callout" color="textSecondary">{t('store.subtotal')}</Text>
              <Text variant="title3" tabular testID="cart-subtotal">{money(cart.data.subtotalPiasters, locale)}</Text>
            </View>
            <Button testID="go-checkout" label={t('store.checkout')} iconEnd="arrow-right" onPress={() => router.push('/patient/checkout')} />
          </View>
        ) : null
      }
    >
      {update.error ? <Notice tone="danger" body={t(errorKey(update.error))} /> : null}
      {cart.isPending ? (
        <LoadingScreen />
      ) : cart.error ? (
        <ErrorState message={t(errorKey(cart.error))} onRetry={() => void cart.refetch()} />
      ) : cart.data.lines.length === 0 ? (
        <EmptyState icon="shopping-bag" title={t('store.cartEmpty')} actionLabel={t('home.openStore')} onAction={() => router.replace(storeHref)} />
      ) : (
        <Rows>
        {cart.data.lines.map((l) => (
          <View key={l.id} testID={`cart-line-${l.productSlug}`} style={{ paddingVertical: spacing.lg }}>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <Icon name="bandage" color="primary" />
              <View style={{ flex: 1, gap: 3 }}>
                <Text variant="callout" weight="semibold">{pickL(l, 'productName')}</Text>
                <Text variant="caption" color="textTertiary">{pickL(l, 'variantLabel')} · {money(l.unitPricePiasters, locale)}</Text>
                <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
                  {l.forPatientName ? <Badge label={t('store.forPerson', { name: l.forPatientName })} tone="info" /> : null}
                  {l.isDemo ? <Badge label={t('app.demoBadge')} tone="demo" /> : null}
                </View>
              </View>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.md }}>
                <PressableScale accessibilityRole="button" accessibilityLabel={t(l.quantity === 1 ? 'common.remove' : 'common.decrease')} onPress={() => update.mutate({ id: l.id, quantity: l.quantity - 1 })} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={l.quantity === 1 ? 'trash-2' : 'minus'} size={16} />
                </PressableScale>
                <Text weight="semibold" tabular>{formatNumber(l.quantity, locale)}</Text>
                <PressableScale accessibilityRole="button" accessibilityLabel={t('common.increase')} onPress={() => update.mutate({ id: l.id, quantity: Math.min(20, l.quantity + 1) })} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="plus" size={16} />
                </PressableScale>
              </View>
              <Text variant="callout" weight="bold" tabular>{money(l.lineTotalPiasters, locale)}</Text>
            </View>
          </View>
        ))}
        </Rows>
      )}
    </Screen>
  );
}
