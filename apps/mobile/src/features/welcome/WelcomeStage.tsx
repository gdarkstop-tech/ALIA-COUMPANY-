import { heroColors, layout, spacing } from '@ghayarly/tokens';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline } from '@/lib/network';
import { useI18n } from '@/providers/i18n';
import { HeroTheme } from '@/providers/theme';
import { Text } from '@/ui';
import { letterHeight, WelcomeLetter } from './WelcomeLetter';

/** Heights kept free around the letter: the bar above it, and the button and the link under it. */
const BAR = 64;
const ACTIONS = 120;

/**
 * The navy page with the letter, in either theme. The opening and Welcome are the same page, so nothing moves when one
 * becomes the other: with `words` the sentence stands where the hand was, and `bar` and `actions` appear.
 */
export function WelcomeStage({ words, laid, bar, actions, testID }: { words: boolean; laid: boolean; bar?: ReactNode; actions?: ReactNode; testID?: string }) {
  const online = useOnline();
  const focused = useIsFocused();
  const { t, locale } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const column = Math.min(width, 440);
  // The letter takes the room that is left, so the buttons stay in view. Below 200 (a phone on its side) the page scrolls.
  const room = height - insets.top - insets.bottom - BAR - ACTIONS - spacing.xl * 2;
  const w = Math.min(column, Math.max(200, (room / letterHeight(locale, 390)) * 390));
  const s = w / 390;
  return (
    <HeroTheme>
      {/* White status bar icons only over the navy: not on the screens opened from here (Welcome stays mounted under
          them), and not over the light offline banner. */}
      {focused && online ? <StatusBar style="light" /> : null}
      <ScrollView testID={testID} bounces={false} style={{ flex: 1, backgroundColor: heroColors.background }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 440, paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }}>
          <View style={{ height: BAR, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: layout.screenPadding }}>{bar}</View>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View>
              <WelcomeLetter locale={locale} width={w} hand={!words} laid={laid} />
              {words ? (
                <Animated.View key={locale} entering={reduced ? undefined : FadeIn.delay(280).duration(450)} style={{ position: 'absolute', top: (locale === 'ar' ? 392 : 306) * s, start: (locale === 'ar' ? 38 : 144) * s }}>
                  <Text variant="display" accessibilityRole="header" maxFontSizeMultiplier={1.1} style={locale === 'ar' ? { fontSize: 42 * s, lineHeight: 61 * s } : { fontSize: 28 * s, lineHeight: 41 * s }}>{t('auth.welcomeTitle')}</Text>
                </Animated.View>
              ) : null}
            </View>
          </View>
          <View style={{ minHeight: ACTIONS, justifyContent: 'flex-end', paddingHorizontal: layout.screenPadding, gap: spacing.sm }}>{actions}</View>
        </View>
      </ScrollView>
    </HeroTheme>
  );
}
