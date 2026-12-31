import { HEALTH_ENTRY_KINDS, type HealthEntry, type HealthEntryKind } from '@ghayarly/shared';
import { padColors, spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AccountButton } from '@/features/account/AccountButton';
import { BloodDrop } from '@/features/health/BloodDrop';
import { HealthScene, Pill } from '@/features/health/scenes';
import { MotionRow } from '@/features/MotionRow';
import { AddEntrySheet } from '@/features/patient/AddEntrySheet';
import { EmergencyContactSheet } from '@/features/patient/EmergencyContactSheet';
import { useActivePatient } from '@/features/patient/hooks';
import { useConsents } from '@/features/compliance/hooks';
import { EmergencyNotice, MedicalDisclaimer } from '@/features/compliance/Safety';
import { ProfileSwitcher, relationshipLabel } from '@/features/patient/ProfileSwitcher';
import { provenanceTone } from '@/features/patient/provenance';
import { api, errorKey } from '@/lib/api';
import { confirmDestructive } from '@/lib/confirm';
import { ltr } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, Button, Divider, ErrorState, Header, Icon, ListRow, LoadingScreen, Notice, PadPanel, Pop, PressableScale, Rows, Screen, Section, Text, type IconName } from '@/ui';

const SECTION: Record<HealthEntryKind, { title: 'health.allergies' | 'health.conditions' | 'health.medications' | 'health.surgeries'; empty: 'health.emptyAllergies' | 'health.emptyConditions' | 'health.emptyMedications' | 'health.emptySurgeries'; icon: IconName }> = {
  ALLERGY: { title: 'health.allergies', empty: 'health.emptyAllergies', icon: 'flower-2' },
  CONDITION: { title: 'health.conditions', empty: 'health.emptyConditions', icon: 'heart-pulse' },
  MEDICATION: { title: 'health.medications', empty: 'health.emptyMedications', icon: 'pill' },
  SURGERY: { title: 'health.surgeries', empty: 'health.emptySurgeries', icon: 'bandage' },
};

