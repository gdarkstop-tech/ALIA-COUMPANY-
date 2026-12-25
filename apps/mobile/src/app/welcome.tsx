import { layout, spacing } from '@ghayarly/tokens';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LanguageToggle } from '@/features/auth/LanguageToggle';
import { useOnline } from '@/lib/network';
import { useI18n } from '@/providers/i18n';
import { HeroTheme, useTheme } from '@/providers/theme';
import { Button, Lockup, Text } from '@/ui';

/** Welcome: the name, one sentence about what the app does, and two ways in. Always on deep navy, in either theme. */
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

function WelcomeContent() {
  const router = useRouter();
  const { t } = useI18n();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView testID="welcome-screen" style={{ flex: 1, backgroundColor: colors.heroBackground }} contentContainerStyle={{ flexGrow: 1 }} bounces={false}>
      <View style={{ flex: 1, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: layout.screenPadding, paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <LanguageToggle />
        </View>
        <Animated.View entering={FadeInDown.duration(500)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing['4xl'] }}>
          <Lockup inverse />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(150).duration(450)} style={{ gap: spacing.sm, marginBottom: spacing['3xl'] }}>
          <Text variant="display">{t('auth.welcomeTitle')}</Text>
          <Text variant="body" color="textSecondary">{t('auth.welcomeBody')}</Text>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(300).duration(450)} style={{ gap: spacing.md }}>
          <Button testID="welcome-get-started" variant="accent" label={t('auth.getStarted')} onPress={() => router.push('/sign-up')} />
          <Button testID="welcome-sign-in" label={t('auth.haveAccount')} variant="secondary" onPress={() => router.push('/sign-in')} />
        </Animated.View>
      </View>
    </ScrollView>
  );
}
