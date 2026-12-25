import type { ReviewFilter } from '@ghayarly/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { Button, ErrorState, Notice, Rows, Section, Segmented, Skeleton, Text } from '@/ui';
import { ReviewItem, ReviewSummary } from './ReviewList';

const FIRST = 3;

/** What patients said about a doctor or nurse, on their public page: the average, the three latest, then all of them. */
export function ProviderReviews({ userId }: { userId: string }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const q = useInfiniteQuery({
    queryKey: ['provider-reviews', userId, filter],
    queryFn: ({ pageParam }) => api.providers.reviews(userId, { filter, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    placeholderData: (prev) => prev,
  });
  const summary = q.data?.pages[0]?.summary;
  const reviews = q.data?.pages.flatMap((p) => p.reviews) ?? [];
  const shown = all ? reviews : reviews.slice(0, FIRST);
  const more = all ? q.hasNextPage : reviews.length > FIRST;
  return (
    <Section title={t('reviews.ofProvider')} testID="provider-reviews">
      {q.isPending ? (
        <Skeleton height={120} />
      ) : q.error ? (
        <ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} />
      ) : !summary?.count ? (
        <Text variant="callout" color="textTertiary" testID="provider-reviews-empty">{t('care.noReviewsYet')}</Text>
      ) : (
        <>
          <ReviewSummary summary={summary} />
          {reviews.some((r) => r.isDemo) ? <Notice tone="demo" body={t('reviews.demoNotice')} /> : null}
          {all ? (
            <Segmented
              testID="provider-reviews-filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('reviews.all') },
                { value: 'positive', label: t('reviews.positive') },
                { value: 'negative', label: t('reviews.negative') },
              ]}
            />
          ) : null}
          {shown.length ? (
            <Rows>
              {shown.map((r) => (
                <ReviewItem key={r.id} review={r} />
              ))}
            </Rows>
          ) : (
            <Text variant="body" color="textTertiary" align="center">{t('reviews.noneFilter')}</Text>
          )}
          {more ? <Button testID="provider-reviews-more" label={t('reviews.more')} variant="secondary" loading={q.isFetchingNextPage} onPress={() => (all ? void q.fetchNextPage() : setAll(true))} /> : null}
          <Text variant="footnote" color="textTertiary">{t('reviews.privacy')}</Text>
        </>
      )}
    </Section>
  );
}
