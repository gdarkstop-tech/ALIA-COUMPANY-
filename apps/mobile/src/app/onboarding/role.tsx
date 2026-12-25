import type { SelfSelectableRole } from '@ghayarly/shared';
import { radii, spacing, type Role } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { RoleTheme } from '@/providers/theme';
import { Header, Icon, Notice, PressableScale, Screen, Text, Wall } from '@/ui';

const OPTIONS: { role: SelfSelectableRole; wall: Role }[] = [
  { role: 'PATIENT', wall: 'patient' },
  { role: 'DOCTOR', wall: 'doctor' },
  { role: 'NURSE', wall: 'nurse' },
];

/** A piece of the wall this person will live with: ivory for patients, navy for doctors, orange for nurses. */
function RoleDoor({ role, held, onPress }: { role: SelfSelectableRole; held: boolean; onPress: () => void }) {
  const { t } = useI18n();
  return (
    <PressableScale testID={`role-${role}`} accessibilityRole="button" accessibilityLabel={t(`roles.${role}`)} onPress={onPress} scaleTo={0.985}>
      <Wall sweep="corner" style={{ borderRadius: radii.lg, paddingBottom: spacing.xl }}>
        <View style={{ minHeight: 104, justifyContent: 'flex-end', gap: spacing.xs, paddingEnd: spacing['3xl'] }}>
          <Text variant="title1">{t(`roles.${role}`)}</Text>
          <Text variant="callout" color="textSecondary">{t(`roles.${role}_desc`)}</Text>
          {held ? <Text variant="footnote" weight="medium">{t('family.activeNow')}</Text> : null}
        </View>
        <View style={{ position: 'absolute', end: spacing.lg, bottom: 0 }}>
          <Icon name="chevron-right" />
        </View>
      </Wall>
    </PressableScale>
  );
}

export default function RoleSelection() {
  const { t } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const assign = useMutation({
    mutationFn: (role: SelfSelectableRole) => api.me.assignRole({ role }),
    onSuccess: async (_data, role) => {
      await qc.invalidateQueries();
      router.replace(role === 'PATIENT' ? '/onboarding/patient' : '/onboarding/provider');
    },
  });

  return (
    <Screen testID="role-screen" header={<Header back={Boolean(me.data?.roles.length)} title={t('roles.chooseTitle')} subtitle={t('roles.chooseSubtitle')} />}>
      {assign.error ? <Notice tone="danger" body={t(errorKey(assign.error))} /> : null}
      <View style={{ gap: spacing.md }}>
        {OPTIONS.map((o, i) => {
          const held = me.data?.roles.includes(o.role);
          return (
            <Animated.View key={o.role} entering={FadeInDown.delay(i * 80).duration(400)}>
              <RoleTheme role={o.wall}>
                <RoleDoor role={o.role} held={Boolean(held)} onPress={() => (held ? router.replace('/') : !assign.isPending && assign.mutate(o.role))} />
              </RoleTheme>
            </Animated.View>
          );
        })}
      </View>
    </Screen>
  );
}
