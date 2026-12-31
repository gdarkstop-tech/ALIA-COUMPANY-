import type { ProviderReview, RatingSummary } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, Grow, Star, Stars, Text } from '@/ui';

/** The average beside how many people gave each number of stars. */
export function ReviewSummary({ summary }: { summary: RatingSummary }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  return (
    <View testID="review-summary" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xxl, paddingVertical: spacing.sm }}>
      <View style={{ gap: spacing.xs }}>
        <Text variant="hero" tabular testID="review-average">{formatNumber(summary.average ?? 0, locale)}</Text>
        <Stars value={summary.average ?? 0} size={15} alive />
        <Text variant="footnote" color="textTertiary">{t('reviews.from', { count: summary.count })}</Text>
      </View>
      <View style={{ flex: 1, gap: spacing.sm }}>
        {[5, 4, 3, 2, 1].map((n) => {
          const count = summary.stars[n - 1] ?? 0;
          return (
            <View key={n} accessible accessibilityLabel={`${t('reviews.stars', { count: n })}: ${t('reviews.count', { count })}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Text variant="footnote" color="textSecondary" tabular style={{ width: 12 }} align="center">{formatNumber(n, locale)}</Text>
              <Star size={12} />
              <View style={{ flex: 1, height: 6, backgroundColor: colors.surfaceSunken }}>
                <Grow delay={160 + (5 - n) * 80} style={{ height: 6, width: `${(count / summary.count) * 100}%`, backgroundColor: colors.accent }} />
              </View>
              <Text variant="footnote" color="textTertiary" tabular style={{ width: 26 }}>{formatNumber(count, locale)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function ReviewItem({ review: r, footer }: { review: ProviderReview; footer?: ReactNode }) {
  const { t, locale } = useI18n();
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(r.createdAt));
  return (
    <View style={{ paddingVertical: spacing.lg, gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="callout" weight="semibold">{r.authorName}</Text>
          <Text variant="caption" color="textTertiary">{date}</Text>
        </View>
        <Stars value={r.rating} size={14} alive />
      </View>
      <Text variant="body" color={r.comment ? 'text' : 'textTertiary'}>{r.comment ?? t('reviews.noComment')}</Text>
      {r.isDemo || footer ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
          {r.isDemo ? <Badge label={t('reviews.demo')} tone="demo" /> : <View />}
          {footer}
        </View>
      ) : null}
    </View>
  );
}
