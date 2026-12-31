import { gauze } from '@ghayarly/tokens';
import { useEffect, useState } from 'react';
import { Text as RNText, type StyleProp, type TextStyle } from 'react-native';
import { Text, useMotionOn } from '@/ui';

/**
 * A sentence that writes itself, letter after letter, with the newest letter still in the orange of the thread.
 * The whole sentence is there from the start (its place, and its words for a screen reader); what is not written yet is
 * only transparent, so nothing moves while it is written and Arabic letters keep joining.
 * `erase`: the sentence that was there goes back, last letter first.
 */
export function WrittenWords({ text, ms, delay = 0, erase, style }: { text: string; ms: number; delay?: number; erase?: boolean; style?: StyleProp<TextStyle> }) {
  const on = useMotionOn();
  const letters = [...text];
  const total = letters.length;
  const [n, setN] = useState(on && !erase ? 0 : total);
  useEffect(() => {
    if (!on) return setN(erase ? 0 : total);
    setN(erase ? total : 0);
    const start = Date.now() + delay;
    const timer = setInterval(() => {
      const k = Math.min(total, Math.max(0, Math.ceil(((Date.now() - start) / ms) * total)));
      setN(erase ? total - k : k);
      if (k >= total) clearInterval(timer);
    }, 24);
    return () => clearInterval(timer);
  }, [text, total, ms, delay, erase, on]);
  const done = n >= total && !erase;
  return (
    <Text variant="display" accessibilityRole="header" accessibilityLabel={text.replace(/\n/g, ' ')} maxFontSizeMultiplier={1.1} style={style}>
      {done ? (
        text
      ) : (
        <>
          {letters.slice(0, Math.max(0, n - 1)).join('')}
          <RNText style={{ color: gauze.face }}>{letters[n - 1] ?? ''}</RNText>
          <RNText style={{ color: 'transparent' }}>{letters.slice(n).join('')}</RNText>
        </>
      )}
    </Text>
  );
}
