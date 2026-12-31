import type { Promotion, PromotionPage, PromotionPlacement } from '@ghayarly/shared';
import { blocks, heroColors, palette, spacing, sweeps } from '@ghayarly/tokens';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ProductVisual } from '@/features/store/ProductVisual';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe, useStoreHref } from '@/providers/session';
import { HeroTheme, useTheme } from '@/providers/theme';
import { BrandMark, GauzeSweep, Icon, Nuqta, Portrait, PressableScale, StemClip, Text } from '@/ui';

const PICTURE = { width: 90, height: 112 };

/**
 * Ads of one place (ADR 0030): always labelled, chosen by place and never by who is looking, and turned by the reader
 * only. Nothing is shown when there are none, while they load or when they cannot be loaded.
 */
export function AdSlot({ placement }: { placement: PromotionPlacement }) {
  const { t } = useI18n();
  const { data } = useQuery({ queryKey: ['promotions', placement], queryFn: () => api.promotions(placement), staleTime: 10 * 60_000, retry: false });
  const [turn, setTurn] = useState(0);
  if (!data?.length) return null;
  const at = turn % data.length;
  const ad = data[at]!;
  return (
    <View testID={`ads-${placement}`}>
      <Animated.View key={ad.id} entering={FadeIn.duration(240)}>
        <AdPanel ad={ad} />
      </Animated.View>
      {data.length > 1 ? (
        <PressableScale testID="ad-next" accessibilityRole="button" accessibilityLabel={`${t('ads.next')}. ${t('ads.position', { n: at + 1, count: data.length })}`} onPress={() => setTurn(at + 1)} style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, alignSelf: 'center', paddingHorizontal: spacing.lg, marginBottom: -spacing.md }}>
          {data.map((a, i) => (
            <Nuqta key={a.id} size={i === at ? 10 : 7} color={i === at ? 'accent' : 'borderControl'} />
          ))}
          <Icon name="chevron-right" size={16} color="textTertiary" />
        </PressableScale>
      ) : null}
    </View>
  );
}

function AdPanel({ ad }: { ad: Promotion }) {
  const { t, pickL, locale } = useI18n();
  const router = useRouter();
  const storeHref = useStoreHref();
  const patient = activeExperience(useMe().data) === 'PATIENT';
  const [size, setSize] = useState({ width: 0, height: 0 });
  const pages: Record<PromotionPage, Href | null> = {
    STORE: storeHref,
    DOCTORS: patient ? '/patient/care' : null,
    NURSES: patient ? { pathname: '/patient/care', params: { type: 'NURSE' } } : null,
    HEALTH_FILE: patient ? '/patient/health' : null,
  };
  const href: Href | null = ad.provider
    ? patient ? { pathname: '/patient/provider/[id]', params: { id: ad.provider.userId } } : null
    : ad.product ? { pathname: '/patient/product/[slug]', params: { slug: ad.product.slug } } : ad.page ? pages[ad.page] : null;
  const title = pickL(ad, 'title');
  const body = pickL(ad, 'body');
  return (
    <HeroTheme>
      <PressableScale
        testID={`ad-${ad.kind.toLowerCase()}`}
        accessibilityRole={href ? 'button' : undefined}
        accessibilityLabel={`${t('ads.label')}: ${title}. ${body}`}
        disabled={!href}
        onPress={() => href && router.push(href)}
        scaleTo={0.985}
        style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg, minHeight: 126, paddingHorizontal: spacing.xl }}
      >
        <View pointerEvents="none" onLayout={(e) => setSize({ width: Math.round(e.nativeEvent.layout.width), height: Math.round(e.nativeEvent.layout.height) })} style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
          {size.width ? <AdGround {...size} /> : null}
        </View>
        <View style={{ flex: 1, paddingTop: 22, paddingBottom: spacing.lg, gap: 2 }}>
          <Text variant="caption" weight="semibold" style={{ color: palette.orange[300] }}>{ad.isDemo ? `${t('ads.label')} · ${t('app.demoBadge')}` : t('ads.label')}</Text>
          <Text variant="title3" numberOfLines={2}>{title}</Text>
          <Text variant="footnote" color="textSecondary" numberOfLines={3}>{body}</Text>
          {ad.product?.fromPricePiasters ? <Text variant="callout" weight="semibold" tabular testID="ad-price">{money(ad.product.fromPricePiasters, locale)}</Text> : null}
        </View>
        <AdPicture ad={ad} name={title} />
      </PressableScale>
    </HeroTheme>
  );
}

function AdPicture({ ad, name }: { ad: Promotion; name: string }) {
  if (ad.provider) return <Portrait name={name} photoId={ad.provider.photoId} {...PICTURE} />;
  if (ad.product)
    return (
      <StemClip {...PICTURE} back={heroColors.surface}>
        <View style={PICTURE}>
          <ProductVisual height={PICTURE.height} radius={0} imageId={ad.product.imageId} />
        </View>
      </StemClip>
    );
  return (
    <View style={{ paddingBottom: spacing.md }}>
      <BrandMark size={96} inverse />
    </View>
  );
}

/** Navy, cut like a letter stem, with a faint sweep of gauze behind the picture. */
function AdGround({ width, height }: { width: number; height: number }) {
  const { base } = useTheme();
  return (
    <StemClip width={width} height={height} cut={16} foot={14} back={blocks[base]}>
      <View style={{ position: 'absolute', top: 0, left: 0, width, height }}>
        <GauzeSweep drawing={sweeps.ad} wall={{ thread: '#DCE6F5', cloth: 0.08, weave: 0.15 }} width={width} height={height} />
      </View>
    </StemClip>
  );
}
