import { spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { APP_VERSION } from '@/lib/config';
import { useI18n } from '@/providers/i18n';
import { usePreferences, type ThemeMode } from '@/providers/preferences';
import { useMe, useSignOut, useResetTo } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Button, ListRow, Notice, Rows, Screen, Section, Segmented, Sheet, Text, TextField, useToast, Wordmark } from '@/ui';
import { AccountWall } from './account/AccountWall';
import { RoleRows } from './account/RoleRows';
import { MotionRow } from './MotionRow';
import { useRewardsOn } from './rewards/hooks';

/** Shared account & settings screen for patient and clinician experiences. */
export function AccountScreen({ experience }: { experience: 'patient' | 'clinician' }) {
  const { t, locale, setLocale } = useI18n();
  const { themeMode, setThemeMode } = usePreferences();
  const { colors } = useTheme();
  const router = useRouter();
  const resetTo = useResetTo();
  const toast = useToast();
  const qc = useQueryClient();
  const me = useMe();
  const signOut = useSignOut();
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantName, setAssistantName] = useState('');

  const saveAssistant = useMutation({
    mutationFn: () => api.me.update({ assistantName: assistantName.trim() }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast(t('common.saved'));
      setAssistantOpen(false);
    },
  });

  const patient = experience === 'patient';
  const rewards = useRewardsOn();

  return (
    <Screen testID="account-screen" wall={<AccountWall me={me.data} />} wallSweep="corner">
      {me.data?.mfa.required && !me.data.mfa.enrolled ? <Notice tone="warning" title={t('me.twoFactor')} body={t('provider.mfaWarning')} /> : null}

      <Section title={t(patient ? 'me.familyOrders' : 'me.purchases')}>
        <Rows>
          {patient ? <ListRow icon="users" title={t('family.title')} subtitle={t('family.subtitle')} onPress={() => router.push('/patient/family')} testID="open-family" /> : null}
          <ListRow icon="shopping-bag" title={t('orders.myOrders')} subtitle={t('me.ordersHint')} onPress={() => router.push('/patient/orders')} testID="my-orders-row" />
          {patient ? <ListRow icon="crown" title={t('billing.title')} subtitle={t('billing.subtitle')} onPress={() => router.push('/settings/subscription')} testID="open-subscription" /> : null}
          {rewards ? <ListRow icon="gift" title={t('rewards.title')} subtitle={t('rewards.rowHint')} onPress={() => router.push('/settings/achievements')} testID="open-achievements" /> : null}
          <ListRow icon="award" title={t('membership.title')} subtitle={t('membership.rowHint')} onPress={() => router.push('/settings/membership')} testID="open-membership" />
        </Rows>
      </Section>

      <Section title={t('me.privacySecurity')}>
        <Rows>
          <ListRow icon="lock-keyhole" title={t('privacy.title')} subtitle={t('privacy.subtitle')} onPress={() => router.push('/settings/privacy')} testID="open-privacy" />
          <ListRow icon="lock" title={t('me.security')} subtitle={`${t('me.sessions')} · ${t('me.twoFactor')}`} onPress={() => router.push('/settings/security')} testID="open-security" />
        </Rows>
        <Text variant="footnote" color="textTertiary">{t('me.privacyBody')}</Text>
      </Section>

      {me.data ? <RoleRows me={me.data} experience={experience} /> : null}

      <Section title={t('me.appSettings')}>
        <Text variant="footnote" color="textSecondary">{t('common.language')}</Text>
        <Segmented testID="locale-switch" value={locale} onChange={setLocale} options={[{ value: 'ar', label: t('common.arabic') }, { value: 'en', label: t('common.english') }]} />
        <Text variant="footnote" color="textSecondary" style={{ marginTop: spacing.sm }}>{t('common.theme')}</Text>
        <Segmented<ThemeMode>
          testID="theme-switch"
          value={themeMode}
          onChange={setThemeMode}
          options={[{ value: 'system', label: t('common.themeSystem') }, { value: 'light', label: t('common.themeLight') }, { value: 'dark', label: t('common.themeDark') }]}
        />
        <Rows style={{ marginTop: spacing.sm }}>
          <MotionRow />
          {patient ? (
            <ListRow
              icon="message-circle-question-mark"
              title={t('me.assistantName')}
              subtitle={me.data?.profile.assistantName ?? t('me.assistantNameHint')}
              onPress={() => {
                setAssistantName(me.data?.profile.assistantName ?? '');
                setAssistantOpen(true);
              }}
            />
          ) : null}
          <ListRow icon="activity" title={t('me.systemStatus')} subtitle={t('me.systemStatusHint')} onPress={() => router.push('/settings/system')} />
        </Rows>
      </Section>

      <Button
        testID="sign-out"
        label={t('common.signOut')}
        variant="danger"
        icon="log-out"
        onPress={async () => {
          await signOut();
          resetTo('/welcome');
        }}
      />
      <View style={{ alignItems: 'center', gap: spacing.sm }} testID="about-brand">
        <Wordmark width={148} />
        <Text variant="caption" color="textTertiary" align="center" style={{ color: colors.textTertiary }}>
          {t('app.name')} · {t('me.version', { version: APP_VERSION })}
        </Text>
      </View>

      <Sheet visible={assistantOpen} onClose={() => setAssistantOpen(false)} title={t('me.assistantName')}>
        <TextField label={t('me.assistantName')} hint={t('me.assistantNameHint')} value={assistantName} onChangeText={setAssistantName} maxLength={40} />
        <Button label={t('common.save')} loading={saveAssistant.isPending} disabled={!assistantName.trim()} onPress={() => saveAssistant.mutate()} />
      </Sheet>
    </Screen>
  );
}
