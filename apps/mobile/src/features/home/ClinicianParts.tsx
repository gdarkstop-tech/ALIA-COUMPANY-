import type { Appointment, ClinicianDashboard, ProviderReview, RatingSummary } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { verificationTone } from '@/features/provider/hooks';
import { amount, formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, Icon, ListRow, PressableScale, Rows, Star, Stars, Text, type Tone } from '@/ui';

export type ClinicianHomeProps = { d: ClinicianDashboard; upcoming: Appointment[]; requests: number; rating: RatingSummary | undefined; reviews: ProviderReview[] };

export const todayLabel = (locale: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

/** Date on one side, whether patients can book on the other (opens the working hours). */
export function WallTop({ status }: { status: string }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const open = status !== 'AWAY' && status !== 'FULLY_BOOKED';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
      <Text variant="footnote" color="textSecondary">{todayLabel(locale)}</Text>
      <PressableScale testID="open-availability" accessibilityRole="button" accessibilityLabel={`${t('availability.status')}: ${t(`availability.${status as 'AWAY'}`)}`} onPress={() => router.push('/clinician/availability')} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: open ? colors.success : colors.warning }} />
        <Text variant="footnote" weight="medium" testID="dashboard-availability" style={{ flexShrink: 1 }}>{t(`availability.${status as 'AWAY'}`)}</Text>
        <Icon name="chevron-right" size={16} color="textSecondary" />
      </PressableScale>
    </View>
  );
}

function Half({ children, label, onPress, testID, start }: { children: ReactNode; label: string; onPress: () => void; testID: string; start?: boolean }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} accessibilityRole="button" onPress={onPress} scaleTo={0.99} style={{ flex: 1, paddingVertical: spacing.md, paddingStart: start ? 0 : spacing.xl, borderStartWidth: start ? 0 : 1, borderStartColor: colors.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{children}</View>
      <Text variant="footnote" color="textTertiary">{label}</Text>
    </PressableScale>
  );
}

/** The latest thing a patient wrote, good or bad, in their words. */
export function LatestReview({ reviews }: { reviews: ProviderReview[] }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const r = reviews.find((x) => x.comment);
  if (!r) return null;
  return (
    <PressableScale testID="latest-review" accessibilityRole="button" onPress={() => router.push('/clinician/reviews')} scaleTo={0.99} style={{ gap: spacing.sm, borderStartWidth: 3, borderStartColor: colors.accent, paddingStart: spacing.lg }}>
      <Text variant="footnote" color="textTertiary">{t('provider.lastReview')}</Text>
      <Text variant="title3" weight="regular" numberOfLines={3}>{r.comment}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Stars value={r.rating} size={13} />
        <Text variant="footnote" color="textSecondary">{r.authorName}</Text>
        {r.isDemo ? <Badge label={t('reviews.demo')} tone="demo" /> : null}
      </View>
    </PressableScale>
  );
}

/** What patients say and what the work earned, side by side. */
export function RatingAndEarnings({ d, rating, period }: { d: ClinicianDashboard; rating: RatingSummary | undefined; period: 'week' | 'today' }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const net = period === 'week' ? d.earnings.weekNetPiasters : d.earnings.todayNetPiasters;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.borderStrong }}>
        <Half start testID="open-reviews" onPress={() => router.push('/clinician/reviews')} label={rating?.count ? t('reviews.from', { count: rating.count }) : t('reviews.title')}>
          {rating?.count ? (
            <>
              <Text variant="title1" weight="regular" tabular>{formatNumber(rating.average ?? 0, locale)}</Text>
              <Star size={18} />
            </>
          ) : (
            <Text variant="title3" color="textTertiary" style={{ lineHeight: 41 }}>{t('provider.noRating')}</Text>
          )}
        </Half>
        <Half testID="earnings-card" onPress={() => router.push('/clinician/earnings')} label={t(period === 'week' ? 'provider.weekNet' : 'provider.todayNet')}>
          {net ? (
            <>
              <Text variant="title1" weight="regular" tabular>{amount(net, locale)}</Text>
              <Text variant="footnote" color="textTertiary">{t('common.currency')}</Text>
            </>
          ) : (
            <Text variant="title3" color="textTertiary" style={{ lineHeight: 41 }}>{t('provider.noEarnings')}</Text>
          )}
        </Half>
      </View>
      {d.earnings.containsDemoData ? <Badge label={t('app.demoData')} tone="demo" /> : null}
    </View>
  );
}

/** Quiet links under the day's work. */
export function ClinicianLinks({ d, requests }: { d: ClinicianDashboard; requests: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Rows style={{ borderTopWidth: 1, borderTopColor: colors.divider }}>
      <ListRow icon="calendar" title={t('provider.allAppointments')} subtitle={requests ? t('provider.newRequests', { count: requests }) : undefined} onPress={() => router.push('/clinician/appointments')} testID="open-appointments" />
      <ListRow icon="folder-open" title={t('copilot.dashboardCard')} subtitle={t('copilot.dashboardBody')} onPress={() => router.push('/clinician/patients')} testID="open-shared-records" />
      <ListRow
        icon={d.bookable ? 'badge-check' : 'shield'}
        title={t('provider.verificationTitle')}
        subtitle={d.bookable ? undefined : t('provider.notBookableYet')}
        trailing={<Badge label={t(`provider.status_${d.verificationStatus as 'DRAFT'}`)} tone={verificationTone(d.verificationStatus) as Tone} testID="verification-status-badge" />}
        onPress={() => router.push('/clinician/verification')}
        testID="verification-card"
      />
    </Rows>
  );
}
