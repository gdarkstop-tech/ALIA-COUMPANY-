import { useEffect, useState } from 'react';
import { Image, Platform, type ImageStyle, type StyleProp } from 'react-native';
import { authClient } from '@/lib/auth-client';
import { API_URL } from '@/lib/config';

/**
 * A profile photo, readable only with a session: the browser sends its cookie by itself, phones attach the stored
 * one. The id changes with every new photo, so an old picture is never shown from a cache.
 */
export function ProfilePhoto({ photoId, width, height, style }: { photoId: string; width: number; height: number; style?: StyleProp<ImageStyle> }) {
  const uri = `${API_URL}/v1/profile-photos/${photoId}`;
  const [cookie, setCookie] = useState<string | null>(Platform.OS === 'web' ? '' : null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let live = true;
    void Promise.resolve(authClient.getCookie()).then((c) => live && setCookie(c ?? ''));
    return () => {
      live = false;
    };
  }, []);
  if (cookie === null) return null;
  return <Image accessible={false} source={cookie ? { uri, headers: { cookie } } : { uri }} resizeMode="cover" style={[{ width, height }, style]} />;
}
