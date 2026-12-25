import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { AppointmentRow, cairoClock, cairoDay, isTodayInCairo, useVisitTitle } from '@/features/booking/shared';
import { greetingKey, shortName } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { Button, EmptyState, PersonNiche, Rows, Rule, Text } from '@/ui';
import { ClinicianLinks, RatingAndEarnings, WallTop, type ClinicianHomeProps } from './ClinicianParts';

/** The doctor's desk: who is next, then the rest of the day. */
export function DoctorWall({ upcoming, status }: { upcoming: ClinicianHomeProps['upcoming']; status: string }) {
  const { t } = useI18n();
  const me = useMe();
  const name = me.data?.profile.displayName ?? '';
  const today = upcoming.filter((a) => isTodayInCairo(a.startsAt)).length;
  return (
    <View style={{ minHeight: 252 }}>
      <WallTop status={status} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg, flex: 1 }}>
        <View style={{ flex: 1, paddingTop: spacing.md, paddingBottom: spacing.xxl }}>
          <Text variant="display" testID="clinician-greeting">{t(greetingKey(), { name: shortName(name) })}</Text>
          <Text variant="callout" color="textSecondary" style={{ marginTop: spacing.xs }}>{today ? t('provider.patientsToday', { count: today }) : t('provider.quietDay')}</Text>
        </View>
        <View style={{ justifyContent: 'flex-end', paddingHorizontal: 6 }}>
          <PersonNiche name={name || '?'} photoId={me.data?.profile.photoId} width={114} height={152} />
        </View>
      </View>
    </View>
  );
}

export function DoctorHome({ d, upcoming, requests, rating }: ClinicianHomeProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const title = useVisitTitle();
  const [next, ...rest] = upcoming;
  const open = (id: string) => router.push({ pathname: '/clinician/appointment/[id]', params: { id } });
  return (
    <>
      {next ? (
        <View style={{ gap: spacing.lg }} testID="next-appointment">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: spacing.lg }}>
            <View style={{ flex: 1 }}>
              <Text variant="footnote" color="textTertiary">{t(next.status === 'IN_PROGRESS' ? 'provider.patientNow' : 'provider.nextPatient')}</Text>
              <Text variant="title2" numberOfLines={2}>{next.patient.displayName}</Text>
              <Text variant="footnote" color="textTertiary">{title(next)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text variant="hero" tabular style={{ lineHeight: 56 }}>{cairoClock(next.startsAt, locale).clock}</Text>
              <Text variant="footnote" color="textTertiary">{isTodayInCairo(next.startsAt) ? cairoClock(next.startsAt, locale).period : cairoDay(next.startsAt, locale)}</Text>
            </View>
          </View>
          <Button label={t('provider.openAppointment')} onPress={() => open(next.id)} testID="open-next" />
        </View>
      ) : (
        <EmptyState icon="calendar" title={t('provider.noneTitle')} body={t('provider.noneBody')} />
      )}
      {rest.length ? (
        <View>
          <Rule />
          <Rows>
            {rest.slice(0, 4).map((a) => (
              <AppointmentRow key={a.id} a={a} onPress={() => open(a.id)} />
            ))}
          </Rows>
        </View>
      ) : null}
      <RatingAndEarnings d={d} rating={rating} period="week" />
      <ClinicianLinks d={d} requests={requests} />
    </>
  );
}
