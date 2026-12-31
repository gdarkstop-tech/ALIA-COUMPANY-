import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { LanguageToggle } from '@/features/auth/LanguageToggle';
import { beginOpening, LAID_MS, WORDS_MS } from '@/features/welcome/opening';
import { TURN_MS } from '@/features/welcome/WelcomeLetter';
import { WelcomeStage } from '@/features/welcome/WelcomeStage';
import { useI18n } from '@/providers/i18n';
import { Button, Wordmark } from '@/ui';

/**
 * Welcome: when the app has just been opened the letter holds the dressed hand for a moment; then the hand makes room for
 * one sentence and two ways in. Coming back here later shows the sentence at once.
 */
export default function Welcome() {
  const router = useRouter();
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const [age] = useState(beginOpening);
  const [words, setWords] = useState(age >= WORDS_MS);
  useEffect(() => {
    if (words) return;
    const timer = setTimeout(() => setWords(true), WORDS_MS - age);
    return () => clearTimeout(timer);
  }, [words, age]);
  const entering = reduced || age >= WORDS_MS ? undefined : FadeIn.delay(200).duration(400);
  return (
    <WelcomeStage
      testID="welcome-screen"
      words={words}
      laid={age >= LAID_MS}
      bar={
        words ? (
          <Animated.View entering={entering} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Wordmark width={92} inverse />
            <LanguageToggle hold={TURN_MS + 600} />
          </Animated.View>
        ) : null
      }
      actions={
        words ? (
          <>
            <Button testID="welcome-get-started" variant="accent" label={t('auth.getStarted')} onPress={() => router.push('/sign-up')} unroll />
            <Button testID="welcome-sign-in" variant="plain" size="md" label={t('auth.haveAccount')} onPress={() => router.push('/sign-in')} />
          </>
        ) : null
      }
    />
  );
}
