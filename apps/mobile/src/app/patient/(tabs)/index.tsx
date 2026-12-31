import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { AdSlot } from '@/features/ads/AdSlot';
import { useAssistantStatus, useVoiceStatus } from '@/features/assistant/hooks';
import { voiceSupported } from '@/features/assistant/voice/audio';
import { RecommendedNurse } from '@/features/care/CareTeam';
import { useDay } from '@/features/care/hooks';
import { PatientBoard } from '@/features/home/PatientBoard';
import { FindField, PatientActions, PatientWall, TetraSolRow } from '@/features/home/PatientHome';
import { AfterVisit } from '@/features/rewards/AfterVisit';
import { MonthTitles } from '@/features/rewards/MonthTitles';
import { HomeNews } from '@/features/rewards/HomeNews';
import { useActivePatient } from '@/features/patient/hooks';
import { ProviderRow } from '@/features/provider/ProviderCard';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { Button, ErrorState, ListRow, LoadingScreen, Rows, Screen, Section } from '@/ui';

export default function PatientHome() {
  const { t } = useI18n();
  const router = useRouter();
  const { data: patients, active, setActive } = useActivePatient();
  const dash = useQuery({ queryKey: ['dashboard', 'patient', active?.id], queryFn: () => api.dashboard.patient(active?.id), enabled: Boolean(active) });
  const upcoming = useQuery({ queryKey: ['appointments', 'upcoming', active?.id], queryFn: () => api.appointments.list({ scope: 'upcoming', patientId: active?.id }), enabled: Boolean(active) });
  const day = useDay(active?.id);
  const assistant = useAssistantStatus();
  const voice = useVoiceStatus(voiceSupported());
  // undefined while loading; null = available. Opening is allowed whenever the server could serve it after consent.
  const assistantReason = assistant.data ? assistant.data.unavailableReason : undefined;
  const voiceReason = voice.data ? voice.data.unavailableReason : undefined;
  // Text chat or (in builds that ship it) voice: either is reason enough to open the assistant.
  const assistantOpenable = assistantReason === null || assistantReason === 'CONSENT_REQUIRED' || voiceReason === null || voiceReason === 'VOICE_CONSENT_REQUIRED';
  const d = dash.data;
  const next = upcoming.data?.[0];
  const refresh = () => {
    void dash.refetch();
    void upcoming.refetch();
    void day.refetch();
  };

  return (
    <Screen testID="patient-home" refreshing={dash.isRefetching} onRefresh={refresh} wall={<PatientWall />}>
      {dash.isPending ? (
        <LoadingScreen shape="home" />
      ) : dash.error ? (
        <ErrorState message={t(errorKey(dash.error))} onRetry={refresh} />
      ) : d ? (
        <>
          <PatientActions />
          <HomeNews />
          <RecommendedNurse patientId={active?.id} />
          {/* The person's own file comes before anything that is not about them. No ad is ever placed above it. */}
          <PatientBoard d={d} day={day.data} next={next} patients={patients ?? []} onSelect={setActive} />
          <AfterVisit patientId={active?.id} />
          <AdSlot placement="PATIENT_HOME" />
          <MonthTitles />

          {d.suggestedProviders.length ? (
            <Section title={t('home.suggestedTitle')} action={<Button label={t('common.seeAll')} variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/patient/care')} />}>
              <FindField />
              <Rows>
                {d.suggestedProviders.slice(0, 3).map((p) => (
                  <ProviderRow key={p.userId} p={p} onPress={() => router.push({ pathname: '/patient/provider/[id]', params: { id: p.userId } })} />
                ))}
              </Rows>
            </Section>
          ) : null}

          <Section title={t('home.moreTitle')}>
            <Rows>
              <ListRow
                testID="home-assistant"
                icon="message-circle-question-mark"
                title={d.aiAssistant.assistantName ?? t('home.aiTitle')}
                subtitle={assistantReason === null ? t('home.aiAvailable') : assistantReason === 'CONSENT_REQUIRED' ? t('home.aiConsentNeeded') : t('home.aiNotConfigured')}
                onPress={assistantOpenable ? () => router.push('/patient/assistant') : undefined}
              />
              <TetraSolRow />
            </Rows>
          </Section>
        </>
      ) : null}
    </Screen>
  );
}
