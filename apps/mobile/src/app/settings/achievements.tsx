import type { Achievement, Rewards, Together } from '@ghayarly/shared';
import { layout, spacing } from '@ghayarly/tokens';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { BonusTrack } from '@/features/rewards/Bonus';
import { badgeIcon, badgePlace, nextUp, REWARDS_KEY, share, useRewards } from '@/features/rewards/hooks';
import { Patch } from '@/features/rewards/Patch';
import { SessionRoleTheme } from '@/features/RoleLayout';
import { api, errorKey } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Avatar, BackButton, Button, EmptyState, ErrorState, Header, Icon, Laid, ListRow, LoadingScreen, PressableScale, Rows, Screen, Section, Sheet, Text, type IconName } from '@/ui';

/** What somebody has reached in the app, what is close, and what it brings them (ADR 0042). */
export default function AchievementsRoute() {
  return (
    <SessionRoleTheme>
      <AchievementsPage />
    </SessionRoleTheme>
  );
}

function AchievementsPage() {
  const { t } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useRewards(true);
  const [open, setOpen] = useState<Achievement | null>(null);
  // What was new when the page opened stays new until it is left.
  const [fresh, setFresh] = useState<string[]>([]);
  const news = q.data?.achievements.filter((a) => a.isNew).map((a) => a.code).join();
  useEffect(() => {
    if (!news) return;
    setFresh((f) => [...new Set([...f, ...news.split(',')])]);
    void api.rewards.seen().then(() => qc.invalidateQueries({ queryKey: REWARDS_KEY }), () => undefined);
  }, [news, qc]);

  if (q.isPending) return <Screen header={<Header back title={t('rewards.title')} />}><LoadingScreen shape="detail" /></Screen>;
  if (q.error) return <Screen header={<Header back title={t('rewards.title')} />}><ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} /></Screen>;
  const r = q.data;
  if (!r.achievements.length) {
    return (
      <Screen testID="rewards-closed" header={<Header back title={t('rewards.title')} />}>
        <EmptyState icon="gift" title={t('rewards.closed')} body={t('rewards.closedHint')} actionLabel={t('membership.title')} onAction={() => router.replace('/settings/membership')} />
      </Screen>
    );
  }
  const clinician = r.kind !== 'PATIENT';
  const earned = r.achievements.filter((a) => a.earnedAt).sort((a, b) => b.earnedAt!.localeCompare(a.earnedAt!));
  const ahead = r.achievements.filter((a) => !a.earnedAt).sort((a, b) => share(b) - share(a));
  const isFresh = (a: Achievement) => a.isNew || fresh.includes(a.code);
  const facts: [IconName, string][] = clinician
    ? [['credit-card', t('rewards.inside_paid')], ['star', t('rewards.inside_page')], ['award', t(r.bonus ? 'rewards.inside_bonus' : 'rewards.inside_count')]]
    : [['credit-card', t('rewards.inside_money')], ['file-text', t('rewards.inside_file')], ['award', t('rewards.inside_count')]];
  return (
    <Screen testID="achievements" wall={<Lead r={r} fresh={earned.find(isFresh)} onOpen={setOpen} />} wallSweep="corner" refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {r.bonus ? <BonusTrack bonus={r.bonus} /> : null}
      {r.gifts.length ? (
        <Section title={t('rewards.gifts')} testID="reward-gifts">
          <Rows>
            {r.gifts.map((g) => <Gift key={g.id} g={g} />)}
          </Rows>
          <Text variant="footnote" color="textTertiary">{t('rewards.giftsHow')}</Text>
          <Button testID="gifts-store" label={t('membership.toStore')} variant="secondary" icon="shopping-bag" onPress={() => router.push(clinician ? '/clinician/store' : '/patient/store')} />
        </Section>
      ) : null}
      {r.together.length ? (
        <Section title={t('rewards.together')} testID="reward-together">
          <Text variant="footnote" color="textSecondary">{t('rewards.togetherHow')}</Text>
          <Rows>{r.together.map((c) => <TogetherRow key={c.userId} c={c} />)}</Rows>
        </Section>
      ) : null}
      {r.month ? <MonthWay m={r.month} /> : null}
      {earned.length ? <Patches title={t('rewards.earned')} list={earned} onOpen={setOpen} testID="earned" /> : null}
      {ahead.length ? <Patches title={t('rewards.ahead')} list={ahead} onOpen={setOpen} testID="ahead" /> : null}
      <Section title={t('rewards.inside')} testID="why-inside">
        <View style={{ gap: spacing.lg }}>
          {facts.map(([icon, text]) => (
            <View key={text} style={{ flexDirection: 'row', gap: spacing.lg }}>
              <Icon name={icon} size={24} color="primary" />
              <Text variant="callout" style={{ flex: 1 }}>{text}</Text>
            </View>
          ))}
        </View>
      </Section>
      <Rows><ListRow testID="to-membership" icon="award" title={t('membership.title')} subtitle={t('membership.rowHint')} onPress={() => router.push('/settings/membership')} /></Rows>
      <BadgeSheet a={open} onClose={() => setOpen(null)} />
    </Screen>
  );
}

