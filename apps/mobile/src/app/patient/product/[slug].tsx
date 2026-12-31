import { COMMERCE_BRAND, PRODUCT_KNOWLEDGE_KINDS, type ProductKnowledgeItem } from '@ghayarly/shared';
import { radii, spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { usePatients } from '@/features/patient/hooks';
import { relationshipLabel } from '@/features/patient/ProfileSwitcher';
import { stockTone } from '@/features/store/hooks';
import { ProductVisual } from '@/features/store/ProductVisual';
import { api, errorKey } from '@/lib/api';
import { formatDate, formatNumber, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useStoreHref } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Badge, Button, ErrorState, Header, Icon, ListRow, LoadingScreen, Notice, PressableScale, Rows, Screen, Section, Select, TetraSolLogo, Text, TextLines, useToast } from '@/ui';

export default function ProductDetail() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, pickL, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const storeHref = useStoreHref();
  const qc = useQueryClient();
  const product = useQuery({ queryKey: ['product', slug], queryFn: () => api.store.product(slug) });
  const patients = usePatients();
  const [variantId, setVariantId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [forPatient, setForPatient] = useState<string>('ME');

  useEffect(() => {
    if (product.data && !variantId) setVariantId(product.data.variants.find((v) => v.stockStatus !== 'OUT_OF_STOCK')?.id ?? product.data.variants[0]?.id ?? null);
  }, [product.data, variantId]);

  const add = useMutation({
    mutationFn: () => api.store.addToCart({ variantId: variantId!, quantity: qty, forPatientId: forPatient === 'ME' ? null : forPatient }),
    onSuccess: async (cart) => {
      qc.setQueryData(['cart'], cart);
      toast(t('store.added'));
    },
  });

  if (product.isPending) return <Screen header={<Header back title="" large={false} />}><LoadingScreen shape="detail" /></Screen>;
  if (product.error) return <Screen header={<Header back title="" large={false} />}><ErrorState message={t(errorKey(product.error))} onRetry={() => void product.refetch()} /></Screen>;
  const p = product.data;
  const variant = p.variants.find((v) => v.id === variantId);
  const outOfStock = variant?.stockStatus === 'OUT_OF_STOCK';
  const own = p.knowledge.filter((k) => k.audience && k.kind !== 'RECOMMENDATION');
  const reader = own[0]?.audience;

  return (
    <Screen
      testID="product-detail"
      error={add.error ? t(errorKey(add.error)) : null}
      header={<Header back title="" large={false} right={<Button label={t('store.cart')} variant="ghost" size="sm" fullWidth={false} icon="shopping-bag" onPress={() => router.push('/patient/cart')} />} />}
      footer={
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Button testID="add-to-cart" label={t('store.addToCart')} variant="secondary" icon="shopping-bag" disabled={!variant || outOfStock} loading={add.isPending} onPress={() => add.mutate()} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              testID="buy-now"
              label={t('store.buyNow')}
              disabled={!variant || outOfStock}
              onPress={() => add.mutateAsync().then(() => router.push('/patient/checkout'), () => undefined)}
            />
          </View>
        </View>
      }
    >
      <ProductVisual height={p.images[0] ? 320 : 200} maxWidth={p.images[0] ? 380 : undefined} demo={p.isDemo} imageId={p.images[0]?.id} brand={p.brand} alt={p.images[0] ? pickL(p.images[0], 'alt') || t('store.productImage') : undefined} />
      <View style={{ gap: spacing.sm }}>
        {p.images[0] && p.brand === COMMERCE_BRAND ? <TetraSolLogo height={20} testID="product-brand-logo" /> : null}
        <Text variant="title2" testID="product-name">{pickL(p, 'name')}</Text>
        <Text variant="callout" color="textSecondary">{pickL(p, 'summary')}</Text>
        {variant ? <Text variant="title2" tabular testID="product-price">{money(variant.pricePiasters, locale)}</Text> : null}
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {variant ? <Badge label={t(`store.stock_${variant.stockStatus}`)} tone={stockTone(variant.stockStatus)} /> : null}
        </View>
      </View>
      {p.knowledge.filter((k) => k.kind === 'RECOMMENDATION').map((k) => <Recommended key={k.versionId} k={k} />)}

      <Section title={t('store.variants')}>
        <View style={{ gap: spacing.sm }}>
          {p.variants.map((v) => {
            const selected = v.id === variantId;
            return (
              <PressableScale key={v.id} testID={`variant-${v.sku}`} accessibilityRole="radio" aria-checked={selected} onPress={() => setVariantId(v.id)} scaleTo={0.99}
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radii.lg, borderWidth: selected ? 2 : 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : colors.surface }}>
                <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: selected ? colors.primary : colors.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
                  {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="callout" weight="medium">{pickL(v, 'label')}</Text>
                  <Text variant="caption" color="textTertiary">{t(`store.stock_${v.stockStatus}`)}</Text>
                </View>
                <Text variant="callout" weight="semibold" tabular>{money(v.pricePiasters, locale)}</Text>
              </PressableScale>
            );
          })}
        </View>
      </Section>

      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-end' }}>
        <View style={{ gap: spacing.xs }}>
          <Text variant="footnote" weight="semibold" color="textSecondary">{t('store.quantity')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, backgroundColor: colors.surface, paddingHorizontal: spacing.sm, minHeight: 52 }}>
            <PressableScale accessibilityRole="button" accessibilityLabel="-" onPress={() => setQty((q) => Math.max(1, q - 1))} style={{ padding: spacing.sm }}><Icon name="minus" /></PressableScale>
            <Text variant="callout" weight="semibold" tabular testID="qty-value">{formatNumber(qty, locale)}</Text>
            <PressableScale accessibilityRole="button" accessibilityLabel="+" onPress={() => setQty((q) => Math.min(20, q + 1))} style={{ padding: spacing.sm }}><Icon name="plus" /></PressableScale>
          </View>
        </View>
        {/* A clinician buys for their practice: there is no family to choose from. */}
        {storeHref === '/patient/store' ? <View style={{ flex: 1 }}>
          <Select
            label={t('store.forWhom')}
            value={forPatient}
            onChange={setForPatient}
            options={[{ value: 'ME', label: t('family.me') }, ...(patients.data ?? []).filter((x) => x.relationship !== 'SELF').map((x) => ({ value: x.id, label: `${x.displayName} · ${relationshipLabel(t, x)}` }))]}
          />
        </View> : null}
      </View>

      {/* First what was written for the person reading: a patient, a doctor or a nurse. The server sends only that. */}
      {reader ? (
        <Section title={t(`store.reader_${reader}`)} testID={`product-for-${reader}`}>
          <Statements items={own} demo={p.isDemo} />
        </Section>
      ) : null}

      <Section title={t('store.usage')}>
        <TextLines text={pickL(p, 'usage')} testID="product-usage" />
      </Section>
      <Section title={t('store.whatItIs')}>
        <Text variant="callout" color="textSecondary">{pickL(p, 'description')}</Text>
      </Section>
      {pickL(p, 'approvedUses') ? (
        <Section title={t(p.isDemo ? 'store.usedFor' : 'store.approvedUses')}>
          <View testID="product-approved-uses"><Text variant="callout" color="textSecondary">{pickL(p, 'approvedUses')}</Text></View>
        </Section>
      ) : null}
      {pickL(p, 'warnings') ? <Notice tone="warning" icon="triangle-alert" title={t('store.warnings')} body={pickL(p, 'warnings')} testID="product-warnings" /> : null}
      {PRODUCT_KNOWLEDGE_KINDS.map((kind) => {
        const items = p.knowledge.filter((k) => k.kind === kind && !k.audience && kind !== 'RECOMMENDATION');
        return items.length ? (
          <Section key={kind} title={t(`store.knowledge_${kind}`)} testID={`product-knowledge-${kind}`}>
            <Statements items={items} demo={p.isDemo} />
          </Section>
        ) : null;
      })}

      {p.brandUrl ? (
        <Section title={t('store.moreInfo')}>
          <Rows>
            <ListRow testID="brand-site" icon="globe" title={t('store.visitSite', { brand: p.brand })} subtitle={p.brandUrl.replace(/^https:\/\/|\/$/g, '')} onPress={() => void WebBrowser.openBrowserAsync(p.brandUrl!)} />
          </Rows>
        </Section>
      ) : null}
      {p.approvalReference ? <Text variant="footnote" color="textTertiary" testID="product-approval">{t('store.approvalNumber', { ref: p.approvalReference })}</Text> : null}
      {p.isDemo ? <Notice tone="demo" title={t('app.demoBadge')} body={t('store.demoProductNotice')} testID="product-demo-notice" /> : null}
      <Notice tone="info" icon="stethoscope" body={t('store.clinicianNote')} />
    </Screen>
  );
}

