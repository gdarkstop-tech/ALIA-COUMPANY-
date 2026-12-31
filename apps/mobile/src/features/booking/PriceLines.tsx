import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button, Text } from '@/ui';

function Line({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
      <Text variant={strong ? 'body' : 'callout'} weight={strong ? 'semibold' : undefined} color={strong ? 'text' : 'textSecondary'}>{label}</Text>
      <Text variant={strong ? 'body' : 'callout'} weight={strong ? 'semibold' : undefined} tabular testID={testID}>{value}</Text>
    </View>
  );
}

/** What the visit costs, what the app adds, and what the person's plan and staying with the same clinician took off that. Nothing is shown where the app adds nothing. */
export function PriceLines({ pricePiasters, feePiasters, standardFeePiasters, togetherOffPiasters }: { pricePiasters: number; feePiasters: number; standardFeePiasters: number; togetherOffPiasters: number }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  if (!standardFeePiasters && !feePiasters) return null;
  const saved = standardFeePiasters - feePiasters;
  return (
    <View testID="price-lines" style={{ gap: spacing.sm }}>
      <Line label={t('booking.visitPrice')} value={money(pricePiasters, locale)} />
      <Line label={t('booking.appFee')} value={money(feePiasters, locale)} testID="price-fee" />
      <Line label={t('booking.total')} value={money(pricePiasters + feePiasters, locale)} strong testID="price-total" />
      {saved > 0 ? (
        <Text variant="footnote" color="success" testID="price-saved">{t(!togetherOffPiasters ? 'booking.feeSaved' : togetherOffPiasters === saved ? 'rewards.feeTogether' : 'rewards.feeBoth', { amount: money(saved, locale) })}</Text>
      ) : (
        <Button testID="price-plans" label={t('booking.feeLess')} variant="ghost" size="sm" icon="crown" fullWidth={false} style={{ paddingHorizontal: 0 }} onPress={() => router.push('/settings/subscription')} />
      )}
    </View>
  );
}
