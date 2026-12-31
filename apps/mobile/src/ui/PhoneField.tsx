import { useI18n } from '@/providers/i18n';
import { TextField } from './TextField';

/** An Egyptian mobile number with its country code: 20 and ten digits, twelve in all. */
export const PHONE_DIGITS = 12;

/** Whatever is typed or pasted (0100…, +20 100…, Arabic digits) as the digits of the full number, never more than twelve. */
export function phoneDigits(input: string): string {
  let d = input.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(2);
  else if (d.startsWith('0')) d = `20${d.slice(1)}`;
  else if (/^1[0125]/.test(d)) d = `20${d}`;
  return d.slice(0, PHONE_DIGITS);
}

/** A mobile number. The value is kept as +20… (or empty); typing stops at the twelfth digit, and the hint counts what is missing. */
export function PhoneField({ label, value, onChange, optional, testID, error, hint }: { label: string; value: string; onChange: (phone: string) => void; optional?: boolean; testID?: string; error?: string | null; hint?: string }) {
  const { t } = useI18n();
  const digits = phoneDigits(value);
  const missing = PHONE_DIGITS - digits.length;
  return (
    <TextField
      testID={testID}
      label={label}
      optional={optional}
      value={digits}
      onChangeText={(v) => {
        const d = phoneDigits(v);
        onChange(d ? `+${d}` : '');
      }}
      keyboardType="phone-pad"
      autoComplete="tel"
      textContentType="telephoneNumber"
      placeholder="201001234567"
      ltr
      error={error}
      hint={digits && missing ? t('common.phoneMissing', { count: missing }) : (hint ?? t('common.phoneTwelve'))}
    />
  );
}
