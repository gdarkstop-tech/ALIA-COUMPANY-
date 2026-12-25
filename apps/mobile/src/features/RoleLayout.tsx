import type { ReactNode } from 'react';
import { activeExperience, useMe } from '@/providers/session';
import { RoleTheme } from '@/providers/theme';

/** Gives everything inside the look of the signed-in person's work: doctor, nurse or patient. */
export function SessionRoleTheme({ children }: { children: ReactNode }) {
  const role = activeExperience(useMe().data);
  return <RoleTheme role={role === 'DOCTOR' ? 'doctor' : role === 'NURSE' ? 'nurse' : 'patient'}>{children}</RoleTheme>;
}
