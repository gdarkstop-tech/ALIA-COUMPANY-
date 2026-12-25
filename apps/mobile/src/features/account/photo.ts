import Constants from 'expo-constants';

/** A cropped square picture as base64 JPEG or PNG; null when the person closed the picker. */
export type PickedPhoto = string | null;

type Picker = typeof import('expo-image-picker');

/** The picker is linked only into builds that ship wound photos (ADR 0015); elsewhere the photo is added from a browser. */
function load(): Picker | null {
  if (!Constants.expoConfig?.extra?.woundPhotosEnabled) return null;
  try {
    return require('expo-image-picker') as Picker;
  } catch {
    return null;
  }
}

export const canPickPhoto = () => load() !== null;

/** The system's photo picker with its own crop screen. It needs no permission to the photo library. */
export async function pickPhoto(): Promise<PickedPhoto> {
  const picker = load();
  if (!picker) throw new Error('PHOTO_UNAVAILABLE');
  const res = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8, base64: true, exif: false });
  if (res.canceled) return null;
  const base64 = res.assets[0]?.base64;
  if (!base64) throw new Error('PHOTO_INVALID');
  return base64;
}
