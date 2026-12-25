import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { Badge, Header, LoadingScreen, Notice, Rows, Screen, Text, useSystemStatus } from '@/ui';

const KEYS = ['payments', 'sms', 'email', 'storage', 'ai', 'push', 'maps'] as const;

/** Honest view of which integrations are live in this environment. */
export default function SystemStatusScreen() {
  const { t } = useI18n();
  const status = useSystemStatus();
  return (
    <Screen header={<Header back title={t('me.systemStatus')} />}>
      {status.isPending ? (
        <LoadingScreen />
      ) : status.data ? (
        <>
          {status.data.demoMode ? <Notice tone="demo" body={t('app.demoModeBanner')} /> : null}
          <Rows>
            {KEYS.map((k) => {
              const s = status.data.integrations[k];
              return (
                <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg }}>
                  <Text variant="callout" style={{ flexShrink: 1 }}>{t(`status.${k}`)}</Text>
                  <Badge label={t(`status.${s}`)} tone={s === 'CONFIGURED' ? 'success' : s === 'DEV_ADAPTER' ? 'demo' : 'warning'} testID={`status-${k}`} />
                </View>
              );
            })}
          </Rows>
        </>
      ) : null}
    </Screen>
  );
}
