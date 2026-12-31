import { spacing } from '@ghayarly/tokens';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AccountButton } from '@/features/account/AccountButton';
import { EMERGENCY_NUMBER, useAssistantErrorText, useAssistantPreferences, useAssistantStatus, useConversations, useCreateConversation, useVoiceStatus } from '@/features/assistant/hooks';
import { voiceSupported } from '@/features/assistant/voice/audio';
import { EmergencyNotice } from '@/features/compliance/Safety';
import { useActivePatient } from '@/features/patient/hooks';
import { errorKey } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Button, Card, Chip, EmptyState, ErrorState, Grow, Header, Icon, ListRow, LoadingScreen, Notice, PressableScale, Rows, Screen, Section, Switch, Text } from '@/ui';

const QUESTIONS = ['VISIT', 'CLEAN', 'SIZE', 'READING', 'FEET', 'ORDER'] as const;

/** Patient health assistant: availability and weekly allowance come from the server, never the app. */
export default function AssistantHome() {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const status = useAssistantStatus();
  const available = status.data?.unavailableReason === null || status.data?.library === true;
  const conversations = useConversations(Boolean(status.data && status.data.unavailableReason !== 'FEATURE_DISABLED'));
  const create = useCreateConversation();
  const prefs = useAssistantPreferences();
  const errorText = useAssistantErrorText();
  const { active } = useActivePatient();
  const [share, setShare] = useState(false);
  // Voice only where this build can capture audio AND the server says it is available.
  const voice = useVoiceStatus(voiceSupported());
  const canTalk = voice.data?.unavailableReason === null || voice.data?.unavailableReason === 'VOICE_CONSENT_REQUIRED';

  if (status.isPending) return <Screen><LoadingScreen shape="cards" title /></Screen>;
  if (status.error) return <Screen header={<Header title={t('assistant.title')} right={<AccountButton />} />}><ErrorState message={t(errorKey(status.error))} onRetry={() => void status.refetch()} /></Screen>;
  const { unavailableReason, allowance, library } = status.data;
  // In the library nothing leaves the app, so the chosen profile is simply the one the answers are about.
  const open = (question?: string) =>
    create.mutate((share || library) && active ? active.id : null, {
      onSuccess: (c) => router.push({ pathname: '/patient/assistant/[id]', params: { id: c.id, ...(question ? { ask: question } : {}) } }),
    });
  const profileName = active ? (active.relationship === 'SELF' ? t('family.me') : active.displayName) : '';

  return (
    <Screen
      testID="assistant-home"
      header={
        <Header
          title={prefs.data?.assistantName ?? t('assistant.title')}
          subtitle={t('assistant.subtitle')}
          right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <PressableScale testID="assistant-open-settings" accessibilityRole="button" accessibilityLabel={t('assistant.settings')} onPress={() => router.push('/patient/assistant/settings' as Href)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="sliders-horizontal" />
              </PressableScale>
              <AccountButton />
            </View>
          }
        />
      } refreshing={status.isRefetching} onRefresh={() => void Promise.all([status.refetch(), conversations.refetch()])}>
      <EmergencyNotice compact />

      {unavailableReason && !library ? (
        <Notice tone={unavailableReason === 'CONSENT_REQUIRED' ? 'info' : 'warning'} title={t('assistant.unavailableTitle')} body={t(`assistant.${unavailableReason}`)} testID={`assistant-unavailable-${unavailableReason}`}>
          {unavailableReason === 'CONSENT_REQUIRED' ? (
            <Button label={t('assistant.openPrivacy')} size="sm" fullWidth={false} onPress={() => router.push('/settings/privacy' as Href)} testID="assistant-open-privacy" />
          ) : null}
        </Notice>
      ) : null}

      {allowance ? (
        <Card testID="assistant-allowance">
          <View style={{ gap: spacing.xs }}>
            <Text variant="callout" weight="semibold">
              {t('assistant.allowance', { remaining: formatNumber(allowance.remaining, locale), limit: formatNumber(allowance.weeklyLimit, locale) })}
            </Text>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceSunken, overflow: 'hidden' }}>
              <Grow delay={200} style={{ width: `${allowance.weeklyLimit ? Math.min(100, (allowance.used / allowance.weeklyLimit) * 100) : 100}%`, height: 6, backgroundColor: colors.primary }} />
            </View>
            <Text variant="caption" color="textTertiary">
              {t('assistant.resets', { date: formatDate(allowance.resetsAt, locale) })}
            </Text>
          </View>
        </Card>
      ) : null}

      {available ? (
        <Card style={{ gap: spacing.md }}>
          {library ? (
            <View style={{ gap: spacing.xs }} testID="assistant-library">
              <Text variant="title3">{t('assistant.libraryTitle')}</Text>
              <Text variant="footnote" color="textSecondary">{t('assistant.libraryBody')}</Text>
              {unavailableReason === 'CONSENT_REQUIRED' ? <Text variant="footnote" color="textSecondary">{t('assistant.libraryConsent')}</Text> : null}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {QUESTIONS.map((q) => (
              <Chip key={q} testID={`assistant-ask-${q}`} label={t(`assistant.ask_${q}`)} onPress={() => open(t(`assistant.ask_${q}`))} />
            ))}
          </View>
          {active && !library ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="callout" weight="semibold">{t('assistant.shareProfile', { name: profileName })}</Text>
                <Text variant="footnote" color="textSecondary">{t('assistant.shareProfileBody')}</Text>
              </View>
              <Switch testID="assistant-share-profile" accessibilityLabel={t('assistant.shareProfile', { name: profileName })} value={share} onValueChange={setShare} />
            </View>
          ) : null}
          <Button
            testID="assistant-new-chat"
            label={t('assistant.newChat')}
            icon="message-circle"
            loading={create.isPending}
            onPress={() => open()}
          />
          {create.error ? <Notice tone="danger" body={errorText(create.error, allowance)} /> : null}
        </Card>
      ) : null}

      {canTalk ? (
        <Card style={{ gap: spacing.sm }} testID="assistant-voice-card">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Icon name="mic" color="primary" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="callout" weight="semibold">{t('assistant.talk')}</Text>
              <Text variant="footnote" color="textSecondary">{t('assistant.talkBody')}</Text>
            </View>
          </View>
          <Button testID="assistant-talk" variant="secondary" icon="mic" label={t('assistant.talk')} onPress={() => router.push('/patient/assistant/voice' as Href)} />
        </Card>
      ) : null}

      {unavailableReason !== 'FEATURE_DISABLED' ? (
        <Section title={t('assistant.conversations')}>
          {conversations.data?.length ? (
            <Rows>
              {conversations.data.map((c, i) => (
                <ListRow key={c.id} testID={`assistant-conversation-${i}`} icon="message-circle" title={c.title} subtitle={formatDate(c.updatedAt, locale)} onPress={() => router.push({ pathname: '/patient/assistant/[id]', params: { id: c.id } })} />
              ))}
            </Rows>
          ) : (
            <Card>
              <EmptyState compact icon="message-circle" title={t('assistant.conversations')} body={t('assistant.empty')} />
            </Card>
          )}
        </Section>
      ) : null}

      <Text variant="caption" color="textTertiary" align="center" testID="assistant-disclaimer">
        {t(library ? 'assistant.libraryDisclaimer' : 'assistant.disclaimer', { number: EMERGENCY_NUMBER })}
      </Text>
    </Screen>
  );
}
