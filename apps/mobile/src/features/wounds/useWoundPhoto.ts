import type { WoundCaseDetail } from '@ghayarly/shared';
import { useMutation } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useToast } from '@/ui';
import { useInvalidateWounds } from './hooks';
import { pickWoundPhoto } from './pick';

/** Where a photo of a wound is measured, on the person's own side of the app. */
export const scanPage = (wound: Pick<WoundCaseDetail, 'id' | 'access'>, imageId: string) => `${wound.access.asClinician ? '/clinician/wound' : '/patient/wounds'}/scan?wound=${wound.id}&image=${imageId}` as Href;

/** Takes or chooses one photo of a wound, keeps it, and goes straight on to measuring it. The way back leads to where it was taken. */
export function useWoundPhoto(onKept?: (wound: WoundCaseDetail, measuring: boolean) => void) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const invalidate = useInvalidateWounds();
  const [pickError, setPickError] = useState<string | null>(null);
  const upload = useMutation({
    /** `known`: the photos already there, when the page has them. */
    mutationFn: async ({ source, woundId, known }: { source: 'camera' | 'library'; woundId: string; known?: string[] }) => {
      const r = await pickWoundPhoto(source);
      if (!r) return null;
      if (!r.ok) {
        setPickError(t(r.reason === 'unavailable' ? 'wounds.photoUnavailable' : r.reason === 'tooLarge' ? 'wounds.error_IMAGE_TOO_LARGE' : r.reason === 'unsupported' ? 'wounds.error_IMAGE_TYPE_INVALID' : 'wounds.error_IMAGE_UNREADABLE'));
        return null;
      }
      setPickError(null);
      const before = new Set(known ?? (await api.wounds.get(woundId)).images.map((i) => i.id));
      const wound = await api.wounds.upload(woundId, { contentType: r.photo.contentType, dataBase64: r.photo.base64, ...(r.photo.capturedAt ? { capturedAt: r.photo.capturedAt } : {}) });
      return { wound, fresh: wound.images.find((i) => !before.has(i.id)) };
    },
    onSuccess: async (kept) => {
      if (!kept) return;
      await invalidate();
      const tips = kept.fresh?.quality.warnings.map((w) => t(`wounds.warning_${w}`)) ?? [];
      toast(tips.length ? t('wounds.photoTips', { tips: tips.join(locale === 'ar' ? '، ' : ', ') }) : t('wounds.photoSaved'));
      const measuring = Boolean(kept.wound.scanAvailable && kept.fresh);
      onKept?.(kept.wound, measuring);
      if (measuring) router.push(scanPage(kept.wound, kept.fresh!.id));
    },
  });
  return { upload, pickError, busy: upload.isPending ? upload.variables.source : null };
}
