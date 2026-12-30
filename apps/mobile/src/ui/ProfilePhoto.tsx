import type { ImageStyle, StyleProp } from 'react-native';
import { SessionImage } from './SessionImage';

/** A profile photo. The id changes with every new photo, so an old picture is never shown from a cache. */
export function ProfilePhoto({ photoId, width, height, style }: { photoId: string; width: number; height: number; style?: StyleProp<ImageStyle> }) {
  return <SessionImage path={`/v1/profile-photos/${photoId}`} style={[{ width, height }, style]} />;
}
