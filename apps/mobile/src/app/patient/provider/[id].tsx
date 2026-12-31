import { listSeparator } from '@ghayarly/i18n';
import { cityName, type ProviderDetail } from '@ghayarly/shared';
import { layout, spacing } from '@ghayarly/tokens';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { badgeIcon } from '@/features/rewards/hooks';
import { MonthMark } from '@/features/rewards/MonthTitles';
import { Patch } from '@/features/rewards/Patch';
import { ProviderReviews } from '@/features/reviews/ProviderReviews';
import { ShareSheet } from '@/features/shares/ShareSheet';
import { api, errorKey } from '@/lib/api';
import { formatDate, formatNumber, minutesToTime, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { RoleTheme, useTheme } from '@/providers/theme';
import { BackButton, Button, ErrorState, Header, Icon, LoadingScreen, Notice, Portrait, RatingLine, Rows, Screen, Section, Sheet, Text, type IconName } from '@/ui';

export default function ProviderProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const q = useQuery({ queryKey: ['provider', id], queryFn: () => api.providers.get(id) });
  if (q.isPending) return <Screen header={<Header back title="" large={false} />}><LoadingScreen shape="detail" /></Screen>;
  if (q.error) return <Screen header={<Header back title="" large={false} />}><ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} /></Screen>;
  // Their page wears the colour of their work, so a doctor and a nurse are told apart before a word is read.
  return (
    <RoleTheme role={q.data.providerType === 'NURSE' ? 'nurse' : 'doctor'}>
      <ProviderPage p={q.data} />
    </RoleTheme>
  );
}

/** Who they are, on the wall of their work, standing on its edge. */
function ProviderWall({ p }: { p: ProviderDetail }) {
  const { t, pickL, locale } = useI18n();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const name = pickL(p, 'displayName');
  const portrait = Math.min(140, Math.min(width, layout.maxContentWidth) * 0.35);
  const open = p.acceptingNewPatients && p.availabilityStatus !== 'AWAY' && p.availabilityStatus !== 'FULLY_BOOKED';
  return (
    <View style={{ minHeight: 264, marginTop: -spacing.sm }}>
      <View style={{ flexDirection: 'row' }}>
        <BackButton />
      </View>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: spacing.xl }}>
        <View style={{ flex: 1, paddingBottom: spacing.xxl, gap: spacing.xs }}>
          <Text variant="title1" testID="provider-name" accessibilityRole="header">{name}</Text>
          <Text variant="callout" color="textSecondary">
            {p.specialty ? t(`specialty.${p.specialty}`) : t('roles.NURSE')}
            {p.subspecialty ? ` · ${p.subspecialty}` : ''}
          </Text>
          <Text variant="footnote" color="textSecondary">{cityName(p.city, locale)}{listSeparator(locale)}{t(`governorate.${p.governorate}`)}</Text>
          {p.rating ? <RatingLine average={p.rating.average} count={p.rating.count} /> : null}
          <MonthMark userId={p.userId} />
          {p.yearsWithUs > 0 ? (
            <View testID="years-with-us" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="award" size={18} color="textSecondary" />
              <Text variant="footnote">{t('membership.badgeText', { count: p.yearsWithUs })}</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.xs }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: open ? colors.success : colors.warning }} />
            <Text variant="footnote">{t(`availability.${p.availabilityStatus as 'AWAY'}`)}</Text>
          </View>
        </View>
        <View style={{ paddingHorizontal: 8 }}>
          <Portrait name={name} photoId={p.photoId} width={portrait} height={portrait * 1.37} />
        </View>
      </View>
    </View>
  );
}

/** A priced thing one can book: what it is, how long it takes, what it costs. */
function OfferRow({ icon, title, note, price, muted }: { icon: IconName; title: string; note: string; price: string; muted?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center', paddingVertical: spacing.md }}>
      <Icon name={icon} color={muted ? 'textTertiary' : 'primary'} />
      <View style={{ flex: 1 }}>
        <Text variant="body" weight="medium">{title}</Text>
        <Text variant="footnote" color="textTertiary">{note}</Text>
      </View>
      <Text variant="body" weight="medium" tabular>{price}</Text>
    </View>
  );
}

