import type { ConsentType } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useRouter, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { consentErrorKey, useConsents, useRecordConsents } from '@/features/compliance/hooks';
import { errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { Button, ErrorState, Header, ListRow, LoadingScreen, Notice, Rows, Screen, Section, Sheet, Switch, Text } from '@/ui';

/** Privacy center: consent switches, what we keep, legal documents and account deletion. */
export default function PrivacyCenter() {
  const { t } = useI18n();
  const router = useRouter();
  const consents = useConsents();
  const record = useRecordConsents();
  const [confirmPause, setConfirmPause] = useState(false);

  if (consents.isPending) return <LoadingScreen />;
  if (consents.error) return <ErrorState message={t(errorKey(consents.error))} onRetry={() => void consents.refetch()} />;
  const state = consents.data;
  const marketing = state.consents.find((c) => c.type === 'MARKETING_COMMUNICATIONS')?.granted ?? false;
  const aiConsent = state.consents.find((c) => c.type === 'AI_ASSISTANT_PROCESSING');
  const voiceConsent = state.consents.find((c) => c.type === 'AI_VOICE_PROCESSING');
  const documentConsent = state.consents.find((c) => c.type === 'AI_DOCUMENT_PROCESSING');
  const set = (type: ConsentType) => (granted: boolean) => record.mutate({ state, answers: { [type]: granted } });
  const setHealth = set('HEALTH_DATA_PROCESSING');

  return (
    <Screen testID="privacy-center" header={<Header back title={t('privacy.title')} subtitle={t('privacy.subtitle')} />}>
      <Section title={t('privacy.permissions')}>
        <Rows>
          <ConsentRow
            testID="health-consent-switch"
            title={t('privacy.healthData')}
            body={t('privacy.healthDataBody')}
            value={state.healthDataConsented}
            disabled={record.isPending}
            onChange={(v) => (v ? setHealth(true) : setConfirmPause(true))}
            read={{ label: t('legal.healthConsent'), href: '/legal/health-consent' }}
          >
            {!state.healthDataConsented ? <Notice tone="warning" body={t('privacy.healthDataOff')} testID="health-paused-notice" /> : null}
          </ConsentRow>
          <ConsentRow testID="marketing-switch" title={t('privacy.marketing')} body={t('privacy.marketingBody')} value={marketing} disabled={record.isPending} onChange={set('MARKETING_COMMUNICATIONS')} />
          {aiConsent ? <ConsentRow testID="ai-consent-switch" title={t('privacy.aiAssistant')} body={t('privacy.aiAssistantBody')} value={aiConsent.granted} disabled={record.isPending} onChange={set('AI_ASSISTANT_PROCESSING')} read={{ label: t('legal.aiConsent'), href: '/legal/ai-assistant-consent', testID: 'open-ai-consent' }} /> : null}
          {voiceConsent ? <ConsentRow testID="ai-voice-consent-switch" title={t('privacy.aiVoice')} body={t('privacy.aiVoiceBody')} value={voiceConsent.granted} disabled={record.isPending} onChange={set('AI_VOICE_PROCESSING')} read={{ label: t('legal.aiVoiceConsent'), href: '/legal/ai-voice-consent', testID: 'open-ai-voice-consent' }} /> : null}
          {documentConsent ? <ConsentRow testID="ai-document-consent-switch" title={t('privacy.aiDocuments')} body={t('privacy.aiDocumentsBody')} value={documentConsent.granted} disabled={record.isPending} onChange={set('AI_DOCUMENT_PROCESSING')} read={{ label: t('legal.aiDocumentConsent'), href: '/legal/ai-document-consent', testID: 'open-ai-document-consent' }} /> : null}
          <ListRow title={t('wounds.permissionsTitle')} subtitle={t('wounds.permissionsCardBody')} onPress={() => router.push('/patient/wounds/permissions' as Href)} testID="open-wound-permissions-privacy" />
        </Rows>
      </Section>
      {record.error ? <Notice tone="danger" body={t(consentErrorKey(record.error))} /> : null}

      <Section title={t('privacy.dataSummaryTitle')}>
        <Text variant="callout" color="textSecondary">{t('privacy.dataSummaryBody')}</Text>
        <Text variant="footnote" color="textTertiary">{t('privacy.noTracking')}</Text>
      </Section>

      <Section title={t('legal.documents')}>
        <Rows>
          <ListRow title={t('legal.privacy')} onPress={() => router.push('/legal/privacy' as Href)} testID="open-privacy-policy" />
          <ListRow title={t('legal.terms')} onPress={() => router.push('/legal/terms' as Href)} />
          <ListRow title={t('legal.medicalDisclaimer')} onPress={() => router.push('/legal/medical-disclaimer' as Href)} />
        </Rows>
      </Section>

      <Rows>
        <ListRow icon="trash-2" danger title={t('privacy.deleteAccount')} subtitle={t('privacy.deleteAccountBody')} onPress={() => router.push('/settings/delete-account' as Href)} testID="open-delete-account" />
      </Rows>

      <Sheet visible={confirmPause} onClose={() => setConfirmPause(false)} title={t('privacy.withdrawTitle')} testID="pause-health-sheet">
        <Text variant="callout" color="textSecondary">{t('privacy.withdrawBody')}</Text>
        <Button
          testID="confirm-pause-health"
          label={t('privacy.withdraw')}
          variant="danger"
          onPress={() => {
            setConfirmPause(false);
            setHealth(false);
          }}
        />
        <Button label={t('common.cancel')} variant="secondary" onPress={() => setConfirmPause(false)} />
      </Sheet>
    </Screen>
  );
}

/** One permission: what it is, the switch, and the full text behind it. */
function ConsentRow({ title, body, value, disabled, onChange, read, children, testID }: { title: string; body: string; value: boolean; disabled: boolean; onChange: (v: boolean) => void; read?: { label: string; href: string; testID?: string }; children?: ReactNode; testID: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <View style={{ paddingVertical: spacing.lg, gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="body" weight="medium">{title}</Text>
          <Text variant="footnote" color="textSecondary">{body}</Text>
        </View>
        <Switch testID={testID} accessibilityLabel={title} value={value} disabled={disabled} onValueChange={onChange} />
      </View>
      {children}
      {read ? <Button label={t('legal.readDoc', { name: read.label })} variant="ghost" size="sm" fullWidth={false} style={{ paddingHorizontal: 0 }} onPress={() => router.push(read.href as Href)} testID={read.testID} /> : null}
    </View>
  );
}
