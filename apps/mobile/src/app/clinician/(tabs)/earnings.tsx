import { spacing } from '@ghayarly/tokens';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { api, errorKey } from '@/lib/api';
import { formatDate, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, ErrorState, Icon, LoadingScreen, Notice, Rows, Screen, Section, Text } from '@/ui';

/** Provider-facing earnings focus on NET amounts (spec §12). */
export default function Earnings() {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ['earnings'], queryFn: () => api.provider.earnings() });
  const e = q.data;
  return (
    <Screen
      testID="earnings-screen"
      wall={
        <View style={{ minHeight: 172, paddingBottom: spacing.xxl, justifyContent: 'space-between', gap: spacing.lg }}>
          <Text variant="title3" accessibilityRole="header">{t('provider.netEarnings')}</Text>
          <View>
            <Text variant="footnote" color="textSecondary">{t('provider.youEarnedToday')}</Text>
            <Text variant="hero" tabular testID="earned-today">{e ? money(e.todayNetPiasters, locale) : ' '}</Text>
            {e ? <Text variant="footnote" color="textSecondary">{t('provider.completedVisitsToday', { count: e.todayCompletedVisits })}</Text> : null}
          </View>
        </View>
      }
      wallSweep="corner"
      refreshing={q.isRefetching}
      onRefresh={() => void q.refetch()}
    >
      {q.isPending ? (
        <LoadingScreen />
      ) : q.error ? (
        <ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} />
      ) : e ? (
        <>
          {e.containsDemoData ? <Notice tone="demo" title={t('app.demoData')} body={t('provider.demoEarnings')} testID="earnings-demo-notice" /> : null}
          <View style={{ flexDirection: 'row' }}>
            {([
              [t('provider.thisWeek'), e.weekNetPiasters, 'week'],
              [t('provider.availableForPayout'), e.availableForPayoutPiasters, 'available'],
              [t('provider.pending'), e.pendingPiasters, 'pending'],
            ] as const).map(([label, v, id], i) => (
              <View key={id} testID={`earnings-${id}`} style={{ flex: 1, paddingEnd: spacing.sm, paddingStart: i ? spacing.md : 0, borderStartWidth: i ? 1 : 0, borderStartColor: colors.divider }}>
                <Text variant="footnote" color="textTertiary">{label}</Text>
                <Text variant="title3" tabular>{money(v, locale)}</Text>
              </View>
            ))}
          </View>
          {!e.payoutsEnabled ? <Notice tone="warning" icon="ban" body={t('provider.payoutsNotConfigured')} /> : null}
          <Text variant="caption" color="textTertiary">{t('provider.earningsDisclosure')}</Text>
          <Section title={t('provider.ledgerTitle')}>
            {e.entries.length === 0 ? (
              <Text variant="callout" color="textTertiary">{t('provider.earningsEmpty')}</Text>
            ) : (
              <Rows>
                {e.entries.map((l) => (
                  <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
                    <Icon name={l.entryType === 'PAYOUT' ? 'banknote' : l.entryType === 'BONUS' ? 'gift' : 'briefcase-medical'} size={24} color={l.amountPiasters >= 0 ? 'success' : 'textSecondary'} />
                    <View style={{ flex: 1 }}>
                      <Text variant="body" weight="medium">{t(`provider.entry_${l.entryType}`)}</Text>
                      <Text variant="footnote" color="textTertiary">{formatDate(l.occurredAt, locale)} · {t(`provider.ledger_${l.status}`)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <Text variant="body" weight="medium" tabular color={l.amountPiasters >= 0 ? 'success' : 'textSecondary'}>
                        {l.amountPiasters >= 0 ? '+' : ''}{money(l.amountPiasters, locale)}
                      </Text>
                      {l.isDemo ? <Badge label={t('app.demoBadge')} tone="demo" /> : null}
                    </View>
                  </View>
                ))}
              </Rows>
            )}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}
