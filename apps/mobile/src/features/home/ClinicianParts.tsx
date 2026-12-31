import type { Appointment, ClinicianDashboard, ProviderReview, RatingSummary } from '@ghayarly/shared';
import { radii, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { verificationTone } from '@/features/provider/hooks';
import { amount, formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Badge, Button, Icon, ListRow, Pop, PressableScale, Rows, Section, Star, Stars, Text, type Tone } from '@/ui';

export type ClinicianHomeProps = { d: ClinicianDashboard; upcoming: Appointment[]; requests: number; rating: RatingSummary | undefined; reviews: ProviderReview[] };

export const todayLabel = (locale: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

/** Date on one side, whether patients can book on the other (opens the working hours). */
export function WallTop({ status }: { status: string | undefined }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const open = status !== 'AWAY' && status !== 'FULLY_BOOKED';
  return (
    <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
      <Text variant="footnote" color="textSecondary">{todayLabel(locale)}</Text>
      {status ? (
      <PressableScale testID="open-availability" accessibilityRole="button" accessibilityLabel={`${t('availability.status')}: ${t(`availability.${status as 'AWAY'}`)}`} onPress={() => router.push('/clinician/availability')} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 }}>
        <Pop delay={360}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: open ? colors.success : colors.warning }} /></Pop>
        <Text variant="footnote" weight="medium" testID="dashboard-availability" style={{ flexShrink: 1 }}>{t(`availability.${status as 'AWAY'}`)}</Text>
        <Icon name="chevron-right" size={16} color="textSecondary" />
      </PressableScale>
      ) : null}
    </View>
  );
}

/** Bookings that wait for an answer: the first thing on the page, and only when there are some. */
export function RequestsRow({ requests }: { requests: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  if (!requests) return null;
  return (
    <PressableScale testID="open-requests" accessibilityRole="button" onPress={() => router.push({ pathname: '/clinician/appointments', params: { scope: 'requests' } })} scaleTo={0.99} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radii.lg, backgroundColor: colors.primarySoft, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
      <Icon name="bell" size={22} color="primary" alive />
      <Text variant="callout" weight="semibold" style={{ flex: 1 }}>{t('provider.newRequests', { count: requests })}</Text>
      <Text variant="callout" weight="semibold" color="accentText">{t('provider.answerRequests')}</Text>
    </PressableScale>
  );
}

/** The way from the next few to all of them. */
export function AllAppointments() {
  const { t } = useI18n();
  const router = useRouter();
  return <Button label={t('common.seeAll')} variant="ghost" size="sm" fullWidth={false} testID="open-appointments" onPress={() => router.push({ pathname: '/clinician/appointments', params: { scope: 'upcoming' } })} />;
}

function Half({ children, title, note, onPress, testID, start }: { children: ReactNode; title: string; note?: string; onPress: () => void; testID: string; start?: boolean }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} accessibilityRole="button" onPress={onPress} scaleTo={0.99} style={{ flex: 1, paddingTop: spacing.lg, paddingBottom: spacing.xs, paddingStart: start ? 0 : spacing.xl, paddingEnd: start ? spacing.lg : 0, borderStartWidth: start ? 0 : 1, borderStartColor: colors.divider }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="callout" weight="semibold">{title}</Text>
        <Icon name="chevron-right" size={18} color="textTertiary" />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{children}</View>
      {note ? <Text variant="footnote" color="textTertiary">{note}</Text> : null}
    </PressableScale>
  );
}

/** The latest thing a patient wrote, good or bad, in their words. */
export function LatestReview({ reviews }: { reviews: ProviderReview[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const r = reviews.find((x) => x.comment);
  if (!r) return null;
  const open = () => router.push('/clinician/reviews');
  return (
    <Section title={t('provider.lastReview')} action={<Button label={t('provider.allReviews')} variant="ghost" size="sm" fullWidth={false} onPress={open} />}>
      <PressableScale testID="latest-review" accessibilityRole="button" onPress={open} scaleTo={0.99} style={{ gap: spacing.sm }}>
        <Text variant="body" numberOfLines={3}>{r.comment}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Stars value={r.rating} size={13} alive />
          <Text variant="footnote" color="textSecondary">{r.authorName}</Text>
          {r.isDemo ? <Badge label={t('reviews.demo')} tone="demo" /> : null}
        </View>
      </PressableScale>
    </Section>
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
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.divider }}>
        <Half start testID="open-reviews" onPress={() => router.push('/clinician/reviews')} title={t('provider.yourRating')} note={rating?.count ? t('reviews.from', { count: rating.count }) : undefined}>
          {rating?.count ? (
            <>
              <Text variant="title1" weight="regular" tabular>{formatNumber(rating.average ?? 0, locale)}</Text>
              <Pop delay={480} ms={520}><Star size={18} /></Pop>
            </>
          ) : (
            <Text variant="title3" color="textTertiary" style={{ lineHeight: 41 }}>{t('provider.noRating')}</Text>
          )}
        </Half>
        <Half testID="earnings-card" onPress={() => router.push('/clinician/earnings')} title={t(period === 'week' ? 'provider.weekNet' : 'provider.todayNet')} note={net ? t('common.currency') : undefined}>
          {net ? (
            <Text variant="title1" weight="regular" tabular>{amount(net, locale)}</Text>
          ) : (
            <Text variant="title3" color="textTertiary" style={{ lineHeight: 41 }}>{t('provider.noEarnings')}</Text>
          )}
        </Half>
      </View>
      {d.earnings.containsDemoData ? <Badge label={t('app.demoData')} tone="demo" /> : null}
    </View>
  );
}

/** Everything that is set once in a while: how the work is booked, who shared a file, whether the papers are in order. */
export function ManageWork({ d }: { d: ClinicianDashboard }) {
  const { t } = useI18n();
  const router = useRouter();
  const nurse = activeExperience(useMe().data) === 'NURSE';
  return (
    <Section title={t('provider.manageTitle')}>
      <Rows>
        <ListRow icon="clock" title={t('availability.workingHours')} subtitle={t('provider.hoursHint')} onPress={() => router.push('/clinician/availability')} testID="open-hours" />
        {nurse ? <ListRow icon="briefcase-medical" title={t('provider.servicesTitle')} subtitle={t('provider.servicesHint')} onPress={() => router.push('/clinician/services')} testID="open-services" /> : null}
        <ListRow icon="settings" title={t('booking.settingsTitle')} subtitle={t(nurse ? 'provider.bookingHintNurse' : 'provider.bookingHintDoctor')} onPress={() => router.push('/clinician/booking-settings')} testID="open-booking-settings" />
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
    </Section>
  );
}
