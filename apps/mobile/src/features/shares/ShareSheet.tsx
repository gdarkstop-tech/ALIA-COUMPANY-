import { spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { usePatients } from '@/features/patient/hooks';
import { ApiError, api, errorKey } from '@/lib/api';
import { dayShort, todayInCairo } from '@/lib/day';
import { useI18n } from '@/providers/i18n';
import { Button, Calendar, Chip, Notice, Sheet, Switch, Text, useToast } from '@/ui';

/** Shares one profile's record with this clinician, for a limited time; AI drafting is a separate choice. */
export function ShareSheet({ providerUserId, providerName, visible, onClose }: { providerUserId: string; providerName: string; visible: boolean; onClose: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const patients = usePatients();
  const [patientId, setPatientId] = useState<string | null>(null);
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [ai, setAi] = useState(false);
  const [some, setSome] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setPatientId(patients.data?.find((p) => p.relationship === 'SELF')?.id ?? patients.data?.[0]?.id ?? null);
    setDays(30);
    setAi(false);
    setSome(false);
    setFrom(null);
    setTo(null);
  }, [visible, patients.data]);
  const grant = useMutation({
    mutationFn: () => api.shares.grant({ patientId: patientId!, providerUserId, days, aiAllowed: ai, records: some ? { from: from!, to: to ?? from! } : null }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['shares'] });
      toast(t('common.saved'));
      onClose();
    },
  });
  const error = grant.error instanceof ApiError && grant.error.code === 'CLINICIAN_NOT_AVAILABLE' ? t('shares.error_CLINICIAN_NOT_AVAILABLE') : grant.error ? t(errorKey(grant.error)) : null;
  return (
    <Sheet visible={visible} onClose={onClose} title={t('shares.shareTitle', { name: providerName })} testID="share-sheet">
      <Notice tone="info" icon="lock-keyhole" body={t('shares.shareBody')} />
      <Text variant="footnote" weight="semibold" color="textSecondary">{t('shares.profile')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {(patients.data ?? []).map((p) => (
          <Chip key={p.id} testID={`share-profile-${p.relationship}`} label={p.displayName} selected={patientId === p.id} onPress={() => setPatientId(p.id)} />
        ))}
      </View>
      <Text variant="footnote" weight="semibold" color="textSecondary">{t('shares.what')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Chip testID="share-everything" label={t('shares.everything')} selected={!some} onPress={() => setSome(false)} />
        <Chip testID="share-some-days" icon="calendar-days" label={t('shares.someDays')} selected={some} onPress={() => setSome(true)} />
      </View>
      {some ? (
        <View style={{ gap: spacing.md }}>
          <Calendar
            testID="share-cal"
            value={from}
            until={to}
            max={todayInCairo()}
            onPick={(d) => {
              // The first tap begins a new period; the second ends it, in either order.
              if (!from || to) {
                setFrom(d);
                setTo(null);
              } else if (d < from) {
                setTo(from);
                setFrom(d);
              } else setTo(d);
            }}
          />
          <Text testID="share-period" variant="callout" weight="medium" accessibilityLiveRegion="polite">
            {!from ? t('shares.pickFirst') : to && to !== from ? t('shares.chosenDays', { from: dayShort(from, locale), to: dayShort(to, locale) }) : `${t('shares.chosenDay', { from: dayShort(from, locale) })}${to ? '' : ` · ${t('shares.pickLast')}`}`}
          </Text>
          <Text variant="footnote" color="textSecondary">{t('shares.alwaysShared')}</Text>
        </View>
      ) : null}
      <Text variant="footnote" weight="semibold" color="textSecondary">{t('shares.duration')}</Text>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {([7, 30, 90] as const).map((d) => (
          <Chip key={d} testID={`share-days-${d}`} label={t(`shares.days_${d}`)} selected={days === d} onPress={() => setDays(d)} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="callout" weight="semibold">{t('shares.allowAi')}</Text>
          <Text variant="footnote" color="textSecondary">{t('shares.allowAiBody')}</Text>
        </View>
        <Switch testID="share-ai-switch" accessibilityLabel={t('shares.allowAi')} value={ai} onValueChange={setAi} />
      </View>
      {error ? <Notice tone="danger" body={error} /> : null}
      <Button testID="share-confirm" label={t('shares.confirm')} icon="share-2" onPress={() => grant.mutate()} loading={grant.isPending} disabled={!patientId || (some && !from)} />
    </Sheet>
  );
}
