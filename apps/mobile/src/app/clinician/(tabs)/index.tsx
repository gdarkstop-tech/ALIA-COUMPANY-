import { useQuery } from '@tanstack/react-query';
import { OutcomeSection } from '@/features/booking/Outcome';
import { cairoDayKey } from '@/features/booking/shared';
import { DoctorHome, DoctorWall } from '@/features/home/DoctorHome';
import { NurseHome, NurseWall } from '@/features/home/NurseHome';
import { YearNews } from '@/features/membership/YearNews';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe } from '@/providers/session';
import { ErrorState, LoadingScreen, Notice, Screen } from '@/ui';

/** Home of doctors and nurses. Each has a layout of their own; the data is the same. */
export default function ClinicianToday() {
  const { t } = useI18n();
  const me = useMe();
  const isNurse = activeExperience(me.data) === 'NURSE';
  const dash = useQuery({ queryKey: ['dashboard', 'clinician'], queryFn: () => api.dashboard.clinician() });
  const upcoming = useQuery({ queryKey: ['appointments', 'provider', 'upcoming'], queryFn: () => api.appointments.mine('upcoming') });
  const requests = useQuery({ queryKey: ['appointments', 'provider', 'requests'], queryFn: () => api.appointments.mine('requests') });
  const reviews = useQuery({ queryKey: ['my-reviews', 'summary'], queryFn: () => api.provider.reviews() });
  const d = dash.data;
  const error = dash.error ?? upcoming.error;
  const refresh = () => {
    for (const q of [dash, upcoming, requests, reviews]) void q.refetch();
  };
  // A visit of an earlier day that nobody closed stays in the list of visits; it is not what comes next.
  const today = cairoDayKey(new Date().toISOString());
  // One whose hour has passed is asked about above and is not what comes next.
  const visits = (upcoming.data ?? []).filter((v) => !v.awaitsOutcome && (v.status === 'IN_PROGRESS' || cairoDayKey(v.startsAt) >= today));
  // Until they are known the wall says neither "no visits today" nor "away".
  const wall = { upcoming: upcoming.data ? visits : undefined, status: d?.availabilityStatus };
  const props = d ? { d, upcoming: visits, requests: requests.data?.length ?? 0, rating: reviews.data?.summary, reviews: reviews.data?.reviews ?? [] } : null;

  return (
    <Screen testID="clinician-dashboard" refreshing={dash.isRefetching} onRefresh={refresh} wall={isNurse ? <NurseWall {...wall} /> : <DoctorWall {...wall} />}>
      {error ? (
        <ErrorState message={t(errorKey(error))} onRetry={refresh} />
      ) : !props || upcoming.isPending ? (
        <LoadingScreen shape="desk" />
      ) : (
        <>
          {me.data?.account.bookingsRestricted ? (
            <Notice tone="warning" icon="triangle-alert" testID="bookings-restricted" body={t('accounts.clinicianRestricted', { message: me.data.account.publicMessage ?? t(`accounts.reason_${me.data.account.reason ?? 'OTHER'}`) })} />
          ) : null}
          <OutcomeSection />
          <YearNews />
          {isNurse ? <NurseHome {...props} /> : <DoctorHome {...props} />}
          {!props.d.mfaEnrolled ? <Notice tone="warning" icon="lock" body={t('provider.mfaWarning')} /> : null}
        </>
      )}
    </Screen>
  );
}
