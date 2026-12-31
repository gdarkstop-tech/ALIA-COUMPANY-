import type { WoundCase } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { Button, Chip, Icon, Notice, Sheet, Text, useSystemStatus } from '@/ui';
import { woundErrorKey } from '../hooks';
import { cameraAvailable, woundPhotosAvailable } from '../pick';
import { useWoundPhoto } from '../useWoundPhoto';

/** Which wound, then the photo. Measuring starts by itself. */
export function ScanSheet({ wounds, visible, onClose, onNew }: { wounds: WoundCase[]; visible: boolean; onClose: () => void; onNew: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const demo = useSystemStatus().data?.demoMode;
  const [picked, setPicked] = useState<string | null>(null);
  // One wound needs no question.
  const wound = wounds.find((w) => w.id === picked) ?? (wounds.length === 1 ? wounds[0] : undefined);
  const { upload, pickError, busy } = useWoundPhoto((kept, measuring) => {
    onClose();
    if (!measuring) router.push(`/patient/wounds/${kept.id}` as Href);
  });
  const take = (source: 'camera' | 'library') => wound && upload.mutate({ source, woundId: wound.id });
  return (
    <Sheet visible={visible} onClose={onClose} title={t('scan.which')} testID="scan-sheet">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {wounds.map((w, i) => <Chip key={w.id} testID={`scan-wound-${i}`} label={w.label} selected={w.id === wound?.id} onPress={() => setPicked(w.id)} />)}
        <Chip testID="scan-wound-new" label={t('scan.another')} icon="plus" onPress={onNew} />
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
        <Icon name="ruler" color="primary" size={18} />
        <Text variant="footnote" color="textSecondary" style={{ flex: 1 }}>{t('scan.addCoin')}</Text>
      </View>
      {demo ? <Text variant="footnote" color="textSecondary">{t('scan.testPhoto')}</Text> : null}
      {pickError ? <Notice tone="danger" body={pickError} /> : null}
      {upload.error ? <Notice tone="danger" testID="scan-upload-error" body={t(woundErrorKey(upload.error))} /> : null}
      {woundPhotosAvailable() ? (
        <>
          {cameraAvailable() ? <Button testID="scan-take-photo" label={t('wounds.takePhoto')} icon="camera" disabled={!wound} loading={busy === 'camera'} onPress={() => take('camera')} /> : null}
          <Button testID="scan-choose-photo" label={t('wounds.choosePhoto')} icon="image" variant={cameraAvailable() ? 'secondary' : 'primary'} disabled={!wound} loading={busy === 'library'} onPress={() => take('library')} />
        </>
      ) : (
        <Notice tone="info" body={t('wounds.photoUnavailable')} />
      )}
    </Sheet>
  );
}
