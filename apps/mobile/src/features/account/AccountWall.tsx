import type { MeResponse } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { api, ApiError, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { activeExperience } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Icon, ListRow, Notice, Portrait, PressableScale, Rows, Sheet, Text, useToast } from '@/ui';
import { canPickPhoto, pickPhoto } from './photo';

/** Who is signed in, on the wall of their work, beside their photo. Pressing the photo changes it. */
export function AccountWall({ me }: { me: MeResponse | undefined }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const name = me?.profile.displayName ?? '';
  const role = activeExperience(me);
  const contact = me?.user.email.endsWith('.invalid') ? me.user.phoneNumber : me?.user.email;
  const verified = me?.user.emailVerified;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: spacing.xl, minHeight: 176 }}>
      <View style={{ flex: 1, paddingBottom: spacing.xxl, gap: spacing.xs }}>
        <Text variant="footnote" color="textSecondary" accessibilityRole="header">{t('me.title')}</Text>
        <Text variant="title1" testID="account-name">{name}</Text>
        {role ? <Text variant="callout" color="textSecondary">{t(`roles.${role}`)}</Text> : null}
        <Text variant="footnote" color="textSecondary">{contact}</Text>
        {me && !verified ? <Text variant="caption" color="warning">{t('me.emailNotVerified')}</Text> : null}
      </View>
      <PressableScale testID="edit-photo" accessibilityRole="button" accessibilityLabel={`${t('me.photo')}. ${t(me?.profile.photoId ? 'me.photoChange' : 'me.photoAdd')}`} onPress={() => setOpen(true)} style={{ paddingHorizontal: 8 }}>
        <Portrait name={name || '?'} photoId={me?.profile.photoId} width={108} height={146} />
        <PhotoMark />
      </PressableScale>
      <PhotoSheet me={me} visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

/** Says that the picture can be changed. It sits on the frame, in the page's own paper. */
function PhotoMark() {
  const { colors } = useTheme();
  return (
    <View style={{ position: 'absolute', bottom: 44, end: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="camera" size={18} color="text" />
    </View>
  );
}

/** Adds, changes or removes the picture. A doctor or a nurse can only change it: patients always see who comes (ADR 0034). */
export function PhotoSheet({ me, visible, onClose }: { me: MeResponse | undefined; visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const done = async (message: 'me.photoSaved' | 'me.photoRemoved') => {
    // The picture also stands on the home screen and in the clinician's public page.
    await qc.invalidateQueries();
    toast(t(message));
    setError(null);
    onClose();
  };
  const failed = (e: unknown) => setError(e instanceof ApiError ? t(errorKey(e)) : t('me.photoInvalid'));
  const save = useMutation({
    mutationFn: async () => {
      const imageBase64 = await pickPhoto();
      if (imageBase64) await api.me.setPhoto({ imageBase64 });
      return Boolean(imageBase64);
    },
    onSuccess: (saved) => (saved ? done('me.photoSaved') : undefined),
    onError: failed,
  });
  const remove = useMutation({ mutationFn: () => api.me.removePhoto(), onSuccess: () => done('me.photoRemoved'), onError: failed });
  const busy = save.isPending || remove.isPending;
  const role = activeExperience(me);
  const clinician = role === 'DOCTOR' || role === 'NURSE';
  return (
    <Sheet visible={visible} onClose={onClose} title={t('me.photo')} testID="photo-sheet">
      <Text variant="callout" color="textSecondary">{t(clinician ? 'me.photoHintProvider' : 'me.photoHintPatient')}</Text>
      {error ? <Notice tone="danger" body={error} testID="photo-error" /> : null}
      {canPickPhoto() ? (
        <Rows>
          <ListRow testID="photo-pick" icon="image" title={t(me?.profile.photoId ? 'me.photoChange' : 'me.photoAdd')} onPress={() => !busy && save.mutate()} />
          {me?.profile.photoId && !clinician ? <ListRow testID="photo-remove" icon="trash-2" danger title={t('me.photoRemove')} onPress={() => !busy && remove.mutate()} chevron={false} /> : null}
        </Rows>
      ) : (
        <Notice tone="info" body={t('me.photoUnavailable')} />
      )}
    </Sheet>
  );
}
