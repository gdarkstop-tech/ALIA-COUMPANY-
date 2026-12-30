import { radii, spacing } from '@ghayarly/tokens';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { cameraAvailable, pickWoundPhoto, woundPhotosAvailable, type PickedPhoto } from '@/features/wounds/pick';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Icon, ListRow, PressableScale, Rows, SessionImage, Sheet, Text } from '@/ui';

const REASON = { denied: 'join.err_denied', unsupported: 'join.err_IMAGE_TYPE_INVALID', tooLarge: 'join.err_IMAGE_TOO_LARGE', readFailed: 'join.err_IMAGE_UNREADABLE', unavailable: 'join.browserOnly' } as const;
export const papersAvailable = woundPhotosAvailable;

/** One picture of a paper: the frame is the button. The picture is kept as it was taken: cropping is not offered. */
export function PictureSlot({ label, fileId, picked, onPick, locked, testID, ratio = 4 / 3 }: { label: string; fileId?: string; picked?: PickedPhoto; onPick: (p: PickedPhoto) => void; locked?: boolean; testID?: string; ratio?: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (source: 'camera' | 'library') => {
    setAsk(false);
    const r = await pickWoundPhoto(source, 1);
    if (!r) return;
    if (!r.ok) return setError(t(REASON[r.reason]));
    setError(null);
    onPick(r.photo);
  };
  const fill = { width: '100%', height: '100%' } as const;
  const has = Boolean(picked || fileId);
  const frame = (
    <View style={{ aspectRatio: ratio, borderRadius: radii.md, borderWidth: has ? 1 : 1.5, borderStyle: has ? 'solid' : 'dashed', borderColor: has ? colors.border : colors.borderControl, backgroundColor: colors.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: spacing.xs }}>
      {picked ? (
        <Image source={{ uri: `data:${picked.contentType};base64,${picked.base64}` }} resizeMode="contain" style={fill} accessible={false} />
      ) : fileId ? (
        <SessionImage path={`/v1/provider-files/${fileId}`} contain style={fill} />
      ) : (
        <>
          <Icon name="image-plus" size={28} color="primary" />
          <Text variant="footnote" weight="medium">{t('join.addPicture')}</Text>
        </>
      )}
    </View>
  );
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="footnote" weight="medium">{label}</Text>
      {locked || !papersAvailable() ? (
        frame
      ) : (
        <PressableScale testID={testID} accessibilityRole="button" accessibilityLabel={`${label}. ${t(has ? 'join.changePicture' : 'join.addPicture')}`} onPress={() => (cameraAvailable() ? setAsk(true) : void pick('library'))} scaleTo={0.99}>
          {frame}
        </PressableScale>
      )}
      {error ? <Text variant="caption" color="danger" accessibilityLiveRegion="polite">{error}</Text> : null}
      <Sheet visible={ask} onClose={() => setAsk(false)} title={label}>
        <Rows>
          <ListRow icon="camera" title={t('join.takePicture')} onPress={() => void pick('camera')} />
          <ListRow icon="image" title={t('join.choosePicture')} onPress={() => void pick('library')} />
        </Rows>
      </Sheet>
    </View>
  );
}
