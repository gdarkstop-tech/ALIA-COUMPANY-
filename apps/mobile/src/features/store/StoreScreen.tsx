import { radii, spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { stockTone, useCart } from './hooks';
import { ProductVisual } from './ProductVisual';
import { api, errorKey } from '@/lib/api';
import { money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, Button, Card, EmptyState, ErrorState, Header, Icon, LoadingScreen, Notice, PressableScale, Screen, Section, TetraSolLogo, Text, useToast } from '@/ui';

/** The TetraSol store. Patients, doctors and nurses all buy from this one screen. */
export function StoreScreen() {
  const { t, pickL, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const products = useQuery({ queryKey: ['products'], queryFn: () => api.store.products() });
  const bundles = useQuery({ queryKey: ['bundles'], queryFn: () => api.store.bundles() });
  const cart = useCart();
  const qc = useQueryClient();
  const toast = useToast();
  const addBundle = useMutation({
    mutationFn: (bundleId: string) => api.store.addToCart({ bundleId, quantity: 1 }),
    onSuccess: (c) => {
      qc.setQueryData(['cart'], c);
      toast(t('store.added'));
    },
  });
  const count = cart.data?.itemCount ?? 0;

  return (
    <Screen
      testID="tetrasol-store"
      header={
        <Header
          title={t('store.title')}
          subtitle={t('store.subtitle')}
          right={
            <PressableScale testID="open-cart" accessibilityRole="button" accessibilityLabel={t('store.cart')} onPress={() => router.push('/patient/cart')} style={{ width: 44, height: 44, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="shopping-bag" size={20} />
              {count > 0 ? (
                <View style={{ position: 'absolute', top: -2, end: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                  <Text variant="micro" weight="bold" color="textOnPrimary" testID="cart-count">{count}</Text>
                </View>
              ) : null}
            </PressableScale>
          }
        />
      }
      refreshing={products.isRefetching}
      onRefresh={() => {
        void products.refetch();
        void bundles.refetch();
      }}
    >
      <Card testID="tetrasol-banner" style={{ gap: spacing.md, alignItems: 'center' }}>
        <TetraSolLogo variant="full" height={64} testID="tetrasol-logo" style={{ alignSelf: 'center' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="shield-check" size={18} color="primary" />
          <Text variant="footnote" color="textSecondary" style={{ flexShrink: 1 }}>{t('store.exclusive')}</Text>
        </View>
      </Card>
      {products.data?.some((p) => p.isDemo) ? <Notice tone="demo" body={t('store.demoProductNotice')} testID="store-demo-notice" /> : null}
      {products.isPending ? (
        <LoadingScreen />
      ) : products.error ? (
        <ErrorState message={t(errorKey(products.error))} onRetry={() => void products.refetch()} />
      ) : products.data.length === 0 ? (
        <EmptyState icon="bandage" title={t('store.title')} body={t('store.catalogEmpty')} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }} testID="product-grid">
          {products.data.map((p, i) => (
            <Animated.View key={p.id} entering={FadeInDown.delay(i * 60).duration(350)} style={{ width: '47.5%', flexGrow: 1 }}>
              <Card onPress={() => router.push({ pathname: '/patient/product/[slug]', params: { slug: p.slug } })} testID={`product-${p.slug}`} style={{ padding: spacing.md, gap: spacing.sm }}>
                <ProductVisual height={110} demo={p.isDemo} imageId={p.imageId} brand={p.brand} />
                <Text variant="footnote" weight="semibold" numberOfLines={2} style={{ minHeight: 40 }}>{pickL(p, 'name')}</Text>
                <Text variant="caption" color="textTertiary" numberOfLines={2}>{pickL(p, 'summary')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs }}>
                  <Text variant="callout" weight="bold" tabular>{money(p.fromPricePiasters, locale)}</Text>
                </View>
                <Badge label={t(`store.stock_${p.stockStatus}`)} tone={stockTone(p.stockStatus)} />
              </Card>
            </Animated.View>
          ))}
        </View>
      )}
      {bundles.data?.length ? (
        <Section title={t('store.bundles')}>
          <View style={{ gap: spacing.md }} testID="bundle-list">
            {bundles.data.map((b) => (
              <Card key={b.id} testID={`bundle-${b.slug}`} style={{ gap: spacing.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' }}>
                  <Text variant="callout" weight="semibold" style={{ flexShrink: 1 }}>{pickL(b, 'name')}</Text>
                  <Text variant="callout" weight="bold" tabular>{money(b.pricePiasters, locale)}</Text>
                </View>
                {pickL(b, 'description') ? <Text variant="caption" color="textSecondary">{pickL(b, 'description')}</Text> : null}
                <Text variant="caption" weight="semibold" color="textTertiary">{t('store.bundleIncludes')}</Text>
                {b.items.map((i, idx) => (
                  <Text key={idx} variant="caption" color="textSecondary">• {pickL(i, 'productName')} · {pickL(i, 'variantLabel')} × {i.quantity}</Text>
                ))}
                {b.itemsValuePiasters > b.pricePiasters ? <Badge label={t('store.bundleSaving', { amount: money(b.itemsValuePiasters - b.pricePiasters, locale) })} tone="success" /> : null}
                <Button testID={`add-bundle-${b.slug}`} label={t('store.addBundle')} variant="secondary" icon="shopping-bag" loading={addBundle.isPending && addBundle.variables === b.id} onPress={() => addBundle.mutate(b.id)} />
              </Card>
            ))}
          </View>
        </Section>
      ) : null}
    </Screen>
  );
}
