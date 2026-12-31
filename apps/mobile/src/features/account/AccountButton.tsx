import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe } from '@/providers/session';
import { Avatar, PressableScale, Text } from '@/ui';

/** The patient's account, in the same corner of every page of the bar: their picture. The bar itself is for care. */
export function AccountButton({ named }: { named?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const me = useMe().data;
  // Doctors and nurses open the same store, and have their account in their own bar.
  if (activeExperience(me) !== 'PATIENT') return null;
  return (
    <PressableScale testID="open-account" accessibilityRole="button" accessibilityLabel={t('nav.me')} onPress={() => router.push('/patient/me')} style={{ minWidth: 48, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm }}>
      {named ? <Text variant="footnote" weight="semibold">{t('nav.me')}</Text> : null}
      <Avatar name={me?.profile.displayName || '?'} photoId={me?.profile.photoId} size={36} />
    </PressableScale>
  );
}
