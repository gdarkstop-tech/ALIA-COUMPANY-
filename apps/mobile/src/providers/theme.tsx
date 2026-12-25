import { heroColors, heroColorsNurse, roleColors, type ColorTokens, type Role } from '@ghayarly/tokens';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { usePreferences } from './preferences';

type Theme = { colors: ColorTokens; scheme: 'light' | 'dark'; role: Role; /** The app's scheme, also inside a dark wall. */ base: 'light' | 'dark' };
const Ctx = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const { themeMode } = usePreferences();
  const scheme: 'light' | 'dark' = themeMode === 'system' ? (system === 'dark' ? 'dark' : 'light') : themeMode;
  const value = useMemo<Theme>(() => ({ scheme, base: scheme, role: 'patient', colors: roleColors.patient[scheme] }), [scheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Everything inside belongs to one kind of user: doctors work in navy, nurses in emerald, patients on limestone. */
export function RoleTheme({ role, children }: { role: Role; children: ReactNode }) {
  const { base } = useTheme();
  const value = useMemo<Theme>(() => ({ scheme: base, base, role, colors: roleColors[role][base] }), [base, role]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Everything inside is drawn for a dark wall or card, whatever the app's theme (Wall, Card tone="hero"). */
export function HeroTheme({ children }: { children: ReactNode }) {
  const { base, role } = useTheme();
  const value = useMemo<Theme>(() => ({ scheme: 'dark', base, role, colors: role === 'nurse' ? heroColorsNurse : heroColors }), [base, role]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): Theme {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used within ThemeProvider');
  return v;
}
