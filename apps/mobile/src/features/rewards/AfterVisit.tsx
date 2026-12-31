import type { Appointment } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { VisitReview } from '@/features/reviews/VisitReview';
import { api } from '@/lib/api';
import { own } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button, Section } from '@/ui';

const RECENT = 4 * 864e5;

/** Books the same person again, for the same thing and to the same address. The time is chosen anew. */
export function BookAgain({ a, named }: { a: Appointment; named?: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const name = locale === 'ar' ? a.provider.displayNameAr : a.provider.displayNameEn;
  return (
    <Button
      testID="book-again"
      label={named ? t('rewards.againWith', { name: own(name) }) : t('rewards.again')}
      variant="secondary"
      icon="repeat"
      onPress={() => router.push({ pathname: '/patient/book/[id]', params: { id: a.provider.userId, option: `${a.kind}:${a.offeringId ?? a.service?.id}`, again: a.id } })}
    />
  );
}

/** For some days after a visit that nobody has said a word about: how was it, and the way to the next one. */
export function AfterVisit({ patientId }: { patientId: string | undefined }) {
  const { t, locale } = useI18n();
  const q = useQuery({ queryKey: ['appointments', 'past', patientId], queryFn: () => api.appointments.list({ scope: 'past', patientId }), enabled: Boolean(patientId) });
  const a = q.data?.find((v) => v.status === 'COMPLETED' && v.viewerRole === 'PATIENT' && v.can.review && !v.review && Date.now() - Date.parse(v.endsAt) < RECENT);
  if (!a) return null;
  return (
    <Section title={t('rewards.afterVisit', { name: own(locale === 'ar' ? a.provider.displayNameAr : a.provider.displayNameEn) })} testID="after-visit">
      <VisitReview a={a} />
      <View style={{ marginTop: -spacing.xs }}><BookAgain a={a} /></View>
    </Section>
  );
}
