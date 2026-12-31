import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { Text } from './Text';

const STEP = /^([\d٠-٩]+)[.)-]\s+/;
const POINT = /^[•-]\s+/;

/**
 * A text written with "1. …" or "• …" lines, set as steps and points: the number stands apart, so a person with a
 * dressing in one hand finds their place again.
 */
export function TextLines({ text, testID }: { text: string; testID?: string }) {
  return (
    <View testID={testID} style={{ gap: spacing.md }}>
      {text.split('\n').map((line) => line.trim()).filter(Boolean).map((line, i) => {
        const step = STEP.exec(line);
        const point = step ? null : POINT.exec(line);
        if (!step && !point) return <Text key={i} variant="callout" color="textSecondary">{line}</Text>;
        return (
          <View key={i} style={{ flexDirection: 'row', gap: spacing.md }}>
            <Text variant="callout" weight="semibold" color={step ? 'accentText' : 'textTertiary'} style={{ minWidth: step ? 18 : 10 }}>{step ? step[1] : '•'}</Text>
            <Text variant="callout" color="textSecondary" style={{ flex: 1 }}>{line.slice((step ?? point)![0].length)}</Text>
          </View>
        );
      })}
    </View>
  );
}
