import type { MeResponse, Role } from '@ghayarly/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';
import { api } from '@/lib/api';
import { authClient } from '@/lib/auth-client';

export function useMe(enabled = true) {
  return useQuery({ queryKey: ['me'], queryFn: () => api.me.get(), enabled, staleTime: 30_000 });
}

/** The experience to show: the profile's active role if held, otherwise the first primary role. */
export function activeExperience(me: MeResponse | undefined): Role | null {
  if (!me) return null;
  if (me.profile.activeRole && me.roles.includes(me.profile.activeRole)) return me.profile.activeRole;
  return me.roles.find((r) => r === 'PATIENT' || r === 'DOCTOR' || r === 'NURSE') ?? me.roles[0] ?? null;
}

/** The store tab of whoever is signed in: patients and clinicians have separate tab bars. */
export function useStoreHref(): '/patient/store' | '/clinician/store' {
  const role = activeExperience(useMe().data);
  return role === 'DOCTOR' || role === 'NURSE' ? '/clinician/store' : '/patient/store';
}

export function useSignOut() {
  const qc = useQueryClient();
  return useCallback(async () => {
    try {
      await authClient.signOut();
    } finally {
      qc.clear();
    }
  }, [qc]);
}

/**
 * Resets navigation history on auth boundaries so Back can never return to a screen that
 * belongs to the previous session state.
 */
export function useResetTo() {
  const router = useRouter();
  return useCallback(
    (href: Href) => {
      if (router.canDismiss()) router.dismissAll();
      router.replace(href);
    },
    [router],
  );
}

/**
 * Enters the app after a successful sign-in. The session is read again first: the auth client still holds the
 * "nobody is signed in" answer from launch, and the gate at "/" would act on it and go back to Welcome.
 */
export function useEnterApp() {
  const qc = useQueryClient();
  const resetTo = useResetTo();
  const { refetch } = authClient.useSession();
  return useCallback(async () => {
    await refetch();
    qc.clear();
    resetTo('/');
  }, [qc, refetch, resetTo]);
}
