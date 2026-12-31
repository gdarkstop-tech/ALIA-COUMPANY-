import type { FamilyMemberDay, PatientSummary } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAllowance } from '@/features/billing/useStoreBilling';
import { cairoDay, cairoTime } from '@/features/booking/shared';
import { familyMemberOf, useFamilyDay } from '@/features/care/hooks';
import { PlanGate } from '@/features/care/PlanGate';
import { useActivePatient } from '@/features/patient/hooks';
import { relationshipLabel } from '@/features/patient/ProfileSwitcher';
import { useArea, useChange } from '@/features/wounds/scan/ScanShapes';
import { api, errorKey } from '@/lib/api';
import { ltr, minutesToTime, own } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { Avatar, Badge, Button, ErrorState, Header, Icon, Laid, ListRow, LoadingScreen, Notice, Portrait, Rows, Screen, Sheet, Text, useToast, type IconName } from '@/ui';

function AccessSheet({ patient, onClose }: { patient: PatientSummary | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const me = useMe();
  const access = useQuery({ queryKey: ['access', patient?.id], queryFn: () => api.patients.access(patient!.id), enabled: Boolean(patient) });
  const revoke = useMutation({
    mutationFn: (userId: string) => api.patients.revokeAccess(patient!.id, userId),
    onSuccess: async () => {
      toast(t('family.revoked'));
      await qc.invalidateQueries();
      onClose();
    },
  });
  return (
    <Sheet visible={Boolean(patient)} onClose={onClose} title={t('family.manageAccess')}>
      {revoke.error ? <Notice tone="danger" body={t(errorKey(revoke.error))} /> : null}
      {access.data?.filter((a) => a.status === 'ACTIVE').map((a) => (
        <ListRow
          key={a.userId}
          leading={<Avatar name={a.displayName} size={40} />}
          title={a.userId === me.data?.user.id ? `${a.displayName} (${t('family.me')})` : a.displayName}
          subtitle={`${t(`family.access_${a.accessLevel}`)} · ${t(`consent.${a.consentBasis}`)}`}
          trailing={
            a.accessLevel !== 'OWNER' ? (
              <Button label={a.userId === me.data?.user.id ? t('family.leave') : t('family.revoke')} variant="danger" size="sm" fullWidth={false} loading={revoke.isPending} onPress={() => revoke.mutate(a.userId)} />
            ) : (
              <Badge label={t('family.access_OWNER')} tone="primary" />
            )
          }
        />
      ))}
    </Sheet>
  );
}

function Line({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
      <View style={{ paddingTop: 2 }}><Icon name={icon} size={17} color="textTertiary" /></View>
      <Text variant="footnote" color="textSecondary" style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

/** What is done today for one person and what waits for them. Values as recorded, without a judgement. */
function MemberDay({ m }: { m: FamilyMemberDay }) {
  const { t, locale, pickL } = useI18n();
  const area = useArea();
  const change = useChange();
  const { due, done, late, next } = m.today;
  return (
    <View testID={`family-day-${m.patient.relationship}`} style={{ gap: spacing.sm, marginTop: spacing.md }}>
      {due ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: spacing.xs }}>
            <Text variant="callout" weight="semibold" tabular>{done === due ? t('familyDay.allDone') : t('day.todayDone', { done, due })}</Text>
            {late ? <Badge label={t('familyDay.lateCount', { count: late })} tone="warning" /> : null}
          </View>
          <Laid value={done / due} height={8} />
          {next ? <Line icon="clock">{t('familyDay.nextReminder', { title: own(next.title), time: minutesToTime(next.minute, locale) })}</Line> : null}
        </View>
      ) : (
        <Line icon="bell">{t('familyDay.noReminders')}</Line>
      )}
      <Line icon="calendar">{m.nextVisit ? `${cairoDay(m.nextVisit.at, locale)} ${cairoTime(m.nextVisit.at, locale)} · ${pickL(m.nextVisit, 'providerName')}` : t('familyDay.noVisit')}</Line>
      {m.photoDue ? <Line icon="camera">{t('familyDay.photoDue')}</Line> : null}
      {m.readings.length ? <Line icon="activity">{m.readings.map((r) => `${r.kind === 'PAIN_SCORE' ? t('home.pain') : t(`readings.kind_${r.kind}`)} ${ltr(`${r.value}${r.value2 === null ? '' : `/${r.value2}`}`)}`).join(' · ')}</Line> : null}
      {m.wound && m.wound.areaMm2 !== null ? <Line icon="bandage">{[area(m.wound.areaMm2), m.wound.change ? change(m.wound.change) : null].filter(Boolean).join(' · ')}</Line> : null}
    </View>
  );
}

export default function Family() {
  const { t } = useI18n();
  const router = useRouter();
  const { data, error, isPending, refetch, active, setActive } = useActivePatient();
  const [managing, setManaging] = useState<PatientSummary | null>(null);
  const plan = useAllowance();
  const together = useFamilyDay(Boolean(plan.allowance?.familyDay));
  return (
    <Screen testID="family-screen" header={<Header back title={t(together.data ? 'familyDay.title' : 'family.title')} subtitle={t(together.data ? 'familyDay.subtitle' : 'family.subtitle')} />} refreshing={together.isRefetching} onRefresh={() => void together.refetch()} footer={<Button testID="family-add-button" label={t('home.addFamily')} icon="user-plus" onPress={() => router.push('/patient/family-add')} />}>
      {isPending ? (
        <LoadingScreen shape="people" />
      ) : error ? (
        <ErrorState message={t(errorKey(error))} onRetry={() => void refetch()} />
      ) : (
        <>
        <Rows end>
          {data.map((p) => {
            const day = familyMemberOf(together.data, p.id);
            return (
            <View key={p.id} testID={`family-member-${p.relationship}`} style={{ flexDirection: 'row', gap: spacing.xl, paddingVertical: spacing.lg, paddingStart: 4 }}>
              <Portrait name={p.displayName} width={66} height={84} wrap={p.id === active?.id} />
              <View style={{ flex: 1 }}>
                <Text variant="title3">{p.displayName}</Text>
                <Text variant="footnote" color="textSecondary">
                  {relationshipLabel(t, p)} · {t('common.yearsOld', { count: p.ageYears })}
                </Text>
                <Text variant="footnote" color="textTertiary">{t(`family.access_${p.accessLevel}`)}</Text>
                {day ? <MemberDay m={day} /> : null}
                <View style={{ alignItems: 'flex-start', marginTop: spacing.sm }}>
                  {p.id === active?.id ? (
                    <Badge label={t('family.activeNow')} tone="success" icon="eye" />
                  ) : (
                    <Button
                      testID={`switch-to-${p.relationship}`}
                      label={t('family.switchProfile')}
                      icon="repeat"
                      variant="soft"
                      size="sm"
                      fullWidth={false}
                      onPress={() => {
                        setActive(p.id);
                        router.replace('/patient');
                      }}
                    />
                  )}
                  <Button label={t('family.manageAccess')} icon="shield" variant="ghost" size="sm" fullWidth={false} style={{ paddingHorizontal: 0 }} onPress={() => setManaging(p)} />
                </View>
              </View>
            </View>
            );
          })}
        </Rows>
        {plan.allowance && !plan.allowance.familyDay ? <PlanGate part="familyDay" icon="users" /> : null}
        </>
      )}
      <AccessSheet patient={managing} onClose={() => setManaging(null)} />
    </Screen>
  );
}
