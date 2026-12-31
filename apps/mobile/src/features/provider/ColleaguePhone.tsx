import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { Button, Notice, PHONE_DIGITS, phoneDigits, PhoneField, Section, Text, useToast } from '@/ui';

const KEY = ['provider', 'me', 'colleague-phone'];

/** The number the other clinician of the same patient may call. */
export function ColleaguePhoneSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.provider.colleaguePhone() });
  const [phone, setPhone] = useState('');
  const stored = q.data?.phone ?? '';
  useEffect(() => setPhone(stored), [stored]);
  const save = useMutation({
    mutationFn: (value: string | null) => api.provider.setColleaguePhone(value),
    onSuccess: (saved) => {
      qc.setQueryData(KEY, saved);
      toast(t('team.myPhoneSaved'));
    },
  });
  const whole = phoneDigits(phone).length === PHONE_DIGITS;
  return (
    <Section title={t('team.myPhone')} testID="colleague-phone-section">
      <Text variant="footnote" color="textSecondary">{t('team.myPhoneBody')}</Text>
      <PhoneField testID="colleague-phone" label={t('auth.phone')} value={phone} onChange={setPhone} />
      {save.error ? <Notice tone="danger" body={t(errorKey(save.error))} /> : null}
      {/* Emptying the field and saving takes the number away again. */}
      <Button testID="colleague-phone-save" label={t(stored && !phone ? 'team.myPhoneRemove' : 'common.save')} disabled={phone === stored || (Boolean(phone) && !whole)} loading={save.isPending} onPress={() => save.mutate(phone || null)} />
    </Section>
  );
}
