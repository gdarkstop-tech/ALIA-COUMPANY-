import { useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useConsents } from '@/features/compliance/hooks';
import { beginOpening, endOpening, isOpening, LAID_MS } from '@/features/welcome/opening';
import { WelcomeStage } from '@/features/welcome/WelcomeStage';
import { api, ApiError, errorKey } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe, useSignOut } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { BrandLoader, ErrorState, Text } from '@/ui';

/** While the session is read: the opening if the app has just been started, a quiet loader later (after a sign-in). */
function Splash() {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [opening] = useState(isOpening);
  const [age] = useState(beginOpening);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  if (opening) return <WelcomeStage words={false} laid={age >= LAID_MS} actions={slow ? <Text variant="callout" color="textSecondary" align="center" accessibilityLiveRegion="polite">{t('common.loading')}</Text> : null} />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <BrandLoader size={72} />
    </View>
  );
}

/** An error that keeps the app from opening: in the middle of the screen, clear of the status bar. */
function GateProblem({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors } = useTheme();
  return (
    <View testID="gate-problem" style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <ErrorState message={message} onRetry={onRetry} />
    </View>
  );
}

/**
 * The session could not be read (server busy, no connection). That is not the answer "signed out", so the person
 * stays here with a way to try again instead of being sent to Welcome. A phone that holds no sign-in has nothing
 * to check, so a first launch without a connection still opens on Welcome; a browser cannot tell.
 */
function SessionProblem({ error, onRetry }: { error: { status?: number }; onRetry: () => void }) {
  const { t } = useI18n();
  const [holdsSignIn, setHoldsSignIn] = useState(Platform.OS === 'web' ? true : null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    authClient.getCookie().then(
      (cookie) => setHoldsSignIn(Boolean(cookie)),
      () => setHoldsSignIn(false),
    );
  }, []);
  if (holdsSignIn === null) return <Splash />;
  if (!holdsSignIn) return <Redirect href="/welcome" />;
  const message = error.status === 429 ? 'errors.rateLimited' : error.status ? 'errors.generic' : 'errors.network';
  return <GateProblem message={t(message)} onRetry={onRetry} />;
}

/** Session gate. A cold start always shows the opening until its letter is written, however fast the session is read. */
export default function Index() {
  const [open, setOpen] = useState(() => beginOpening() >= LAID_MS);
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => setOpen(true), Math.max(0, LAID_MS - beginOpening()));
    return () => clearTimeout(timer);
  }, [open]);
  return open ? <Gate /> : <Splash />;
}

/** Routes to auth, role selection, onboarding or the right experience. */
function Gate() {
  const { t } = useI18n();
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const me = useMe(signedIn);
  const consents = useConsents(signedIn && Boolean(me.data));
  const signOut = useSignOut();
  useEffect(() => endOpening, []);
  const role = activeExperience(me.data);
  const patients = useQuery({ queryKey: ['patients'], queryFn: () => api.patients.list(), enabled: role === 'PATIENT' });
  const provider = useQuery({ queryKey: ['provider-me'], queryFn: () => api.provider.me(), enabled: role === 'DOCTOR' || role === 'NURSE' });

  const expired = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    if (expired) void signOut();
  }, [expired, signOut]);

  if (session.isPending) return <Splash />;
  if (session.error && !signedIn && session.error.status !== 401) return <SessionProblem error={session.error} onRetry={() => void session.refetch()} />;
  if (!signedIn || expired) return <Redirect href="/welcome" />;
  if (me.isPending) return <Splash />;
  if (me.error) return <GateProblem message={t(errorKey(me.error))} onRetry={() => void me.refetch()} />;
  if (me.data.account.status !== 'ACTIVE') return <Redirect href="/account-restricted" />;
  // Current terms + privacy must be accepted before anything else (new accounts and document updates).
  if (consents.isPending) return <Splash />;
  if (consents.error) return <GateProblem message={t(errorKey(consents.error))} onRetry={() => void consents.refetch()} />;
  if (consents.data.missingRequired.length) return <Redirect href="/consent" />;
  if (!role) return <Redirect href="/onboarding/role" />;
  if (role === 'PATIENT') {
    if (patients.isPending) return <Splash />;
    if (patients.error) return <GateProblem message={t(errorKey(patients.error))} onRetry={() => void patients.refetch()} />;
    // Governorate, city / area and mobile number are required on their own profile (server-checked).
    return <Redirect href={patients.data.length && !me.data.profile.missingContactFields.length ? '/patient' : '/onboarding/patient'} />;
  }
  if (role === 'DOCTOR' || role === 'NURSE') {
    if (provider.isPending) return <Splash />;
    if (provider.error) return <GateProblem message={t(errorKey(provider.error))} onRetry={() => void provider.refetch()} />;
    return <Redirect href={provider.data.exists ? '/clinician' : '/onboarding/provider'} />;
  }
  return <Redirect href="/staff" />;
}
