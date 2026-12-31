import type { Locale } from '@ghayarly/i18n';
import { cityName, DEMO_MOBILE, type Appointment } from '@ghayarly/shared';
import { blocks, padColors, radii, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { Linking, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { cairoClock, cairoDay, cairoShortDay, isTodayInCairo, useStartsIn, useVisitTitle } from '@/features/booking/shared';
import { BonusRow } from '@/features/rewards/Bonus';
import { greetingKey, shortName } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Button, EmptyState, Icon, PadPanel, play, Pop, PressableScale, Roll, Text, useMotionOn, Wipe, type Keyframes } from '@/ui';
import { AllAppointments, LatestReview, ManageWork, RatingAndEarnings, RequestsRow, WallTop, type ClinicianHomeProps } from './ClinicianParts';

export function NurseWall({ upcoming, status }: { upcoming: Appointment[] | undefined; status: string | undefined }) {
  const { t } = useI18n();
  const me = useMe();
  const today = upcoming?.filter((a) => isTodayInCairo(a.startsAt)).length;
  return (
    <View style={{ paddingBottom: spacing.xxl }}>
      <WallTop status={status} />
      <Text variant="display" weight="regular" style={{ marginTop: spacing.sm }} testID="clinician-greeting">{t(greetingKey(), { name: shortName(me.data?.profile.displayName ?? '') })}</Text>
      <Text variant="callout" color="textSecondary">{today === undefined ? ' ' : today ? t('provider.visitsToday', { count: today }) : t('provider.quietDay')}</Text>
    </View>
  );
}

const area = (a: Appointment, locale: Locale) => [a.visit?.district, a.visit?.city ? cityName(a.visit.city, locale) : null].filter(Boolean).join(locale === 'ar' ? '، ' : ', ');

const TAPE = { width: 22, column: 44 };

/** The roll comes down the tape it unwinds. */
const UNROLL: Keyframes = { from: { transform: [{ translateY: -72 }, { rotate: '-300deg' }] }, to: { transform: [{ translateY: 0 }, { rotate: '0deg' }] } };

/** A place on the route: the visit the nurse is on is the roll itself, the ones after it are open dots. */
function Stop({ current, turn = 0 }: { current?: boolean; turn?: number }) {
  const { colors, base } = useTheme();
  const on = useMotionOn();
  return current ? (
    <Animated.View style={[{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }, on ? play(UNROLL, { ms: 1100, ease: 'inOut' }) : null]}>
      <Roll size={44} edge={blocks.light} />
    </Animated.View>
  ) : (
    <Pop delay={620 + turn * 130}>
      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2.5, borderColor: blocks[base], backgroundColor: '#FFFFFF' }} />
    </Pop>
  );
}

/** The nurse's day is a route: one tape hangs from the wall through the visits, and the current one is an open pad. */
export function NurseHome({ d, upcoming, requests, rating, reviews }: ClinicianHomeProps) {
  const { t, locale } = useI18n();
  const { base } = useTheme();
  const router = useRouter();
  const title = useVisitTitle();
  const [next, ...rest] = upcoming;
  const later = rest.slice(0, 4);
  const startsIn = useStartsIn(next?.startsAt);
  const open = (id: string) => router.push({ pathname: '/clinician/appointment/[id]', params: { id } });
  const phone = next?.visit?.contactPhone === DEMO_MOBILE ? null : next?.visit?.contactPhone;
  return (
    <>
      <RequestsRow requests={requests} />
      {next ? (
        <View>
          <Wipe from="top" ms={1100} fill style={{ pointerEvents: 'none', position: 'absolute', start: (TAPE.column - TAPE.width) / 2, top: -spacing.xxl, bottom: later.length ? 6 : 40, width: TAPE.width }}>
          <View style={{ flex: 1, width: TAPE.width, backgroundColor: blocks[base] }}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, start: 4, borderStartWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255, 255, 255, 0.32)' }} />
            <View style={{ position: 'absolute', top: 0, bottom: 0, end: 4, borderEndWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255, 255, 255, 0.32)' }} />
          </View>
          </Wipe>
          <View style={{ flexDirection: 'row', gap: spacing.md }} testID="next-appointment">
            <View style={{ width: TAPE.column, alignItems: 'center', paddingTop: 40 }}>
              <Stop current />
            </View>
            <PadPanel style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
                <Text variant="footnote" color="textSecondary">{t(next.status === 'IN_PROGRESS' ? 'provider.visitNow' : 'provider.nextVisit')}{startsIn ? ` · ${startsIn}` : ''}</Text>
                <Text variant="title2" weight="regular" tabular>{`${cairoClock(next.startsAt, locale).clock} ${cairoClock(next.startsAt, locale).period}`}</Text>
              </View>
              {isTodayInCairo(next.startsAt) ? null : <Text variant="footnote" color="textSecondary">{cairoDay(next.startsAt, locale)}</Text>}
              <Text variant="title1" weight="medium">{title(next)}</Text>
              <Text variant="callout">{next.patient.displayName}</Text>
              {area(next, locale) ? <Text variant="callout" color="textSecondary">{area(next, locale)}</Text> : null}
              {next.visit?.address ? <Text variant="callout" color="textSecondary">{next.visit.address}</Text> : null}
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, marginTop: spacing.lg }}>
                <Button label={t('provider.openVisit')} onPress={() => open(next.id)} testID="open-next" style={{ flex: 1 }} edge={padColors[base].fill} unroll />
                {phone ? (
                  <PressableScale accessibilityRole="button" accessibilityLabel={t('common.call')} onPress={() => void Linking.openURL(`tel:${phone}`)} testID="call-patient" style={{ width: 54, height: 52, borderRadius: radii.lg, borderWidth: 1, borderColor: padColors[base].edge, backgroundColor: padColors[base].fill, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="phone" size={21} alive />
                  </PressableScale>
                ) : null}
              </View>
            </PadPanel>
          </View>
          {later.length ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl, paddingStart: TAPE.column + spacing.md }}>
              <Text variant="title3" accessibilityRole="header" style={{ flexShrink: 1 }}>{t('provider.nextVisits')}</Text>
              <AllAppointments />
            </View>
          ) : null}
          {later.map((a, i) => (
            <PressableScale key={a.id} accessibilityRole="button" onPress={() => open(a.id)} scaleTo={0.99} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center', paddingVertical: spacing.lg }}>
              <View style={{ width: TAPE.column, alignItems: 'center' }}>
                <Stop turn={i} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="body" weight="semibold" numberOfLines={1}>{title(a)}</Text>
                <Text variant="footnote" color="textTertiary" numberOfLines={1}>{[a.patient.displayName, area(a, locale)].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="title3" weight="regular" tabular>
                  {cairoClock(a.startsAt, locale).clock}
                  <Text variant="caption" color="textTertiary"> {cairoClock(a.startsAt, locale).period}</Text>
                </Text>
                {isTodayInCairo(a.startsAt) ? null : <Text variant="caption" color="textTertiary">{cairoShortDay(a.startsAt, locale)}</Text>}
              </View>
            </PressableScale>
          ))}
        </View>
      ) : (
        <EmptyState icon="route" title={t('provider.noneTitle')} body={t('provider.noneBody')} />
      )}
      <RatingAndEarnings d={d} rating={rating} period="today" />
      <BonusRow />
      <LatestReview reviews={reviews} />
      <ManageWork d={d} />
    </>
  );
}
