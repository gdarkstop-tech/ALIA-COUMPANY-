import type { MemberOffer, Membership } from '@ghayarly/shared';
import { layout, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { runningYear, useMembership } from '@/features/membership/hooks';
import { YearRing } from '@/features/membership/YearRing';
import { useRewardsOn } from '@/features/rewards/hooks';
import { SessionRoleTheme } from '@/features/RoleLayout';
import { errorKey } from '@/lib/api';
import { dayShort } from '@/lib/day';
import { formatDate, formatNumber, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { BackButton, Badge, Button, ErrorState, Header, Icon, ListRow, LoadingScreen, Rows, Screen, Section, Text } from '@/ui';

/** The years somebody has been with us, and what they get for them. */
export default function MembershipRoute() {
  return (
    <SessionRoleTheme>
      <MembershipPage />
    </SessionRoleTheme>
  );
}

function MembershipPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const q = useMembership();
  const rewards = useRewardsOn();
  if (q.isPending) return <Screen header={<Header back title={t('membership.title')} />}><LoadingScreen shape="detail" /></Screen>;
  if (q.error) return <Screen header={<Header back title={t('membership.title')} />}><ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} /></Screen>;
  const m = q.data;
  const clinician = m.kind !== 'PATIENT';
  return (
    <Screen testID="membership" wall={<YearWall m={m} />} wallSweep="corner" refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {m.offers.length ? (
        <Section title={t('membership.offers')} testID="member-offers">
          <Rows>{m.offers.map((o) => <Offer key={`${o.nameEn}-${o.minYears}-${o.value}`} o={o} m={m} />)}</Rows>
          <Text variant="footnote" color="textTertiary">{t('membership.offersHow')}</Text>
          <Button testID="member-store" label={t('membership.toStore')} variant="secondary" icon="shopping-bag" onPress={() => router.push(clinician ? '/clinician/store' : '/patient/store')} />
        </Section>
      ) : null}
      {m.experience ? (
        <Section title={t('membership.experience')} testID="member-experience">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xl }}>
            <Years n={m.experience.said} label={t('membership.said')} />
            <Icon name="arrow-right" size={24} color="textTertiary" />
            <Years n={m.experience.now} label={t('membership.now')} strong />
          </View>
          <Text variant="footnote" color="textSecondary">{t('membership.experienceBody')}</Text>
        </Section>
      ) : null}
      {clinician ? (
        <Section title={t('membership.badge')}>
          {m.years > 0 ? <Badge testID="member-badge" icon="award" label={t('membership.badgeText', { count: m.years })} tone="accent" /> : null}
          <Text variant="footnote" color="textSecondary">{t(m.years > 0 ? 'membership.badgeOn' : 'membership.badgeLater', { date: formatDate(`${m.nextOn}T10:00:00Z`, locale) })}</Text>
        </Section>
      ) : null}
      {rewards ? <Rows><ListRow testID="to-achievements" icon="star" title={t('rewards.title')} subtitle={t('rewards.rowHint')} onPress={() => router.push('/settings/achievements')} /></Rows> : null}
    </Screen>
  );
}

function YearWall({ m }: { m: Membership }) {
  const { t, locale } = useI18n();
  const { width } = useWindowDimensions();
  const size = Math.min(248, Math.min(width, layout.maxContentWidth) * 0.62);
  const { left, share } = runningYear(m.nextOn);
  return (
    <View style={{ marginTop: -spacing.sm, paddingBottom: spacing.xxl }}>
      <View style={{ flexDirection: 'row' }}><BackButton /></View>
      <Text variant="title1" accessibilityRole="header">{t('membership.title')}</Text>
      <View style={{ alignItems: 'center', paddingTop: spacing.xl, gap: spacing.lg }}>
        <YearRing size={size} years={m.years} left={left} share={share} />
        <Text variant="callout" color="textSecondary" align="center" testID="member-since">{t('membership.since', { date: dayShort(m.since, locale) })}</Text>
      </View>
    </View>
  );
}

function Years({ n, label, strong }: { n: number; label: string; strong?: boolean }) {
  const { locale } = useI18n();
  return (
    <View>
      <Text variant="hero" weight={strong ? 'semibold' : 'regular'} color={strong ? 'text' : 'textTertiary'} tabular>{formatNumber(n, locale)}</Text>
      <Text variant="footnote" color="textSecondary">{label}</Text>
    </View>
  );
}

function Offer({ o, m }: { o: MemberOffer; m: Membership }) {
  const { t, locale, pickL } = useI18n();
  const amount = o.kind === 'PERCENT' ? t('membership.percent', { n: o.value }) : money(o.value, locale);
  return (
    <View testID="member-offer" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
      <Text variant="title1" weight="semibold" tabular color={o.open ? 'text' : 'textTertiary'}>{amount}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="body" weight="medium">{pickL(o, 'name')}</Text>
        <Text variant="footnote" color="textSecondary">{t(o.wholeStore ? 'membership.wholeStore' : 'membership.someItems')}</Text>
        {o.open && o.endsAt ? <Text variant="footnote" color="textTertiary">{t('membership.until', { date: formatDate(o.endsAt, locale) })}</Text> : null}
      </View>
      {o.open ? <Badge label={t('membership.open')} tone="success" /> : <Text variant="footnote" color="textSecondary">{o.minYears === m.years + 1 ? t('membership.opensOn', { date: dayShort(m.nextOn, locale) }) : t('membership.opensAfter', { count: o.minYears })}</Text>}
    </View>
  );
}
