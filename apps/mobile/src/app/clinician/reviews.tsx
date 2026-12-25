import type { MyProviderReview, ReviewFilter } from '@ghayarly/shared';
import { REVIEW_REPORT_REASONS } from '@ghayarly/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { ReviewItem, ReviewSummary } from '@/features/reviews/ReviewList';
import { api, errorKey } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { Badge, Button, EmptyState, ErrorState, Header, ListRow, LoadingScreen, Notice, Rows, Screen, Segmented, Sheet, Text, useToast } from '@/ui';

/** What patients said about this doctor or nurse, good and bad, and a way to report a review that breaks the rules. */
export default function ClinicianReviews() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [reporting, setReporting] = useState<MyProviderReview | null>(null);
  const q = useInfiniteQuery({
    queryKey: ['my-reviews', 'list', filter],
    queryFn: ({ pageParam }) => api.provider.reviews({ filter, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
  const report = useMutation({
    mutationFn: (v: { id: string; reason: (typeof REVIEW_REPORT_REASONS)[number] }) => api.provider.reportReview(v.id, v.reason),
    onSuccess: () => {
      setReporting(null);
      toast(t('reviews.reportSent'));
      void qc.invalidateQueries({ queryKey: ['my-reviews'] });
    },
    onError: (e) => toast(t(errorKey(e))),
  });
  const summary = q.data?.pages[0]?.summary;
  const list = q.data?.pages.flatMap((p) => p.reviews) ?? [];

  return (
    <Screen testID="reviews-screen" header={<Header back title={t('reviews.title')} />} refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {q.isPending ? (
        <LoadingScreen />
      ) : q.error ? (
        <ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} />
      ) : !summary?.count ? (
        <EmptyState icon="message-circle" title={t('reviews.none')} body={t('reviews.noneBody')} testID="reviews-empty" />
      ) : (
        <>
          <ReviewSummary summary={summary} />
          {list.some((r) => r.isDemo) ? <Notice tone="demo" body={t('reviews.demoNotice')} /> : null}
          <Segmented
            testID="reviews-filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t('reviews.all') },
              { value: 'positive', label: t('reviews.positive') },
              { value: 'negative', label: t('reviews.negative') },
            ]}
          />
          {list.length ? (
            <Rows testID="reviews-list">
              {list.map((r) => (
                <ReviewItem
                  key={r.id}
                  review={r}
                  footer={
                    r.report ? (
                      <Badge label={t(r.report.state === 'KEPT' ? 'reviews.reportKept' : 'reviews.reportWaiting')} tone="neutral" />
                    ) : r.canReport ? (
                      <Button testID={`report-${r.id}`} label={t('reviews.report')} variant="ghost" size="sm" fullWidth={false} icon="flag" onPress={() => setReporting(r)} />
                    ) : null
                  }
                />
              ))}
            </Rows>
          ) : (
            <Text variant="body" color="textTertiary" align="center">{t('reviews.noneFilter')}</Text>
          )}
          {q.hasNextPage ? <Button label={t('reviews.more')} variant="secondary" loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} /> : null}
          <Text variant="footnote" color="textTertiary">{t('reviews.privacy')}</Text>
        </>
      )}
      <Sheet visible={Boolean(reporting)} onClose={() => setReporting(null)} title={t('reviews.reportTitle')} testID="report-sheet">
        <Text variant="callout" color="textSecondary">{t('reviews.reportBody')}</Text>
        <View>
          <Rows>
            {REVIEW_REPORT_REASONS.map((reason) => (
              <ListRow key={reason} testID={`report-reason-${reason}`} title={t(`reviews.reason_${reason}`)} onPress={() => reporting && !report.isPending && report.mutate({ id: reporting.id, reason })} />
            ))}
          </Rows>
        </View>
      </Sheet>
    </Screen>
  );
}
