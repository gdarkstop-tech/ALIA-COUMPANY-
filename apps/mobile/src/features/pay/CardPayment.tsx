import type { StartPaymentResponse, TestCardOutcome } from '@ghayarly/shared';
import { radii, spacing } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { api } from '@/lib/api';
import { ltr, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Button, Notice, Sheet, Text } from '@/ui';
import { DECORATIVE } from '@/ui/brand/svg';
import { fromLeft } from '@/ui/fromLeft';

/**
 * Paying by card: a store order or a visit, always the same way (ADR 0036).
 *
 * With Paymob the card is typed on Paymob's own page, never here. In the demo there is one made-up card: nothing can be
 * typed, so nobody can enter a real number by mistake. Either way the app only reports back; whether something is paid is
 * what the server says when it is read again (`onReturn`).
 */
export function useCardPayment({ start, onReturn, onError }: { start: () => Promise<StartPaymentResponse>; onReturn: (outcome?: TestCardOutcome) => unknown; onError: (e: unknown) => void }): { pay: () => void; busy: boolean; sheet: ReactNode } {
  const [test, setTest] = useState<StartPaymentResponse | null>(null);
  const open = useMutation({
    mutationFn: async () => {
      const session = await start();
      if (session.testCard) setTest(session);
      else if (Platform.OS === 'web') window.open(session.checkoutUrl!, '_blank', 'noopener');
      else await WebBrowser.openBrowserAsync(session.checkoutUrl!, { dismissButtonStyle: 'close', readerMode: false });
      return session;
    },
    onSuccess: (session) => (session.testCard ? undefined : onReturn()),
    onError,
  });
  const settle = useMutation({
    mutationFn: (outcome: TestCardOutcome) => api.store.settleTestCard(test!.paymentId, outcome),
    onSuccess: async (_r, outcome) => {
      await onReturn(outcome);
      setTest(null);
    },
    onError: (e) => {
      setTest(null);
      onError(e);
    },
  });
  return {
    pay: () => open.mutate(),
    busy: open.isPending || settle.isPending,
    sheet: <TestCardSheet amountPiasters={test?.amountPiasters ?? null} busy={settle.isPending ? settle.variables : null} onClose={() => setTest(null)} onChoose={(o) => settle.mutate(o)} />,
  };
}

function TestCardSheet({ amountPiasters, busy, onClose, onChoose }: { amountPiasters: number | null; busy: TestCardOutcome | null; onClose: () => void; onChoose: (o: TestCardOutcome) => void }) {
  const { t, locale } = useI18n();
  return (
    <Sheet visible={amountPiasters !== null} onClose={onClose} title={t('pay.title')} testID="test-card-sheet">
      <TestCard />
      <Notice tone="demo" title={t('pay.testTitle')} body={t('pay.testBody')} testID="test-card-notice" />
      <View style={{ gap: spacing.sm }}>
        <Button testID="test-card-pay" label={t('pay.payAmount', { amount: money(amountPiasters ?? 0, locale) })} icon="lock" loading={busy === 'APPROVED'} disabled={busy !== null} onPress={() => onChoose('APPROVED')} />
        <Button testID="test-card-refuse" label={t('pay.tryRefused')} variant="ghost" loading={busy === 'DECLINED'} disabled={busy !== null} onPress={() => onChoose('DECLINED')} />
      </View>
    </Sheet>
  );
}

/** The made-up card: our own drawing, no bank's and no card scheme's marks on it. */
function TestCard() {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View {...DECORATIVE} style={{ width: '100%', maxWidth: 320, aspectRatio: 1.62, alignSelf: 'center', borderRadius: radii.lg, overflow: 'hidden', backgroundColor: '#0A1D3D', borderWidth: 1, borderColor: colors.border, direction: 'ltr' }}>
      <Svg viewBox="0 0 320 198" style={{ position: 'absolute', width: '100%', height: '100%' }}>
        <Path d="M-12 128C70 96 132 154 206 126S300 70 336 82" stroke="#E8692A" strokeWidth={26} fill="none" />
        <Path d="M-12 116C70 84 132 142 206 114S300 58 336 70M-12 140C70 108 132 166 206 138S300 82 336 94" stroke="#0A1D3D" strokeWidth={1.4} strokeDasharray="5 5" fill="none" opacity={0.45} />
        <Path d="M28 52h34a5 5 0 0 1 5 5v18a5 5 0 0 1-5 5H28a5 5 0 0 1-5-5V57a5 5 0 0 1 5-5Z" fill="#C9D5E6" />
        <Path d="M23 62h13v9H23M67 62H54v9h13M36 52v28M54 52v28" stroke="#0A1D3D" strokeWidth={1.2} fill="none" opacity={0.6} />
      </Svg>
      <View style={{ position: 'absolute', top: spacing.lg, start: spacing.xl, end: spacing.xl, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="footnote" weight="semibold" style={{ color: '#F4EFE6' }}>{t('pay.cardName')}</Text>
        <Text variant="footnote" weight="semibold" style={{ color: '#FFB48A' }}>TEST</Text>
      </View>
      <Text variant="callout" tabular style={{ position: 'absolute', bottom: spacing.lg, ...fromLeft(spacing.xl), color: '#F4EFE6' }}>{ltr('0000 0000 0000 0000')}</Text>
    </View>
  );
}
