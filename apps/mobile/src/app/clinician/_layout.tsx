import { Redirect, Stack, useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { WithOutcomeNotice } from '@/features/booking/Outcome';
import { ConsentGate } from '@/features/compliance/ConsentGate';
import { useMyProvider } from '@/features/provider/hooks';
import { SessionRoleTheme } from '@/features/RoleLayout';
import { errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { ErrorState, PassingScreen, Screen } from '@/ui';

function ClinicianStack() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="add-credential" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

/** What opens before the papers are approved: the application itself. Anything new is closed until it is listed here. */
const APPLICATION = ['verification', 'add-credential', 'selfie', 'profile-edit'];

/** Doctors and nurses work here only after a person approved their papers (ADR 0031). The server refuses the rest by itself. */
function AdmissionGate({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const mine = useMyProvider();
  const page = (useSegments() as string[])[1];
  if (mine.isPending) return <PassingScreen />;
  if (mine.error) return <Screen><ErrorState message={t(errorKey(mine.error))} onRetry={() => void mine.refetch()} /></Screen>;
  if (!mine.data.profile) return mine.isFetching ? <PassingScreen /> : <Redirect href="/onboarding/provider" />;
  // Someone approved before a picture was asked for adds it first: patients always see who comes (ADR 0034).
  const open = mine.data.profile.verificationStatus === 'APPROVED' && !mine.data.missingPapers.includes('PHOTO');
  if (!open && !APPLICATION.includes(page ?? '')) return <Redirect href="/clinician/verification" />;
  // An applicant has no visits yet; the same tree either way, so nothing is built again at the moment of approval.
  return <WithOutcomeNotice approved={open}>{children}</WithOutcomeNotice>;
}

export default function ClinicianLayout() {
  return (
    <SessionRoleTheme>
      <ConsentGate>
        <AdmissionGate>
          <ClinicianStack />
        </AdmissionGate>
      </ConsentGate>
    </SessionRoleTheme>
  );
}
