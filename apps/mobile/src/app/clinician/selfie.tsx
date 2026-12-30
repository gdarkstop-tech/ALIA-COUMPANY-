import { formatNumber } from '@ghayarly/i18n';
import { radii, spacing } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useMyProvider, useSetMyProvider } from '@/features/provider/hooks';
import { papersAvailable, PictureSlot } from '@/features/provider/PictureSlot';
import type { PickedPhoto } from '@/features/wounds/pick';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Button, Header, Notice, Screen, Text, useSystemStatus, useToast } from '@/ui';

/** The person, their ID card and a number made a moment ago: an old or borrowed picture does not have the number. */
export default function SelfieScreen() {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const mine = useMyProvider();
  const setMine = useSetMyProvider();
  const demo = useSystemStatus().data?.demoMode;
  const [picked, setPicked] = useState<PickedPhoto | undefined>();
  const number = useMutation({ mutationFn: () => api.provider.selfieCode(), onSuccess: () => setPicked(undefined) });
  const { mutate: newNumber } = number;
  useEffect(() => {
    if (papersAvailable()) newNumber();
  }, [newNumber]);
  const save = useMutation({
    mutationFn: () => api.provider.setSelfie({ imageBase64: picked!.base64 }),
    onSuccess: async (d) => {
      await setMine(d);
      toast(t('join.selfieSaved'));
      router.back();
    },
  });
  const problem = save.error ?? number.error;
  const steps = [t('join.selfie1'), t('join.selfie2'), t('join.selfie3')];
  return (
    <Screen
      testID="selfie-screen"
      header={<Header back title={t('join.selfieTitle')} subtitle={t('join.selfieBody')} />}
      error={problem ? t(errorKey(problem)) : null}
      errorTestID="selfie-error"
      footer={papersAvailable() ? <Button testID="selfie-save" label={t('common.save')} disabled={!picked} loading={save.isPending} onPress={() => save.mutate()} /> : undefined}
    >
      {demo ? <Notice tone="demo" body={t('join.demoPapers')} /> : null}
      {papersAvailable() ? (
        <>
          <View style={{ gap: spacing.lg }}>
            {steps.map((step, i) => (
              <View key={step} style={{ flexDirection: 'row', gap: spacing.md }}>
                <Text variant="title3" color="primary" style={{ minWidth: 20 }}>{formatNumber(i + 1, locale)}</Text>
                <View style={{ flex: 1, gap: spacing.sm }}>
                  <Text variant="callout">{step}</Text>
                  {i === 0 ? (
                    <View style={{ borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.md, backgroundColor: colors.surface, paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.xs }}>
                      <Text variant="display" testID="selfie-number" accessibilityLiveRegion="polite" style={{ writingDirection: 'ltr' }}>{number.data?.code ?? '····'}</Text>
                      <Text variant="caption" color="textTertiary">{t('join.numberFor')}</Text>
                      <Button testID="selfie-new-number" label={t('join.newNumber')} variant="ghost" size="sm" fullWidth={false} style={{ alignSelf: 'center' }} loading={number.isPending} onPress={() => { save.reset(); newNumber(); }} />
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
          <PictureSlot testID="picture-SELFIE" label={t('join.selfie')} fileId={mine.data?.selfie?.id} picked={picked} onPick={(p) => { save.reset(); setPicked(p); }} />
        </>
      ) : (
        <Notice tone="info" icon="cloud-upload" body={t('join.browserOnly')} />
      )}
      <Text variant="caption" color="textTertiary">{t('join.privacy')}</Text>
    </Screen>
  );
}
