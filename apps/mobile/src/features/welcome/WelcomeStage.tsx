import { heroColors, layout, spacing } from '@ghayarly/tokens';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { createTranslator, direction, type Locale } from '@ghayarly/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline } from '@/lib/network';
import { useI18n } from '@/providers/i18n';
import { HeroTheme } from '@/providers/theme';
import { letterHeight, TURN_MS, WelcomeLetter } from './WelcomeLetter';
import { WrittenWords } from './WrittenWords';

/** Heights kept free around the letter: the bar above it, and the button and the link under it. */
const BAR = 64;
const ACTIONS = 120;

/** The old sentence is taken back while the letter begins to turn; the new one is written once the strips have left its place. */
const ERASE_MS = 340;
const WRITE_AFTER = 620;

/** Where the sentence stands in each letter: under the head of غ, inside the bowl of D. */
function Sentence({ locale, scale: s, erase, delay = 0 }: { locale: Locale; scale: number; erase?: boolean; delay?: number }) {
  const ar = locale === 'ar';
  return (
    <View
      aria-hidden={erase}
      importantForAccessibility={erase ? 'no-hide-descendants' : 'auto'}
      pointerEvents={erase ? 'none' : 'auto'}
      style={{ position: 'absolute', top: (ar ? 392 : 306) * s, [ar ? 'right' : 'left']: (ar ? 38 : 144) * s }}
    >
      <WrittenWords
        text={createTranslator(locale)('auth.welcomeTitle')}
        ms={erase ? ERASE_MS : TURN_MS}
        delay={delay}
        erase={erase}
        style={[ar ? { fontSize: 42 * s, lineHeight: 61 * s } : { fontSize: 28 * s, lineHeight: 41 * s }, { textAlign: ar ? 'right' : 'left', writingDirection: ar ? 'rtl' : 'ltr' }]}
      />
    </View>
  );
}

/**
 * The navy page with the letter, in either theme. The opening and Welcome are the same page, so nothing moves when one
 * becomes the other: with `words` the sentence stands where the hand was, and `bar` and `actions` appear.
 */
export function WelcomeStage({ words, laid, bar, actions, testID }: { words: boolean; laid: boolean; bar?: ReactNode; actions?: ReactNode; testID?: string }) {
  const online = useOnline();
  const focused = useIsFocused();
  const { locale } = useI18n();
  const [last, setLast] = useState<{ shown: Locale; old: Locale | null }>({ shown: locale, old: null });
  if (last.shown !== locale) setLast({ shown: locale, old: last.shown });
  useEffect(() => {
    if (!last.old) return;
    const timer = setTimeout(() => setLast((l) => ({ ...l, old: null })), ERASE_MS + 40);
    return () => clearTimeout(timer);
  }, [last.old]);
  const [first] = useState(locale);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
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
            <View style={{ direction: direction(locale) }}>
              <WelcomeLetter locale={locale} width={w} hand={!words} laid={laid} />
              {words ? (
                <>
                  {last.old ? <Sentence key={`${last.old}-old`} locale={last.old} scale={s} erase /> : null}
                  <Sentence key={locale} locale={locale} scale={s} delay={locale === first && !last.old ? 200 : WRITE_AFTER} />
                </>
              ) : null}
            </View>
          </View>
          <View style={{ minHeight: ACTIONS, justifyContent: 'flex-end', paddingHorizontal: layout.screenPadding, gap: spacing.sm }}>{actions}</View>
        </View>
      </ScrollView>
    </HeroTheme>
  );
}
