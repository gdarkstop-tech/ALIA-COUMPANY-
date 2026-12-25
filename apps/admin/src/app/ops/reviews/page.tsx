'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { ErrorNotice, useCan } from '@/components/ai';
import { Icon } from '@/components/brand';
import { Empty, OpsPage, ReasonForm } from '@/components/ops';
import { useI18n, useToast } from '@/components/Providers';
import { formatDateTime } from '@/components/Shell';
import { api } from '@/lib/api';

const SHOW = ['reported', 'hidden', 'all'] as const;

/**
 * Reviews that clinicians reported (ADR 0028). A review is hidden only with a written reason; a low rating is not
 * one. The database refuses the decision to anyone who wrote or received the review.
 */
export default function OpsReviews() {
  const { t, locale } = useI18n();
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [show, setShow] = useState<(typeof SHOW)[number]>('reported');
  const [hiding, setHiding] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['ops-reviews', show], queryFn: () => api.ops.reviews(show) });
  const decide = useMutation({
    mutationFn: ({ id, ...body }: { id: string; hide: boolean; note?: string }) => api.ops.moderateReview(id, body),
    onSuccess: async () => {
      setHiding(null);
      toast(t('opsAdmin.saved'));
      await qc.invalidateQueries({ queryKey: ['ops-reviews'] });
    },
  });
  const rows = q.data?.reviews ?? [];
  const mayDecide = can('ops.manage');
  return (
    <OpsPage href="/ops/reviews">
      <p className="muted">{t('opsAdmin.reviewsNote')}</p>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label className="field" style={{ minWidth: 220 }}>
          <span>{t('opsAdmin.filterStatus')}</span>
          <select className="input" value={show} onChange={(e) => { setShow(e.target.value as typeof show); setHiding(null); }} data-testid="ops-reviews-show">
            {SHOW.map((s) => <option key={s} value={s}>{t(`opsAdmin.reviews_${s}`)}</option>)}
          </select>
        </label>
        {q.data ? <span className="muted" data-testid="ops-reviews-waiting">{t('opsAdmin.reviewsWaiting', { count: q.data.waiting })}</span> : null}
      </div>
      <ErrorNotice error={q.error ?? (hiding ? null : decide.error)} />
      <div className="card tight" style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label={t('opsAdmin.tab_reviews')} data-testid="ops-reviews">
        {q.isPending ? <div className="skeleton" style={{ height: 160 }} /> : null}
        {q.data && !rows.length ? <Empty /> : null}
        {rows.length ? (
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('opsAdmin.colProvider')}</th>
                <th scope="col">{t('opsAdmin.colReview')}</th>
                <th scope="col">{t('opsAdmin.colReport')}</th>
                <th scope="col">{t('opsAdmin.colStatus')}</th>
                <th scope="col">{t('opsAdmin.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr data-testid="ops-review-row">
                    <td>{locale === 'ar' ? r.providerNameAr : r.providerNameEn}</td>
                    <td style={{ minWidth: 260 }}>
                      <div className="row" style={{ gap: 4 }} role="img" aria-label={t('reviews.outOfFive', { value: r.rating })}>
                        <strong>{r.rating}</strong>
                        <Icon name="star" size={14} />
                      </div>
                      <div>{r.comment ?? <span className="subtle">{t('reviews.noComment')}</span>}</div>
                      <div className="subtle">{[r.authorName, formatDateTime(r.createdAt, locale)].join(locale === 'ar' ? '، ' : ' · ')}</div>
                      {r.isDemo ? <span className="badge tone-demo">{t('reviews.demo')}</span> : null}
                    </td>
                    <td>{r.report ? <><div>{t(`reviews.reason_${r.report.reason}`)}</div><div className="subtle">{formatDateTime(r.report.at, locale)}</div></> : '—'}</td>
                    <td>
                      <span className={`badge tone-${r.status === 'HIDDEN' ? 'neutral' : 'success'}`}>{t(`opsAdmin.review_${r.status}`)}</span>
                      {r.moderationNote ? <div className="subtle">{r.moderationNote}</div> : null}
                    </td>
                    <td>
                      {mayDecide ? (
                        <div className="row" style={{ gap: 6 }}>
                          {r.status === 'HIDDEN' ? (
                            <button className="btn btn-sm btn-secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, hide: false })} data-testid="ops-review-show">{t('opsAdmin.reviewShow')}</button>
                          ) : (
                            <>
                              {r.report && !r.moderatedAt ? <button className="btn btn-sm btn-secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, hide: false })} data-testid="ops-review-keep">{t('opsAdmin.reviewKeep')}</button> : null}
                              <button className="btn btn-sm btn-secondary" onClick={() => { decide.reset(); setHiding(r.id); }} data-testid="ops-review-hide">{t('opsAdmin.reviewHide')}</button>
                            </>
                          )}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                  {hiding === r.id ? (
                    <tr>
                      <td colSpan={5}>
                        <ReasonForm title={t('opsAdmin.reviewHide')} hint={t('opsAdmin.reviewHideHint')} label={t('opsAdmin.colReason')} pending={decide.isPending} error={decide.error} onClose={() => setHiding(null)} onSubmit={(note) => decide.mutate({ id: r.id, hide: true, note })} testId="ops-review-hide-form" />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </OpsPage>
  );
}
