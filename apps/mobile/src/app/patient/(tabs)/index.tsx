import { spacing } from '@ghayarly/tokens';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { AdSlot } from '@/features/ads/AdSlot';
import { useAssistantStatus, useVoiceStatus } from '@/features/assistant/hooks';
import { voiceSupported } from '@/features/assistant/voice/audio';
import { FindField, HealthSnapshot, NextAppointment, PatientDoors, PatientWall, TetraSolRow } from '@/features/home/PatientHome';
import { useActivePatient } from '@/features/patient/hooks';
import { ProfileSwitcher, relationshipLabel } from '@/features/patient/ProfileSwitcher';
import { ProviderRow } from '@/features/provider/ProviderCard';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { Button, ErrorState, Icon, ListRow, LoadingScreen, Rows, Rule, Screen, Section, Text } from '@/ui';

export default function PatientHome() {
  const { t } = useI18n();
  const router = useRouter();
  const { data: patients, active, setActive } = useActivePatient();
  const dash = useQuery({ queryKey: ['dashboard', 'patient', active?.id], queryFn: () => api.dashboard.patient(active?.id), enabled: Boolean(active) });
  const upcoming = useQuery({ queryKey: ['appointments', 'upcoming', active?.id], queryFn: () => api.appointments.list({ scope: 'upcoming', patientId: active?.id }), enabled: Boolean(active) });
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
  };

  return (
    <Screen testID="patient-home" refreshing={dash.isRefetching} onRefresh={refresh} wall={<PatientWall />}>
      <PatientDoors />
      <AdSlot placement="PATIENT_HOME" />
      {dash.isPending ? (
        <LoadingScreen />
      ) : dash.error ? (
        <ErrorState message={t(errorKey(dash.error))} onRetry={refresh} />
      ) : d ? (
        <>
          {next ? <NextAppointment a={next} /> : null}
          <Rule />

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

          <Section title={t('home.familyTitle')}>
            <View style={{ gap: spacing.lg }}>
              {patients?.length ? <ProfileSwitcher patients={patients} activeId={active?.id ?? null} onSelect={setActive} /> : null}
              {d.activePatient.relationship !== 'SELF' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }} testID="viewing-profile">
                  <Icon name="eye" size={16} color="primary" />
                  <Text variant="footnote" weight="semibold" color="primary">
                    {t('home.viewingProfile', { name: d.activePatient.displayName })} · {relationshipLabel(t, d.activePatient)}
                  </Text>
                </View>
              ) : null}
            </View>
          </Section>
          <HealthSnapshot d={d} />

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
        </>
      ) : null}
    </Screen>
  );
}
