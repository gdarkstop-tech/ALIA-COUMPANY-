import { createTranslator, direction, isRTL as rtl, pick, type Locale, type TranslationKey, type TranslationParams } from '@ghayarly/i18n';
import { reloadAppAsync } from 'expo';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { DevSettings, I18nManager, Platform } from 'react-native';
import { usePreferences } from './preferences';

type I18n = {
  locale: Locale;
  isRTL: boolean;
  dir: 'rtl' | 'ltr';
  t: (key: TranslationKey, params?: TranslationParams) => string;
  /** Localized field from a bilingual record, e.g. pickL(provider, 'displayName'). */
  pickL: (obj: Record<string, unknown>, base: string) => string;
  /** `hold`: on a phone the app starts again to turn its layout around; it waits this long, for a movement to end. */
  setLocale: (l: Locale, hold?: number) => void;
};

const Ctx = createContext<I18n | null>(null);

async function reloadForDirection() {
  try {
    await reloadAppAsync('Layout direction changed');
  } catch {
    if (__DEV__) DevSettings.reload();
  }
}

/**
 * Arabic (RTL) is the default. On web, direction follows the <html dir> attribute. On native,
 * React Native requires I18nManager.forceRTL + an app reload for layout direction to change.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const { locale, setLocale: persistLocale, ready } = usePreferences();
  const wait = useRef(0);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document !== 'undefined') {
        document.documentElement.dir = direction(locale);
        document.documentElement.lang = locale;
      }
      return;
    }
    if (!ready) return;
    const wantRTL = rtl(locale);
    if (I18nManager.isRTL !== wantRTL) {
      I18nManager.allowRTL(wantRTL);
      I18nManager.forceRTL(wantRTL);
      const timer = setTimeout(() => void reloadForDirection(), wait.current);
      return () => clearTimeout(timer);
    }
  }, [locale, ready]);

  const setLocale = useCallback((l: Locale, hold = 0) => {
    wait.current = hold;
    persistLocale(l);
  }, [persistLocale]);

  const value = useMemo<I18n>(() => {
    const t = createTranslator(locale);
    return { locale, isRTL: rtl(locale), dir: direction(locale), t, pickL: (obj, base) => pick(obj, base, locale), setLocale };
  }, [locale, setLocale]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n must be used within I18nProvider');
  return v;
}
