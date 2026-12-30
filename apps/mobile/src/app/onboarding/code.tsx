import { formatNumber } from '@ghayarly/i18n';
import { normalizeInviteCode, type ProviderType } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { RoleTheme } from '@/providers/theme';
import { BackButton, Button, Screen, Section, Text, TextField } from '@/ui';

const STEPS = ['join.next1', 'join.next2', 'join.next3'] as const;

/** The first gate for doctors and nurses: a code from their hospital or from us. The server checks it. */
export default function InviteCode() {
  const { role } = useLocalSearchParams<{ role?: string }>();
  const me = useMe();
  if (role !== 'DOCTOR' && role !== 'NURSE') return <Redirect href="/onboarding/role" />;
  if (me.data?.roles.includes(role)) return <Redirect href="/" />;
  return (
    <RoleTheme role={role === 'DOCTOR' ? 'doctor' : 'nurse'}>
      <CodeScreen role={role} />
    </RoleTheme>
  );
}

function CodeScreen({ role }: { role: ProviderType }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const join = useMutation({
    mutationFn: (code: string) => api.me.assignRole({ role, code }),
    onSuccess: async () => {
      await qc.invalidateQueries();
      router.replace('/onboarding/provider');
    },
    onError: (e) => setError(t(errorKey(e))),
  });
  const submit = () => {
    const code = normalizeInviteCode(text);
    if (!code) return setError(t(text.trim() ? 'join.err_INVITE_INVALID' : 'errors.requiredField'));
    setError(null);
    join.mutate(code);
  };
  return (
    <Screen
      testID="code-screen"
      wallSweep="corner"
      wallStyle={{ paddingTop: spacing.sm, paddingBottom: spacing.xxl }}
      wall={
        <View style={{ gap: spacing.xs }}>
          <BackButton />
          <Text variant="title1" accessibilityRole="header">{t(`join.codeTitle_${role}`)}</Text>
          <Text variant="callout" color="textSecondary">{t('join.codeBody')}</Text>
        </View>
      }
      footer={<Button testID="code-submit" label={t('common.continue')} onPress={submit} loading={join.isPending} />}
    >
      <TextField
        testID="invite-code"
        label={t('join.codeLabel')}
        hint={t('join.codeHint')}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setError(null);
        }}
        error={error}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={20}
        ltr
        onSubmitEditing={submit}
        style={{ fontSize: 24, paddingVertical: spacing.lg }}
      />
      <Section title={t('join.nextTitle')}>
        <View style={{ gap: spacing.md }}>
          {STEPS.map((step, i) => (
            <View key={step} style={{ flexDirection: 'row', gap: spacing.md }}>
              <Text variant="title3" color="primary" style={{ minWidth: 20 }}>{formatNumber(i + 1, locale)}</Text>
              <Text variant="callout" style={{ flex: 1 }}>{t(step)}</Text>
            </View>
          ))}
        </View>
      </Section>
      <Section title={t('join.noCode')}>
        <Text variant="callout" color="textSecondary">{t('join.noCodeBody')}</Text>
        <Button testID="code-as-patient" label={t('join.asPatient')} variant="secondary" onPress={() => router.replace('/onboarding/role')} />
      </Section>
    </Screen>
  );
}
