import { palette } from '@ghayarly/tokens';
import { View } from 'react-native';
import { initials } from '@/lib/format';
import { useTheme } from '@/providers/theme';
import { ProfilePhoto } from './ProfilePhoto';
import { Text } from './Text';

// Initials on limestone, sage or mist. All pairs ≥ 4.5:1. Never orange: that marks actions.
const TINTS = [
  [palette.stone[200], palette.brass[700]],
  [palette.navy[100], palette.navy[700]],
  [palette.emerald[100], palette.emerald[700]],
] as const;
const DARK_TINTS = [
  ['#2E2A22', palette.brass[300]],
  ['#1F2F42', palette.navy[200]],
  ['#1C332B', palette.emerald[200]],
] as const;

export function nameTint(name: string, dark: boolean): readonly [string, string] {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  const set = dark ? DARK_TINTS : TINTS;
  return set[Math.abs(h) % set.length]!;
}

/** A person in a list: their photo, or their initials. Doctors and nurses are shown in a `Niche` where there is room. */
export function Avatar({ name, size = 44, ring, photoId }: { name: string; size?: number; ring?: boolean; photoId?: string | null }) {
  const { scheme, colors } = useTheme();
  const [bg, fg] = nameTint(name, scheme === 'dark');
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.26), backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2 : 0, borderColor: ring ? colors.primary : 'transparent', overflow: 'hidden' }}
    >
      {photoId ? (
        <ProfilePhoto photoId={photoId} width={size} height={size} />
      ) : (
        <Text variant="title3" style={{ color: fg, fontSize: size * 0.36, lineHeight: size * 0.56 }}>
          {initials(name).toUpperCase()}
        </Text>
      )}
    </View>
  );
}
