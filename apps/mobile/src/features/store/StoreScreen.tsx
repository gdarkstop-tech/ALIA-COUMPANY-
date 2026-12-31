import type { ProductCard } from '@ghayarly/shared';
import { padColors, radii, spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AccountButton } from '@/features/account/AccountButton';
import { AdSlot } from '@/features/ads/AdSlot';
import { api, errorKey } from '@/lib/api';
import { formatNumber, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { RoleTheme, useTheme } from '@/providers/theme';
import { Badge, Button, EmptyState, ErrorState, Icon, LoadingScreen, Nuqta, Pop, PressableScale, Rise, Rows, Screen, Section, StemClip, TetraSolLogo, Text, useToast } from '@/ui';
import { stockTone, useCart } from './hooks';
import { ProductVisual } from './ProductVisual';

/** The TetraSol store. Patients, doctors and nurses all buy from this one screen. */
export function StoreScreen() {
  const { t } = useI18n();
  const products = useQuery({ queryKey: ['products'], queryFn: () => api.store.products() });
  const bundles = useQuery({ queryKey: ['bundles'], queryFn: () => api.store.bundles() });
  return (
    <RoleTheme role="store">
      <Screen
        testID="tetrasol-store"
        wall={<StoreWall />}
        refreshing={products.isRefetching}
        onRefresh={() => {
          void products.refetch();
          void bundles.refetch();
        }}
      >
        <AdSlot placement="STORE" />
        {products.data?.some((p) => p.isDemo) ? (
          <View testID="store-demo-notice" style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Icon name="flask-conical" size={18} color="demo" />
            <Text variant="footnote" color="demo" style={{ flex: 1 }}>{t('store.demoProductNotice')}</Text>
          </View>
        ) : null}
        {products.isPending ? (
          <LoadingScreen shape="products" />
        ) : products.error ? (
          <ErrorState message={t(errorKey(products.error))} onRetry={() => void products.refetch()} />
        ) : products.data.length === 0 ? (
          <EmptyState icon="bandage" title={t('store.title')} body={t('store.catalogEmpty')} />
        ) : (
          <Shelves products={products.data} />
        )}
        {bundles.data?.length ? <Bundles bundles={bundles.data} /> : null}
      </Screen>
    </RoleTheme>
  );
}

/** TetraSol's own logo, as supplied, on white, with the group it belongs to written under it. */
function StoreWall() {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const count = useCart().data?.itemCount ?? 0;
  return (
    <View testID="tetrasol-banner" style={{ paddingBottom: spacing['5xl'] + spacing.xxl }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48 }}>
        <Text variant="title3" accessibilityRole="header">{t('store.title')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <PressableScale testID="open-cart" accessibilityRole="button" accessibilityLabel={count ? `${t('store.cart')}: ${formatNumber(count, locale)}` : t('store.cart')} onPress={() => router.push('/patient/cart')} style={{ width: 48, height: 48, borderRadius: radii.md, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="shopping-bag" size={21} />
          {count > 0 ? (
            <Pop key={count} style={{ position: 'absolute', top: -7, end: -7, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
              <Text variant="micro" weight="bold" color="textOnPrimary" maxFontSizeMultiplier={1} testID="cart-count">{formatNumber(count, locale)}</Text>
            </Pop>
          ) : null}
        </PressableScale>
        <AccountButton />
        </View>
      </View>
      <View style={{ marginTop: spacing.xl, gap: spacing.md }}>
        <TetraSolLogo variant="full" height={76} testID="tetrasol-logo" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Nuqta size={9} />
          <Text variant="callout" weight="semibold" testID="store-group">{t('store.partOf')}</Text>
        </View>
        <Text variant="callout" color="textSecondary">{t('store.exclusive')}</Text>
      </View>
    </View>
  );
}

const GAP = spacing.xl;

/** Two products a row (three where there is room): a cut piece of gauze, a name and a price. No boxes. */
function Shelves({ products }: { products: ProductCard[] }) {
  const { t, pickL, locale } = useI18n();
  const { base } = useTheme();
  const router = useRouter();
  const [width, setWidth] = useState(0);
  const columns = width >= 560 ? 3 : 2;
  const w = Math.floor((width - GAP * (columns - 1)) / columns);
  return (
    <View testID="product-grid" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: spacing['3xl'] }}>
      {width
        ? products.map((p) => (
            <Rise key={p.id}>
            <PressableScale testID={`product-${p.slug}`} accessibilityRole="button" onPress={() => router.push({ pathname: '/patient/product/[slug]', params: { slug: p.slug } })} scaleTo={0.98} style={{ width: w, gap: spacing.md }}>
              <StemClip width={w} height={w * 1.02} cut={18} foot={18} back={padColors[base].edge}>
                {/* One point of the darker cloth shows round the picture: the cut edge. */}
                <StemClip width={w - 2} height={w * 1.02 - 2} cut={18} foot={17}>
                  <ProductVisual height={w * 1.02 - 2} radius={0} demo={p.isDemo} imageId={p.imageId} brand={p.brand} />
                </StemClip>
              </StemClip>
              <View style={{ gap: spacing.xs }}>
                <Text variant="callout" weight="semibold" numberOfLines={2}>{pickL(p, 'name')}</Text>
                <Text variant="title3" tabular>{money(p.fromPricePiasters, locale)}</Text>
                <Badge label={t(`store.stock_${p.stockStatus}`)} tone={stockTone(p.stockStatus)} />
              </View>
            </PressableScale>
            </Rise>
          ))
        : null}
      {width ? <MoreComing width={width} /> : null}
    </View>
  );
}

/** A pad with nothing on it yet. It promises more products, and no name or date we do not have. */
function MoreComing({ width }: { width: number }) {
  const { t } = useI18n();
  const { base, colors } = useTheme();
  const height = 132;
  return (
    <Rise>
      <StemClip width={width} height={height} cut={26} foot={22} back={padColors[base].edge}>
        <StemClip width={width - 2} height={height - 2} cut={26} foot={21} back={colors.surface}>
          <View testID="store-more" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, width: width - 2, paddingTop: 22, paddingHorizontal: spacing.xl }}>
            <Icon name="bandage" size={30} weight={1.5} color="accentText" alive />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="title3">{t('store.moreTitle')}</Text>
              <Text variant="footnote" color="textSecondary">{t('store.moreBody')}</Text>
            </View>
          </View>
        </StemClip>
      </StemClip>
    </Rise>
  );
}

function Bundles({ bundles }: { bundles: Awaited<ReturnType<typeof api.store.bundles>> }) {
  const { t, pickL, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const add = useMutation({
    mutationFn: (bundleId: string) => api.store.addToCart({ bundleId, quantity: 1 }),
    onSuccess: (c) => {
      qc.setQueryData(['cart'], c);
      toast(t('store.added'));
    },
  });
  return (
    <Section title={t('store.bundles')} testID="bundle-list">
      <Rows>
        {bundles.map((b) => (
          <View key={b.id} testID={`bundle-${b.slug}`} style={{ gap: spacing.sm, paddingVertical: spacing.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
              <Text variant="title3" style={{ flex: 1 }}>{pickL(b, 'name')}</Text>
              <Text variant="title3" tabular>{money(b.pricePiasters, locale)}</Text>
            </View>
            {pickL(b, 'description') ? <Text variant="footnote" color="textSecondary">{pickL(b, 'description')}</Text> : null}
            <Text variant="footnote" color="textSecondary">{`${t('store.bundleIncludes')} ${b.items.map((i) => `${pickL(i, 'productName')} (${pickL(i, 'variantLabel')}) × ${formatNumber(i.quantity, locale)}`).join(locale === 'ar' ? '، ' : ', ')}`}</Text>
            {b.itemsValuePiasters > b.pricePiasters ? <Badge label={t('store.bundleSaving', { amount: money(b.itemsValuePiasters - b.pricePiasters, locale) })} tone="success" /> : null}
            <Button testID={`add-bundle-${b.slug}`} label={t('store.addBundle')} variant="secondary" icon="shopping-bag" loading={add.isPending && add.variables === b.id} onPress={() => add.mutate(b.id)} />
          </View>
        ))}
      </Rows>
    </Section>
  );
}