/** One patch leads the page: the one that has just been sewn on, or the one that needs the least more. */
function Lead({ r, fresh, onOpen }: { r: Rewards; fresh: Achievement | undefined; onOpen: (a: Achievement) => void }) {
  const { t, pickL } = useI18n();
  const { width } = useWindowDimensions();
  const a = fresh ?? nextUp(r.achievements);
  return (
    <View style={{ marginTop: -spacing.sm, paddingBottom: spacing.xxl }}>
      <View style={{ flexDirection: 'row' }}><BackButton /></View>
      <Text variant="title1" accessibilityRole="header">{t('rewards.title')}</Text>
      {a ? (
        <PressableScale testID="lead-badge" accessibilityRole="button" onPress={() => onOpen(a)} scaleTo={0.985} style={{ alignItems: 'center', gap: spacing.xs, paddingTop: spacing.xl }}>
          <Patch key={a.code} icon={badgeIcon(a)} share={share(a)} size={Math.min(176, Math.min(width, layout.maxContentWidth) * 0.46)} alive onWall delay={250} />
          <Text variant="footnote" color="textSecondary" style={{ marginTop: spacing.md }}>{t(fresh ? 'rewards.fresh' : 'rewards.next')}</Text>
          <Text variant="title1" align="center">{pickL(a, 'name')}</Text>
          {fresh ? null : <Text variant="callout" weight="medium" tabular testID="lead-progress">{t('rewards.of', { n: a.value, of: a.threshold })}</Text>}
          {a.giftPercent ? <Text variant="callout" color="textSecondary" align="center">{t(fresh ? 'rewards.giftWas' : 'rewards.giftIs', { n: a.giftPercent })}</Text> : null}
        </PressableScale>
      ) : (
        <Text variant="callout" color="textSecondary">{t('rewards.allDone')}</Text>
      )}
    </View>
  );
}

function Patches({ title, list, onOpen, testID }: { title: string; list: Achievement[]; onOpen: (a: Achievement) => void; testID: string }) {
  const { t, pickL } = useI18n();
  const { width } = useWindowDimensions();
  const cols = width < 350 ? 2 : 3;
  return (
    <Section title={title} testID={testID}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.xl }}>
        {list.map((a) => {
          const state = a.earnedAt ? t('rewards.earned') : t('rewards.of', { n: a.value, of: a.threshold });
          return (
            <PressableScale key={a.code} testID={`badge-${a.code}`} accessibilityRole="button" accessibilityLabel={t('rewards.badgeOpen', { name: pickL(a, 'name'), state })} onPress={() => onOpen(a)} style={{ width: `${100 / cols}%`, alignItems: 'center', gap: 2, paddingHorizontal: 2 }}>
              <Patch icon={badgeIcon(a)} share={share(a)} size={88} />
              <Text variant="callout" weight="semibold" align="center" style={{ marginTop: spacing.xs }}>{pickL(a, 'name')}</Text>
              {a.earnedAt || a.metric === 'month_titles' ? null : <Text variant="footnote" color="textSecondary" tabular>{state}</Text>}
            </PressableScale>
          );
        })}
      </View>
    </Section>
  );
}