/** "Recommended by doctors", always with the reason and the source under it: the words never stand alone. */
function Recommended({ k }: { k: ProductKnowledgeItem }) {
  const { t, pickL } = useI18n();
  const { colors } = useTheme();
  return (
    <View testID="product-recommended" style={{ flexDirection: 'row', gap: spacing.lg, padding: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.primarySoft }}>
      <Icon name="stethoscope" size={28} color="primary" alive />
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="title3" accessibilityRole="header">{t('store.recommended')}</Text>
        <Text variant="callout" color="textSecondary">{pickL(k, 'body')}</Text>
        <Source text={k.evidenceReference} />
      </View>
    </View>
  );
}

function Statements({ items, demo }: { items: ProductKnowledgeItem[]; demo: boolean }) {
  const { t, pickL, locale } = useI18n();
  return (
    <Rows>
      {items.map((k) => (
        <View key={k.versionId} style={{ paddingVertical: spacing.lg, gap: spacing.sm }}>
          <Text variant="callout" weight="semibold">{pickL(k, 'title')}</Text>
          <TextLines text={pickL(k, 'body')} />
          <Source text={k.evidenceReference} />
          {/* Demo text has not been through the two-person approval, so it does not say that it was. */}
          {demo ? null : <Text variant="caption" color="textTertiary">{t('store.knowledgeApproved', { version: k.version, date: formatDate(k.approvedAt, locale) })}</Text>}
        </View>
      ))}
    </Rows>
  );
}

function Source({ text }: { text: string }) {
  const { t } = useI18n();
  return <Text variant="caption" color="textTertiary">{t('store.source', { source: text })}</Text>;
}
