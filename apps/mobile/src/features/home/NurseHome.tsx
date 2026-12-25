import type { Appointment } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { Linking, View } from 'react-native';
import { cairoClock, cairoDay, isTodayInCairo, useVisitTitle } from '@/features/booking/shared';
import { greetingKey, shortName } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { ArchPanel, Button, EmptyState, PressableScale, Star, Text } from '@/ui';
import { ClinicianLinks, RatingAndEarnings, WallTop, type ClinicianHomeProps } from './ClinicianParts';

export function NurseWall({ upcoming, status }: { upcoming: Appointment[]; status: string }) {
  const { t } = useI18n();
  const me = useMe();
  const today = upcoming.filter((a) => isTodayInCairo(a.startsAt)).length;
  return (
    <View style={{ paddingBottom: spacing.xxl }}>
      <WallTop status={status} />
      <Text variant="title1" style={{ marginTop: spacing.sm }} testID="clinician-greeting">{t(greetingKey(), { name: shortName(me.data?.profile.displayName ?? '') })}</Text>
      <Text variant="callout" color="textSecondary">{today ? t('provider.visitsToday', { count: today }) : t('provider.quietDay')}</Text>
    </View>
  );
}

const area = (a: Appointment) => [a.visit?.district, a.visit?.city].filter(Boolean).join('، ');

/** The nurse's day is a route: one line through the visits, with the current one standing open in its arch. */
export function NurseHome({ d, upcoming, requests, rating }: ClinicianHomeProps) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const title = useVisitTitle();
  const [next, ...rest] = upcoming;
  const open = (id: string) => router.push({ pathname: '/clinician/appointment/[id]', params: { id } });
  const phone = next?.visit?.contactPhone;
  return (
    <>
      {next ? (
        <View>
          <View style={{ position: 'absolute', start: 9.5, top: 40, bottom: 34, width: 1, backgroundColor: colors.brass, opacity: 0.6 }} />
          <View style={{ flexDirection: 'row', gap: spacing.md }} testID="next-appointment">
            <View style={{ width: 20, alignItems: 'center', paddingTop: 34 }}>
              <View style={{ backgroundColor: colors.background, paddingVertical: 4 }}>
                <Star size={20} color="accent" />
              </View>
            </View>
            <ArchPanel style={{ flex: 1, marginEnd: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm }}>
                <Text variant="footnote" color="textSecondary">{t(next.status === 'IN_PROGRESS' ? 'provider.visitNow' : 'provider.nextVisit')}</Text>
                <Text variant="title3" tabular>{`${cairoClock(next.startsAt, locale).clock} ${cairoClock(next.startsAt, locale).period}`}</Text>
              </View>
              {isTodayInCairo(next.startsAt) ? null : <Text variant="footnote" color="textSecondary">{cairoDay(next.startsAt, locale)}</Text>}
              <Text variant="title2" style={{ marginTop: spacing.xs }}>{title(next)}</Text>
              <Text variant="callout">{next.patient.displayName}</Text>
              {area(next) ? <Text variant="callout" color="textSecondary">{area(next)}</Text> : null}
              {next.visit?.address ? <Text variant="callout" color="textSecondary">{next.visit.address}</Text> : null}
              <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
                <Button label={t('provider.openVisit')} onPress={() => open(next.id)} testID="open-next" />
                {phone ? <Button label={t('common.call')} icon="phone" variant="secondary" onPress={() => void Linking.openURL(`tel:${phone}`)} testID="call-patient" /> : null}
              </View>
            </ArchPanel>
          </View>
          {rest.slice(0, 4).map((a) => (
            <PressableScale key={a.id} accessibilityRole="button" onPress={() => open(a.id)} scaleTo={0.99} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center', paddingVertical: spacing.lg }}>
              <View style={{ width: 20, alignItems: 'center' }}>
                <View style={{ backgroundColor: colors.background, paddingVertical: 4 }}>
                  <Star size={15} filled={false} />
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="body" weight="semibold" numberOfLines={1}>{title(a)}</Text>
                <Text variant="footnote" color="textTertiary" numberOfLines={1}>{[a.patient.displayName, area(a)].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="title3" tabular>{cairoClock(a.startsAt, locale).clock}</Text>
                <Text variant="caption" color="textTertiary">{isTodayInCairo(a.startsAt) ? cairoClock(a.startsAt, locale).period : cairoDay(a.startsAt, locale)}</Text>
              </View>
            </PressableScale>
          ))}
        </View>
      ) : (
        <EmptyState icon="route" title={t('provider.noneTitle')} body={t('provider.noneBody')} />
      )}
      <RatingAndEarnings d={d} rating={rating} period="today" />
      <ClinicianLinks d={d} requests={requests} />
    </>
  );
}