function BadgeSheet({ a, onClose }: { a: Achievement | null; onClose: () => void }) {
  const { t, locale, pickL } = useI18n();
  const router = useRouter();
  const place = a && !a.earnedAt ? badgePlace(a) : undefined;
  return (
    <Sheet visible={a !== null} onClose={onClose} title={a ? pickL(a, 'name') : ''} testID="badge-sheet">
      {a ? (
        <View style={{ gap: spacing.lg }}>
          <View style={{ alignItems: 'center' }}><Patch icon={badgeIcon(a)} share={share(a)} size={132} alive /></View>
          <Text variant="body" align="center" testID="badge-how">{t(`rewards.how_${a.metric}`, { count: a.threshold })}</Text>
          <Text variant="callout" color="textSecondary" align="center" tabular>{a.earnedAt ? t('rewards.earnedOn', { date: formatDate(a.earnedAt, locale) }) : a.metric === 'month_titles' ? null : t('rewards.of', { n: a.value, of: a.threshold })}</Text>
          {a.giftPercent ? <Text variant="callout" weight="semibold" color="accentText" align="center">{t(a.earnedAt ? 'rewards.giftWas' : 'rewards.giftIs', { n: a.giftPercent })}</Text> : null}
          {place ? <Button testID="badge-go" label={t(place.label)} onPress={() => { onClose(); router.push(place.to); }} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function Gift({ g }: { g: Rewards['gifts'][number] }) {
  const { t, locale, pickL } = useI18n();
  return (
    <View testID="reward-gift" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
      <Text variant="title1" weight="semibold" tabular>{t('membership.percent', { n: g.percent })}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="body" weight="medium">{pickL(g, 'name')}</Text>
        <Text variant="footnote" color="textSecondary">{t('rewards.giftUntil', { date: formatDate(g.endsAt, locale) })}</Text>
      </View>
    </View>
  );
}

function TogetherRow({ c }: { c: Together }) {
  const { t, pickL } = useI18n();
  const router = useRouter();
  const name = pickL(c, 'name');
  return (
    <PressableScale testID="together-row" accessibilityRole="button" onPress={() => router.push({ pathname: '/patient/provider/[id]', params: { id: c.userId } })} scaleTo={0.99} style={{ gap: spacing.md, paddingVertical: spacing.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <Avatar name={name} photoId={c.photoId} size={52} />
        <View style={{ flex: 1 }}>
          <Text variant="body" weight="semibold">{name}</Text>
          <Text variant="footnote" color="textSecondary">{t('rewards.togetherVisits', { count: c.visits })}</Text>
          {c.feeOffPercent ? <Text variant="footnote" weight="semibold" color="success">{t('rewards.togetherOff', { n: c.feeOffPercent })}</Text> : null}
        </View>
        <Text variant="callout" weight="semibold" color="accentText">{t('rewards.again')}</Text>
      </View>
      {c.next ? (
        <View style={{ gap: spacing.xs }}>
          <Laid value={c.visits / c.next.afterVisits} height={6} />
          <Text variant="footnote" color="textSecondary">{t('rewards.togetherNext', { n: c.next.feeOffPercent, count: c.next.afterVisits - c.visits })}</Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

function MonthWay({ m }: { m: NonNullable<Rewards['month']> }) {
  const { t, locale } = useI18n();
  return (
    <Section title={t('rewards.month')} testID="month-way">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <Icon name="crown" size={34} color="primary" alive />
        <View style={{ flex: 1 }}>
          <Text variant="title3">{m.reviews ? t('rewards.monthReviews', { count: m.reviews }) : t('rewards.monthNone')}</Text>
          {m.average !== null ? <Text variant="callout" color="textSecondary">{t('rewards.monthAverage', { average: formatNumber(m.average, locale) })}</Text> : null}
        </View>
      </View>
      <Laid value={m.reviews / m.needReviews} height={6} />
      <Text variant="footnote" color="textTertiary">{t('rewards.monthHow', { count: m.needReviews, average: formatNumber(m.needAverage, locale) })}</Text>
    </Section>
  );
}