/** What they have earned with patients here. Only what is there: nothing says what is missing. */
function Badges({ list }: { list: ProviderDetail['badges'] }) {
  const { t, pickL } = useI18n();
  if (!list.length) return null;
  return (
    <Section title={t('rewards.onPage')} testID="provider-badges">
      <Rows>
        {list.slice(0, 4).map((b) => (
          <View key={b.code} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.sm }}>
            <Patch icon={badgeIcon(b)} share={1} size={56} />
            <View style={{ flex: 1 }}>
              <Text variant="body" weight="medium">{pickL(b, 'name')}</Text>
              <Text variant="footnote" color="textSecondary">{t(`rewards.page_${b.metric as 'visits'}`, { count: b.threshold })}</Text>
            </View>
          </View>
        ))}
      </Rows>
    </Section>
  );
}

function ProviderPage({ p }: { p: ProviderDetail }) {
  const { t, pickL, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const [sheet, setSheet] = useState<null | 'book' | 'waitlist'>(null);
  const [sharing, setSharing] = useState(false);
  const name = pickL(p, 'displayName');
  const bio = pickL(p, 'bio');
  const unavailable = p.availabilityStatus === 'FULLY_BOOKED' || p.availabilityStatus === 'AWAY';
  const offers = p.bookingOptions.filter((o) => o.kind !== 'NURSE_HOME_VISIT');
  const facts: [string, string][] = [
    [formatNumber(p.yearsExperience, locale), t('provider.yearsExperience')],
    [formatNumber(p.verifiedCredentialCount, locale), t('care.verifiedCredentials')],
    p.completedVisits > 0 ? [formatNumber(p.completedVisits, locale), t('care.completedVisitsLabel')] : ['—', t('care.newOnPlatform')],
  ];

  return (
    <Screen
      testID="provider-profile"
      wall={<ProviderWall p={p} />}
      wallSweep="corner"
      footer={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xl }}>
          <View>
            <Text variant="footnote" color="textTertiary">{t('care.fee')}</Text>
            <Text variant="title3" tabular>{money(p.feePiasters, locale)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Button testID="book-now" label={t('care.bookNow')} onPress={() => (p.bookingAvailable ? router.push({ pathname: '/patient/book/[id]', params: { id: p.userId } }) : setSheet('book'))} />
          </View>
        </View>
      }
    >
      {p.isDemo ? <Notice tone="demo" body={t('app.demoData')} /> : null}
      {unavailable ? (
        <Notice tone="warning" title={p.availabilityStatus === 'AWAY' && p.awayUntil ? t('care.awayNotice', { name, date: formatDate(p.awayUntil, locale) }) : t('care.fullyBookedNotice', { name })} testID="fully-booked-notice">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
            <Button label={t('care.joinWaitlist')} size="sm" variant="secondary" fullWidth={false} onPress={() => setSheet('waitlist')} />
            <Button label={t('care.findSimilar')} size="sm" variant="ghost" fullWidth={false} onPress={() => router.push({ pathname: '/patient/care', params: { type: p.providerType, specialty: p.specialty ?? undefined } })} />
          </View>
        </Notice>
      ) : null}

      <View style={{ flexDirection: 'row' }}>
        {facts.map(([value, label], i) => (
          <View key={label} style={{ flex: 1, paddingHorizontal: spacing.md, paddingStart: i ? spacing.md : 0, borderStartWidth: i ? 1 : 0, borderStartColor: colors.divider }}>
            <Text variant="title1" tabular>{value}</Text>
            <Text variant="footnote" color="textTertiary">{label}</Text>
          </View>
        ))}
      </View>

      <Badges list={p.badges} />

      {bio || p.currentAffiliation || p.skills.length ? (
        <Section title={t('care.about')}>
          {bio ? <Text variant="body" color="textSecondary">{bio}</Text> : null}
          {p.currentAffiliation ? (
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
              <Icon name="hospital" size={18} color="textTertiary" />
              <Text variant="callout" color="textSecondary">{p.currentAffiliation}</Text>
            </View>
          ) : null}
          {p.skills.length ? <Text variant="callout" color="textSecondary">{p.skills.join(listSeparator(locale))}</Text> : null}
        </Section>
      ) : null}

      {offers.length || p.services.length ? (
        <Section title={t(p.services.length ? 'care.services' : 'booking.chooseType')}>
          <Rows>
            {offers.map((o) => (
              <OfferRow
                key={o.offeringId}
                icon={o.kind === 'DOCTOR_CLINIC' ? 'hospital' : o.kind === 'DOCTOR_ONLINE' ? 'video' : 'house'}
                title={t(`booking.kind_${o.kind}`)}
                note={o.bookable ? t('common.minutes', { count: o.durationMinutes }) : t(`booking.block_${o.blockedReason ?? 'NOT_OFFERED'}` as 'booking.block_NOT_OFFERED')}
                price={money(o.pricePiasters, locale)}
                muted={!o.bookable}
              />
            ))}
            {p.services.map((s) => (
              <OfferRow key={s.serviceId} icon="briefcase-medical" title={pickL(s, 'name')} note={t('common.minutes', { count: s.durationMinutes })} price={money(s.pricePiasters, locale)} />
            ))}
          </Rows>
        </Section>
      ) : null}

      <ProviderReviews userId={p.userId} />

      <Section title={t('care.verifiedCredentials')}>
        <Rows>
          {p.verifiedCredentials.map((c, i) => (
            <View key={`${c.kind}-${i}`} style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center', paddingVertical: spacing.md }}>
              <Icon name="badge-check" color="success" />
              <View style={{ flex: 1 }}>
                <Text variant="body" weight="medium">{t(`provider.cred_${c.kind}`)}</Text>
                <Text variant="footnote" color="textTertiary">{c.issuer} · {formatDate(c.verifiedAt, locale)}</Text>
              </View>
            </View>
          ))}
        </Rows>
      </Section>

      <Section title={t('care.workingHours')}>
        <View style={{ gap: spacing.sm }}>
          {[6, 0, 1, 2, 3, 4, 5].map((d) => {
            const slots = p.workingHours.filter((h) => h.weekday === d);
            return (
              <View key={d} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="callout" color="textSecondary">{t(`availability.weekday${d}` as 'availability.weekday0')}</Text>
                <Text variant="callout" color={slots.length ? 'text' : 'textTertiary'}>
                  {slots.length ? slots.map((s) => `${minutesToTime(s.startMinute, locale)} – ${minutesToTime(s.endMinute, locale)}`).join(listSeparator(locale)) : t('care.closed')}
                </Text>
              </View>
            );
          })}
        </View>
      </Section>

      <Button testID="share-record" label={t('shares.shareRecord')} icon="share-2" variant="secondary" onPress={() => setSharing(true)} />
      <ShareSheet providerUserId={p.userId} providerName={name} visible={sharing} onClose={() => setSharing(false)} />
      <Sheet visible={sheet !== null} onClose={() => setSheet(null)} title={sheet === 'book' ? t('care.bookNow') : t('care.joinWaitlist')} testID="booking-sheet">
        {/* Honest reason when booking is not possible; nothing is booked or charged. */}
        <Notice tone="info" icon="calendar" body={sheet === 'book' ? t(`booking.block_${p.bookingUnavailableReason ?? 'NOT_OFFERED'}` as 'booking.block_NOT_OFFERED') : t('care.bookingSoonBody')} testID="booking-unavailable-reason" />
        <Button label={t('common.close')} variant="secondary" onPress={() => setSheet(null)} />
      </Sheet>
    </Screen>
  );
}
