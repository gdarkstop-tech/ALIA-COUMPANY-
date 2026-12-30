import { useEffect, useState } from 'react';
import { Image, Platform, type ImageStyle, type StyleProp } from 'react-native';
import { authClient } from '@/lib/auth-client';
import { API_URL } from '@/lib/config';

/** A picture readable only with a session: the browser sends its cookie by itself, phones attach the stored one. */
export function SessionImage({ path, contain, label, style }: { path: string; contain?: boolean; label?: string; style: StyleProp<ImageStyle> }) {
  const uri = `${API_URL}${path}`;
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
  return <Image accessible={Boolean(label)} accessibilityLabel={label} source={cookie ? { uri, headers: { cookie } } : { uri }} resizeMode={contain ? 'contain' : 'cover'} style={style} />;
}