export default function MyHealth() {
  const { t } = useI18n();
  const { colors, base } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: patients, active, setActive, isPending } = useActivePatient();
  const entries = useQuery({ queryKey: ['health-entries', active?.id], queryFn: () => api.patients.healthEntries(active!.id), enabled: Boolean(active) });
  const [adding, setAdding] = useState<HealthEntryKind | null>(null);
  const [editingContact, setEditingContact] = useState(false);
  const consents = useConsents();
  const remove = useMutation({
    mutationFn: (e: HealthEntry) => api.patients.removeHealthEntry(e.patientId, e.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['health-entries'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (isPending || !active) return <Screen><LoadingScreen shape="file" title /></Screen>;

  return (
    <Screen testID="my-health" header={<Header title={t('health.title')} subtitle={t('health.subtitle')} right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}><Button label={t('nav.family')} variant="ghost" size="sm" fullWidth={false} icon="users" onPress={() => router.push('/patient/family')} /><AccountButton /></View>} />} refreshing={entries.isRefetching} onRefresh={() => void entries.refetch()}>
      {patients ? <ProfileSwitcher patients={patients} activeId={active.id} onSelect={setActive} /> : null}

      <PadPanel plain>
        <View style={{ gap: spacing.lg }}>
          <View style={{ gap: spacing.xs }}>
            <Text variant="title2" testID="health-patient-name">{active.displayName}</Text>
            <Text variant="footnote" color="textSecondary">
              {[relationshipLabel(t, active), t('common.yearsOld', { count: active.ageYears }), t(`sex.${active.sex}`)].join(' · ')}
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
              <Badge label={t(`family.access_${active.accessLevel}`)} tone="primary" />
              {active.isDemo ? <Badge label={t('app.demoBadge')} tone="demo" /> : null}
            </View>
          </View>
          <Divider />
          <View style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
              <Text variant="footnote" color="textTertiary">{t('health.bloodType')}</Text>
              <BloodDrop type={active.bloodType} back={padColors[base].fill} />
              {active.bloodType === 'UNKNOWN' ? <Text variant="footnote" color="textSecondary">{t('onboarding.bloodTypeUnknown')}</Text> : null}
              {active.bloodTypeProvenance ? <Text variant="caption" color="textTertiary">{t(`health.provenance_${active.bloodTypeProvenance}`)}</Text> : null}
            </View>
            <PressableScale onPress={() => setEditingContact(true)} accessibilityRole="button" accessibilityLabel={t('health.emergencyContact')} style={{ flex: 1.4, gap: 2, paddingStart: spacing.lg, borderStartWidth: 1, borderStartColor: colors.divider }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="footnote" color="textTertiary">{t('health.emergencyContact')}</Text>
                <Icon name="pencil" size={16} color="textTertiary" />
              </View>
              {active.emergencyContactName ? (
                <>
                  <Text variant="body" weight="medium">{active.emergencyContactName}</Text>
                  <Text variant="footnote" color="textSecondary">{active.emergencyContactPhone ? ltr(active.emergencyContactPhone) : ''}</Text>
                </>
              ) : (
                <Text variant="footnote" color="textSecondary">{t('health.noEmergencyContact')}</Text>
              )}
            </PressableScale>
          </View>
        </View>
      </PadPanel>

      <Rows>
        <ListRow testID="open-reminders" icon="bell" title={t('day.reminders')} subtitle={t('day.remindersBody')} onPress={() => router.push('/patient/reminders')} />
        <ListRow testID="open-week" icon="calendar-days" title={t('week.open')} subtitle={t('week.openBody')} onPress={() => router.push('/patient/week')} />
        <ListRow testID="open-readings" icon="chart-line" title={t('readings.healthCardTitle')} subtitle={t('readings.healthCardBody')} onPress={() => router.push('/patient/readings')} />
        <ListRow testID="open-wounds" icon="bandage" title={t('wounds.healthCardTitle')} subtitle={t('wounds.healthCardBody')} onPress={() => router.push('/patient/wounds')} />
        <ListRow testID="open-documents" icon="file-text" title={t('documents.healthCardTitle')} subtitle={t('documents.healthCardBody')} onPress={() => router.push('/patient/documents')} />
        <ListRow testID="open-shares" icon="stethoscope" title={t('shares.healthCardTitle')} subtitle={t('shares.healthCardBody')} onPress={() => router.push('/patient/shares')} />
      </Rows>

      <EmergencyNotice />
      {consents.data && !consents.data.healthDataConsented ? (
        <Notice tone="warning" title={t('privacy.healthData')} body={t('privacy.healthDataOff')} testID="health-paused">
          <Button label={t('privacy.title')} variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/settings/privacy')} />
        </Notice>
      ) : null}

      {entries.isPending ? (
        <LoadingScreen />
      ) : entries.error ? (
        <ErrorState message={t(errorKey(entries.error))} onRetry={() => void entries.refetch()} />
      ) : (
        HEALTH_ENTRY_KINDS.map((kind) => {
          const list = entries.data.filter((e) => e.kind === kind);
          const s = SECTION[kind];
          return (
            <Section key={kind} title={t(s.title)} testID={`health-section-${kind}`} action={<Button testID={`add-entry-${kind}`} label={t('health.addEntry')} icon="plus" variant="ghost" size="sm" fullWidth={false} onPress={() => setAdding(kind)} />}>
              {list.length === 0 ? (
                <Text variant="callout" color="textTertiary">{t(s.empty)}</Text>
              ) : (
                <>
                <HealthScene kind={kind} count={list.length} />
                <Rows>
                  {list.map((e, i) => (
                    <View key={e.id} testID={`entry-${e.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
                      {kind === 'MEDICATION' ? (
                        // The same tablet that rolled out of the box above.
                        <View style={{ width: 28, alignItems: 'center' }}><Pop delay={420}><Pill kind={i} size={28} /></Pop></View>
                      ) : (
                        <Icon name={s.icon} size={24} color="primary" alive />
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="body" weight="medium">{e.title}</Text>
                        {e.note ? <Text variant="footnote" color="textSecondary">{e.note}</Text> : null}
                        <Badge label={t(`health.provenance_${e.provenance}`)} tone={provenanceTone(e.provenance)} icon={e.provenance === 'PROFESSIONALLY_VERIFIED' ? 'check' : undefined} />
                      </View>
                      {e.provenance !== 'PROFESSIONALLY_VERIFIED' ? (
                        <PressableScale accessibilityRole="button" accessibilityLabel={t('common.remove')} onPress={() => confirmDestructive(t('health.removeConfirm'), { cancel: t('common.cancel'), confirm: t('common.remove') }, () => remove.mutate(e))} style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
                          <Icon name="trash-2" size={20} color="textTertiary" />
                        </PressableScale>
                      ) : null}
                    </View>
                  ))}
                </Rows>
                </>
              )}
            </Section>
          );
        })
      )}

      <MotionRow />
      <MedicalDisclaimer />

      <AddEntrySheet patientId={active.id} kind={adding} onClose={() => setAdding(null)} />
      <EmergencyContactSheet patient={active} visible={editingContact} onClose={() => setEditingContact(false)} />
    </Screen>
  );
}
