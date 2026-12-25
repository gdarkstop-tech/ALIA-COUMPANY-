import { darkColors, gauzeColors, heroColors, lightColors, walls, type ColorTokens, type WallKind } from '@ghayarly/tokens';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { usePreferences } from './preferences';

type Theme = { colors: ColorTokens; scheme: 'light' | 'dark'; role: WallKind; /** The app's scheme, also inside a wall of another colour. */ base: 'light' | 'dark' };
const Ctx = createContext<Theme | null>(null);
const PAGE = { light: lightColors, dark: darkColors };

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const { themeMode } = usePreferences();
  const scheme: 'light' | 'dark' = themeMode === 'system' ? (system === 'dark' ? 'dark' : 'light') : themeMode;
  const value = useMemo<Theme>(() => ({ scheme, base: scheme, role: 'patient', colors: PAGE[scheme] }), [scheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Everything inside belongs to one kind of user, who has a wall of their own (navy, orange or ivory), or to the store. */
export function RoleTheme({ role, children }: { role: WallKind; children: ReactNode }) {
  const { base } = useTheme();
  const value = useMemo<Theme>(() => ({ scheme: base, base, role, colors: PAGE[base] }), [base, role]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Everything inside is drawn for dark navy, whatever the app's theme (welcome, Card tone="hero", an ad). */
export function HeroTheme({ children }: { children: ReactNode }) {
  const { base, role } = useTheme();
  const value = useMemo<Theme>(() => ({ scheme: 'dark', base, role, colors: heroColors }), [base, role]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Everything inside is drawn for the wall of the current role. */
export function WallTheme({ children }: { children: ReactNode }) {
  const { base, role } = useTheme();
  const { ink } = walls[role][base];
  const value = useMemo<Theme>(
    () => (ink === 'hero' ? { scheme: 'dark', base, role, colors: heroColors } : ink === 'gauze' ? { scheme: 'light', base, role, colors: gauzeColors } : { scheme: base, base, role, colors: PAGE[base] }),
    [base, role, ink],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): Theme {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used within ThemeProvider');
  return v;
}
