import { padColors } from '@ghayarly/tokens';
import { View } from 'react-native';
import { initials } from '@/lib/format';
import { useTheme } from '@/providers/theme';
import { DECORATIVE } from './brand/svg';
import { StemClip } from './brand/Gauze';
import { ProfilePhoto } from './ProfilePhoto';
import { Text } from './Text';

/** A person in a small row: their photo or initials in the stem of a letter. Doctors and nurses get a `Portrait` where there is room. */
export function Avatar({ name, size = 44, photoId }: { name: string; size?: number; photoId?: string | null }) {
  const { base } = useTheme();
  const { portrait: bg, ink: fg } = padColors[base];
  return (
    <View {...DECORATIVE}>
      <StemClip width={size} height={size * 1.12} cut={size * 0.17} foot={size * 0.22} back={bg}>
        {photoId ? (
          <ProfilePhoto photoId={photoId} width={size} height={size * 1.12} />
        ) : (
          <Text variant="title3" align="center" maxFontSizeMultiplier={1} style={{ color: fg, fontSize: size * 0.4, lineHeight: size * 0.62, marginTop: size * 0.1 }}>
            {initials(name).toUpperCase()}
          </Text>
        )}
      </StemClip>
    </View>
  );
}
