import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppointmentRow } from '@/features/booking/shared';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe } from '@/providers/session';
import { Button, EmptyState, ErrorState, Header, LoadingScreen, Rows, Screen, Segmented } from '@/ui';

const SCOPES = ['requests', 'upcoming', 'past'] as const;

/** The provider's bookings: requests to answer, confirmed visits, history. Nobody is assigned automatically. */
export default function ClinicianAppointments() {
  const { t } = useI18n();
  const router = useRouter();
  const isNurse = activeExperience(useMe().data) === 'NURSE';
  // In the address, so the home screen can open the part it speaks of.
  const asked = useLocalSearchParams<{ scope?: string }>().scope;
  const scope = SCOPES.find((s) => s === asked) ?? 'requests';
  const q = useQuery({ queryKey: ['appointments', 'provider', scope], queryFn: () => api.appointments.mine(scope) });
  return (
    <Screen testID="clinician-appointments" header={<Header title={t(isNurse ? 'nav.visits' : 'nav.appointments')} />}>
      <Segmented
        value={scope}
        onChange={(s) => router.setParams({ scope: s })}
        testID="clinician-appointments-scope"
        options={[{ value: 'requests', label: t('booking.requests') }, { value: 'upcoming', label: t('booking.upcoming') }, { value: 'past', label: t('booking.past') }]}
      />
      {q.isPending ? (
        <LoadingScreen />
      ) : q.error ? (
        <ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState icon="calendar" title={t('booking.none')} testID="clinician-appointments-empty" />
      ) : (
        <Rows end>
          {q.data.map((a, i) => (
            <AppointmentRow key={a.id} a={a} testID={`clinician-appointment-${i}`} onPress={() => router.push({ pathname: '/clinician/appointment/[id]', params: { id: a.id } })} />
          ))}
        </Rows>
      )}
      <Button label={t('booking.settingsTitle')} variant="secondary" icon="settings" onPress={() => router.push('/clinician/booking-settings')} testID="booking-settings-link" />
    </Screen>
  );
}
