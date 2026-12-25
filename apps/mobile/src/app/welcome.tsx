import { heroColors, layout, spacing } from '@ghayarly/tokens';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LanguageToggle } from '@/features/auth/LanguageToggle';
import { letterHeight, WelcomeLetter } from '@/features/welcome/WelcomeLetter';
import { useOnline } from '@/lib/network';
import { useI18n } from '@/providers/i18n';
import { HeroTheme } from '@/providers/theme';
import { Button, Text, Wordmark } from '@/ui';

/** Welcome: the first letter of the name in gauze, one sentence and two ways in. Always on deep navy, in either theme. */
export default function Welcome() {
  const online = useOnline();
  const focused = useIsFocused();
  return (
    <HeroTheme>
      {/* White status bar icons only over the navy: not on the screens opened from here (this one stays
          mounted under them), and not over the light offline banner. */}
      {focused && online ? <StatusBar style="light" /> : null}
      <WelcomeContent />
    </HeroTheme>
  );
}

/** Height of everything but the letter: the bar above it, the button and the link under it. */
const AROUND = 60 + 60 + 52 + spacing.xl * 2;

function WelcomeContent() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const column = Math.min(width, 440);
  // The letter takes the room that is left. On a very short screen it stops shrinking and the page scrolls.
  const room = height - insets.top - insets.bottom - AROUND;
  const w = Math.min(column, Math.max(300, (room / letterHeight(locale, 390)) * 390));
  const s = w / 390;
  return (
    <ScrollView testID="welcome-screen" bounces={false} style={{ flex: 1, backgroundColor: heroColors.background }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 440, paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }}>
        <View style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: layout.screenPadding }}>
          <Wordmark width={92} inverse />
          <LanguageToggle />
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View>
            <WelcomeLetter locale={locale} width={w} />
            <Animated.View key={locale} entering={reduced ? undefined : FadeIn.delay(850).duration(450)} style={{ position: 'absolute', top: (locale === 'ar' ? 384 : 306) * s, start: (locale === 'ar' ? 26 : 144) * s }}>
              <Text variant="display" accessibilityRole="header" maxFontSizeMultiplier={1.1} style={locale === 'ar' ? { fontSize: 35 * s, lineHeight: 51 * s } : { fontSize: 28 * s, lineHeight: 41 * s }}>{t('auth.welcomeTitle')}</Text>
            </Animated.View>
          </View>
        </View>
        <View style={{ paddingHorizontal: layout.screenPadding, gap: spacing.sm }}>
          <Button testID="welcome-get-started" variant="accent" label={t('auth.getStarted')} onPress={() => router.push('/sign-up')} unroll />
          <Button testID="welcome-sign-in" variant="ghost" size="md" label={t('auth.haveAccount')} onPress={() => router.push('/sign-in')} />
        </View>
      </View>
    </ScrollView>
  );
}
