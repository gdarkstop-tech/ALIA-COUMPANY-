import type { Appointment } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { Button, Notice, PadPanel, Sheet, StarPicker, Stars, Text, TextField, useToast } from '@/ui';

/** After a completed visit: how was it? Pressing a star opens the sheet with it chosen. Only the person who booked sees this. */
export function VisitReview({ a }: { a: Appointment }) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(a.review?.rating ?? 0);
  const [comment, setComment] = useState(a.review?.comment ?? '');
  const settled = async (message: 'reviews.sent' | 'reviews.removed') => {
    setOpen(false);
    toast(t(message));
    await Promise.all([['appointment', a.id], ['appointments'], ['provider', a.provider.userId], ['provider-reviews', a.provider.userId], ['providers']].map((queryKey) => qc.invalidateQueries({ queryKey })));
  };
  const send = useMutation({ mutationFn: () => api.appointments.review(a.id, { rating, comment: comment.trim() || undefined }), onSuccess: () => settled('reviews.sent') });
  const remove = useMutation({
    mutationFn: () => api.appointments.removeReview(a.id),
    onSuccess: () => {
      setRating(0);
      setComment('');
      return settled('reviews.removed');
    },
  });
  if (!a.can.review && !a.review) return null;
  const error = send.error ?? remove.error;
  const start = (value: number) => {
    setRating(value);
    setOpen(true);
  };
  return (
    <PadPanel testID="visit-review">
      <View style={{ gap: spacing.md }}>
        <Text variant="title2" accessibilityRole="header">{t(a.review ? 'reviews.yours' : 'reviews.writeTitle')}</Text>
        {a.review ? (
          <>
            <Stars value={a.review.rating} size={20} alive />
            {a.review.comment ? <Text variant="body">{a.review.comment}</Text> : null}
            {a.review.status === 'HIDDEN' ? <Notice tone="warning" body={t('reviews.hidden')} /> : null}
            {a.can.review ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button testID="review-edit" label={t('reviews.edit')} variant="secondary" size="md" fullWidth={false} onPress={() => start(a.review!.rating)} />
                <Button testID="review-remove" label={t('reviews.remove')} variant="ghost" size="md" fullWidth={false} loading={remove.isPending} onPress={() => remove.mutate()} />
              </View>
            ) : null}
          </>
        ) : (
          <>
            <Text variant="callout" color="textSecondary">{t('reviews.writeBody')}</Text>
            <StarPicker value={0} onChange={start} />
          </>
        )}
        {remove.error ? <Notice tone="danger" body={t(errorKey(remove.error))} /> : null}
      </View>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t(a.review ? 'reviews.edit' : 'reviews.writeTitle')} testID="review-sheet">
        <StarPicker value={rating} onChange={setRating} />
        <TextField testID="review-comment" label={t('reviews.comment')} hint={t('reviews.commentHint')} value={comment} onChangeText={setComment} multiline maxLength={600} />
        {error ? <Notice tone="danger" body={t(errorKey(error))} /> : null}
        <Button testID="review-send" label={t('reviews.send')} disabled={!rating} loading={send.isPending} onPress={() => send.mutate()} />
      </Sheet>
    </PadPanel>
  );
}
