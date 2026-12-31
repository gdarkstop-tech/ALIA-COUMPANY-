import { Alyamama_300Light, Alyamama_400Regular, Alyamama_500Medium, Alyamama_600SemiBold, useFonts } from '@expo-google-fonts/alyamama';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { skipOpening } from '@/features/welcome/opening';
import { ApiError, throttleDelayMs } from '@/lib/api';
import { installGlobalErrorHandler, reportError } from '@/lib/errorReporting';
import { installConnectionTracking, useOnline } from '@/lib/network';
import { I18nProvider, useI18n } from '@/providers/i18n';
import { PreferencesProvider, usePreferences } from '@/providers/preferences';
import { ThemeProvider, useTheme } from '@/providers/theme';
import { OfflineBanner, ToastProvider } from '@/ui';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
installGlobalErrorHandler();
installConnectionTracking();

/** Route-level error boundary (Expo Router): reports anonymously and offers a calm retry. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    reportError(error, { fatal: false });
  }, [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#F7F4EC' }} accessibilityRole="alert">
      <Text style={{ fontSize: 18, fontWeight: '600', color: '#17263C', textAlign: 'center' }}>Something went wrong · حدث خطأ ما</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()} style={{ minHeight: 48, paddingHorizontal: 24, borderRadius: 14, backgroundColor: '#C24E0C', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '600' }}>Try again · حاول مرة أخرى</Text>
      </Pressable>
    </View>
  );
}

/** "Reduce motion" on the phone counts for every animation; switching movement off in the app does the same. */
function MotionConfig() {
  const { motionOn } = usePreferences();
  return <ReducedMotionConfig mode={motionOn ? ReduceMotion.System : ReduceMotion.Always} />;
}

function Ready({ children, fontsLoaded }: { children: ReactNode; fontsLoaded: boolean }) {
  const { ready } = usePreferences();
  const isReady = ready && fontsLoaded;
  useEffect(() => {
    if (isReady) void SplashScreen.hideAsync().catch(() => undefined);
  }, [isReady]);
  return isReady ? <>{children}</> : null;
}

function Shell() {
  const { colors, scheme } = useTheme();
  // The offline banner already clears the status bar, so the screens below must not do it again.
  const online = useOnline();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);
  const { locale } = useI18n();
  const path = usePathname();
  useState(() => {
    if (path !== '/' && path !== '/welcome') skipOpening();
  });
  return (
    // `lang` tells the browser build which way "start" and "end" point; phones know it from the system.
    <View {...(Platform.OS === 'web' ? { lang: locale } : null)} style={{ flex: 1 }}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <OfflineBanner />
      <SafeAreaInsetsContext.Provider value={online ? insets : { ...insets, top: 0 }}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: 'fade_from_bottom' }}>
          {/* The opening and Welcome are one picture: no movement between them. */}
          <Stack.Screen name="index" options={{ animation: 'none' }} />
          <Stack.Screen name="welcome" options={{ animation: 'none' }} />
          <Stack.Screen name="patient" options={{ animation: 'fade' }} />
          <Stack.Screen name="clinician" options={{ animation: 'fade' }} />
        </Stack>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Alyamama_300Light, Alyamama_400Regular, Alyamama_500Medium, Alyamama_600SemiBold });
  const [queryClient] = useState(() => {
    // An account suspended or blocked mid-session: refresh /me so the gates show the restriction
    // screen (the API refuses everything else anyway).
    const onError = (error: unknown) => {
      if (error instanceof ApiError && (error.code === 'ACCOUNT_SUSPENDED' || error.code === 'ACCOUNT_BLOCKED')) void client.invalidateQueries({ queryKey: ['me'] });
    };
    const client: QueryClient = new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: {
        queries: {
          // A throttle (429) passes: reads wait for the server's Retry-After (with jitter) and retry
          // instead of showing an error. Writes are never replayed automatically. Other client
          // errors are final; server / network errors retry twice.
          // A read that already timed out is not repeated by itself: the person has waited long enough.
          retry: (count, error) => {
            if (!(error instanceof ApiError)) return count < 2;
            if (error.status === 429) return count < 4;
            return error.code !== 'TIMEOUT' && !(error.status > 0 && error.status < 500) && count < 2;
          },
          retryDelay: (count, error) => (error instanceof ApiError && error.status === 429 ? throttleDelayMs(error, count) : Math.min(1_000 * 2 ** count, 30_000)),
          staleTime: 15_000,
          // Without a connection, show the error and "try again" instead of loading forever…
          networkMode: 'always',
          refetchOnReconnect: true,
        },
        // …and never hold back a write to send it later without the person asking again.
        mutations: { networkMode: 'always' },
      },
    });
    return client;
  });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <PreferencesProvider>
            <MotionConfig />
            <Ready fontsLoaded={fontsLoaded || Boolean(fontError)}>
              <I18nProvider>
                <ThemeProvider>
                  <ToastProvider>
                    <Shell />
                  </ToastProvider>
                </ThemeProvider>
              </I18nProvider>
            </Ready>
          </PreferencesProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
