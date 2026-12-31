import type { MeResponse, Role } from '@ghayarly/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useResetTo } from '@/providers/session';
import { Button, ListRow, Notice, Rows, Section, Sheet, Text } from '@/ui';

const WORK: Role[] = ['DOCTOR', 'NURSE'];

/**
 * One sign-in, more than one use, said as what the person wants to do: a doctor who needs care for a parent, or a
 * patient's account that belongs to someone who also works here. Never "switch role". Somebody who is only a patient sees
 * nothing of it: whether they are a doctor or a nurse is asked once, when the account is made.
 */
export function RoleRows({ me, experience }: { me: MeResponse; experience: 'patient' | 'clinician' }) {
  const { t } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const resetTo = useResetTo();
  const [explain, setExplain] = useState(false);
  const go = useMutation({
    mutationFn: (role: Role) => api.me.update({ activeRole: role }),
    onSuccess: async () => {
      await qc.invalidateQueries();
      resetTo('/');
    },
  });
  const open = useMutation({
    mutationFn: () => api.me.assignRole({ role: 'PATIENT' }),
    onSuccess: async () => {
      setExplain(false);
      await qc.invalidateQueries();
      router.replace('/onboarding/patient');
    },
  });
  const isPatient = me.roles.includes('PATIENT');
  const work = me.roles.filter((r): r is 'DOCTOR' | 'NURSE' => WORK.includes(r));
  const error = go.error ?? open.error;
  if (experience === 'patient' && !work.length) return null;

  return (
    <Section title={t(experience === 'clinician' ? 'roles.careTitle' : 'roles.workTitle')} testID="role-rows">
      <Rows>
        {experience === 'clinician' ? (
          isPatient ? (
            <ListRow icon="heart-handshake" title={t('roles.goPatient')} subtitle={t('roles.goPatientHint')} onPress={() => go.mutate('PATIENT')} testID="switch-role-PATIENT" />
          ) : (
            <ListRow icon="heart-handshake" title={t('roles.careForMe')} subtitle={t('roles.careForMeHint')} onPress={() => setExplain(true)} testID="care-for-me" />
          )
        ) : (
          work.map((r) => <ListRow key={r} icon={r === 'DOCTOR' ? 'stethoscope' : 'briefcase-medical'} title={t(`roles.go${r}`)} subtitle={t(`roles.go${r}Hint`)} onPress={() => go.mutate(r)} testID={`switch-role-${r}`} />)
        )}
      </Rows>
      {error ? <Notice tone="danger" body={t(errorKey(error))} /> : null}
      <Sheet visible={explain} onClose={() => setExplain(false)} title={t('roles.careForMe')} testID="care-for-me-sheet">
        <Text variant="body" color="textSecondary">{t('roles.careForMeBody')}</Text>
        <Button testID="care-for-me-confirm" label={t('roles.careForMeConfirm')} loading={open.isPending} onPress={() => open.mutate()} />
        <Button label={t('common.cancel')} variant="ghost" onPress={() => setExplain(false)} />
      </Sheet>
    </Section>
  );
}
