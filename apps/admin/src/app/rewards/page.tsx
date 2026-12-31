'use client';
import { formatNumber } from '@ghayarly/i18n';
import { formatEgp, METRICS_WITHOUT_GIFT, type AchievementAdmin, type REWARD_LADDERS, type RewardsAdmin } from '@ghayarly/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorNotice, useCan } from '@/components/ai';
import { useI18n, useToast } from '@/components/Providers';
import { Shell } from '@/components/Shell';
import { api } from '@/lib/api';

const KEY = ['admin-rewards'];
const digits = (v: string) => v.replace(/[^0-9]/g, '');
const decimal = (v: string) => v.replace(/[^0-9.]/g, '');

/** Every answer to a change is the whole page as it now is. */
function useChange() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (run: () => Promise<RewardsAdmin>) => run(),
    onSuccess: (data) => {
      qc.setQueryData(KEY, data);
      toast(t('opsAdmin.saved'));
    },
  });
}
const useMonth = () => {
  const { locale } = useI18n();
  return (m: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}T00:00:00Z`));
};

/** What staying in the app is worth, and what it costs against what the app earned (ADR 0042). */
export default function RewardsPage() {
  const { t } = useI18n();
  const can = useCan();
  const allowed = can('finance.read');
  const q = useQuery({ queryKey: KEY, queryFn: () => api.rewards.admin(), enabled: allowed });
  const manage = can('finance.manage');
  const r = q.data;
  return (
    <Shell title={t('rewardsAdmin.title')}>
      {!allowed ? (
        <div className="notice info" data-testid="rewards-no-permission">{t('finance.noPermission')}</div>
      ) : (
        <div className="stack">
          <div className="notice info">{t('rewardsAdmin.note')}</div>
          <ErrorNotice error={q.error} />
          {r ? (
            <>
              <Switches r={r} />
              <Money r={r} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 16, alignItems: 'start' }}>
                <Steps key={`t${JSON.stringify(r.together)}`} ladder="together" steps={r.together} canManage={manage} />
                <Steps key={`n${JSON.stringify(r.nurseBonus)}`} ladder="nurse_bonus" steps={r.nurseBonus} canManage={manage} />
              </div>
              <Titles r={r} canManage={manage} />
              <Settings key={JSON.stringify(r.settings)} r={r} canManage={manage} />
              {(['PATIENT', 'NURSE', 'DOCTOR'] as const).map((who) => <Achievements key={who} who={who} list={r.achievements.filter((a) => a.audience === who)} canManage={manage} />)}
            </>
          ) : q.isPending ? <div className="skeleton" style={{ height: 240 }} /> : null}
        </div>
      )}
    </Shell>
  );
}

function Switches({ r }: { r: RewardsAdmin }) {
  const { t } = useI18n();
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} data-testid="rewards-flags">
      {(['program', 'nurseBonus', 'monthTitles'] as const).map((k) => (
        <span key={k} className={`badge tone-${r.flags[k] ? 'success' : 'neutral'}`} data-on={r.flags[k]}>{t(`rewardsAdmin.flag_${k}`)}: {t(r.flags[k] ? 'rewardsAdmin.on' : 'rewardsAdmin.off')}</span>
      ))}
      <Link href="/features">{t('rewardsAdmin.switch')}</Link>
    </div>
  );
}

function Money({ r }: { r: RewardsAdmin }) {
  const { t, locale } = useI18n();
  const month = useMonth();
  const egp = (p: number) => formatEgp(p, locale);
  return (
    <section className="card tight" data-testid="rewards-money">
      <h2 style={{ padding: '12px 18px 0' }}>{t('rewardsAdmin.money')}</h2>
      <div style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr>{(['month', 'visits', 'fees', 'feeOff', 'bonus', 'gifts', 'left'] as const).map((c) => <th key={c} scope="col">{t(`rewardsAdmin.col_${c}`)}</th>)}</tr></thead>
          <tbody>
            {r.money.map((m) => {
              const left = m.feesPiasters - m.bonusPiasters - m.giftsPiasters;
              return (
                <tr key={m.month}>
                  <td>{month(m.month)}</td><td>{formatNumber(m.visits, locale)}</td><td className="mono">{egp(m.feesPiasters)}</td><td className="mono">{egp(m.feeOffPiasters)}</td><td className="mono">{egp(m.bonusPiasters)}</td><td className="mono">{egp(m.giftsPiasters)}</td>
                  <td className="mono" data-testid="rewards-left"><span className={`badge tone-${left < 0 ? 'danger' : 'success'}`}>{egp(left)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="subtle" style={{ padding: '0 18px 12px' }}>{t('rewardsAdmin.moneyNote')}</p>
    </section>
  );
}

type Ladder = (typeof REWARD_LADDERS)[number];
function Steps({ ladder, steps, canManage }: { ladder: Ladder; steps: { visits: number; value: number }[]; canManage: boolean }) {
  const { t, locale } = useI18n();
  const money = ladder === 'nurse_bonus';
  const change = useChange();
  const [rows, setRows] = useState(steps.map((s) => ({ visits: String(s.visits), value: String(money ? s.value / 100 : s.value) })));
  const parsed = rows.map((r) => ({ visits: Number(r.visits), value: money ? Math.round(Number(r.value) * 100) : Number(r.value) }));
  // More visits, more given: the database refuses anything else.
  const valid = parsed.every((s, i) => Number.isInteger(s.visits) && s.visits > 0 && s.value > 0 && (money || s.value <= 100) && (i === 0 || (s.visits > parsed[i - 1]!.visits && (money || s.value > parsed[i - 1]!.value))));
  const set = (i: number, k: 'visits' | 'value', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: k === 'visits' ? digits(v) : decimal(v) } : r)));
  const total = parsed.reduce((n, s) => n + s.value, 0);
  return (
    <section className="card stack" data-testid={`rewards-${ladder}`}>
      <h2>{t(`rewardsAdmin.${ladder}`)}</h2>
      <p className="subtle">{t(`rewardsAdmin.${ladder}_note`)}</p>
      <ErrorNotice error={change.error} />
      {rows.length ? (
        <table className="table">
          <thead><tr><th scope="col">{t('rewardsAdmin.afterVisits')}</th><th scope="col">{t(money ? 'rewardsAdmin.bonusEgp' : 'rewardsAdmin.feeOffPct')}</th>{canManage ? <th scope="col">{t('opsAdmin.colActions')}</th> : null}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><input className="input mono" style={{ maxWidth: 90 }} inputMode="numeric" disabled={!canManage} aria-label={t('rewardsAdmin.afterVisits')} value={r.visits} onChange={(e) => set(i, 'visits', e.target.value)} data-testid={`${ladder}-visits-${i}`} /></td>
                <td><input className="input mono" style={{ maxWidth: 110 }} inputMode="decimal" disabled={!canManage} aria-label={t(money ? 'rewardsAdmin.bonusEgp' : 'rewardsAdmin.feeOffPct')} value={r.value} onChange={(e) => set(i, 'value', e.target.value)} data-testid={`${ladder}-value-${i}`} /></td>
                {canManage ? <td><button className="btn btn-sm btn-ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))}>{t('rewardsAdmin.remove')}</button></td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="subtle">{t('rewardsAdmin.noSteps')}</p>}
      {money && rows.length ? <p className="subtle" data-testid="bonus-total">{t('rewardsAdmin.bonusTotal', { amount: formatEgp(valid ? total : 0, locale) })}</p> : null}
      {canManage ? (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-sm btn-secondary" disabled={rows.length >= 6} onClick={() => setRows([...rows, { visits: '', value: '' }])} data-testid={`${ladder}-add`}>{t('rewardsAdmin.addStep')}</button>
          <button className="btn btn-sm btn-primary" disabled={!valid || change.isPending} onClick={() => change.mutate(() => api.rewards.setSteps(ladder, { steps: parsed }))} data-testid={`${ladder}-save`}>{t('opsAdmin.save')}</button>
        </div>
      ) : null}
    </section>
  );
}

function Titles({ r, canManage }: { r: RewardsAdmin; canManage: boolean }) {
  const { t, locale } = useI18n();
  const month = useMonth();
  const change = useChange();
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="card stack" data-testid="rewards-titles">
      <h2>{t('rewardsAdmin.titles')}</h2>
      <p className="subtle">{t('rewardsAdmin.titlesNote')}</p>
      <ErrorNotice error={change.error} />
      {r.titles.length ? (
        <table className="table">
          <thead><tr><th scope="col">{t('rewardsAdmin.col_month')}</th><th scope="col">{t('rewardsAdmin.titleOf')}</th><th scope="col">{t('rewardsAdmin.holder')}</th><th scope="col">{t('rewardsAdmin.votes')}</th>{canManage ? <th scope="col">{t('opsAdmin.colActions')}</th> : null}</tr></thead>
          <tbody>
            {r.titles.map((x) => {
              const id = `${x.month}:${x.kind}`;
              const name = locale === 'ar' ? x.nameAr : x.nameEn;
              return (
                <tr key={id}>
                  <td>{month(x.month)}</td>
                  <td>{t(`rewardsAdmin.kind_${x.kind}`)}</td>
                  <td>{name ?? <span className="subtle">{t('rewardsAdmin.nobody')}</span>}{x.withdrawnReason ? <div className="subtle">{t('rewardsAdmin.withdrawn', { reason: x.withdrawnReason })}</div> : null}</td>
                  <td>{x.average === null ? '—' : `${formatNumber(x.average, locale)} (${formatNumber(x.reviews, locale)})`}</td>
                  {canManage ? (
                    <td>
                      {name && !x.withdrawnReason ? (
                        open === id ? (
                          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                            <input className="input" style={{ maxWidth: 220 }} aria-label={t('rewardsAdmin.reason')} placeholder={t('rewardsAdmin.reason')} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="title-reason" />
                            <button className="btn btn-sm btn-danger" disabled={reason.trim().length < 3 || change.isPending} data-testid="title-withdraw-confirm" onClick={() => change.mutate(() => api.rewards.withdrawTitle({ month: x.month, kind: x.kind, reason: reason.trim() }), { onSuccess: () => { setOpen(null); setReason(''); } })}>{t('rewardsAdmin.withdraw')}</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => setOpen(null)}>{t('common.cancel')}</button>
                          </div>
                        ) : <button className="btn btn-sm btn-secondary" onClick={() => { setOpen(id); setReason(''); }} data-testid={`title-withdraw-${x.kind}`}>{t('rewardsAdmin.withdraw')}</button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : <p className="subtle">{t('rewardsAdmin.noTitles')}</p>}
    </section>
  );
}

function Settings({ r, canManage }: { r: RewardsAdmin; canManage: boolean }) {
  const { t } = useI18n();
  const change = useChange();
  const [v, setV] = useState({ giftDays: String(r.settings.giftDays), titleMinReviews: String(r.settings.titleMinReviews), titleMinAverage: String(r.settings.titleMinAverage) });
  const n = { giftDays: Number(v.giftDays), titleMinReviews: Number(v.titleMinReviews), titleMinAverage: Number(v.titleMinAverage) };
  const valid = n.giftDays >= 7 && n.giftDays <= 365 && n.titleMinReviews >= 3 && n.titleMinReviews <= 200 && n.titleMinAverage >= 3 && n.titleMinAverage <= 5;
  return (
    <section className="card stack" data-testid="rewards-settings">
      <h2>{t('rewardsAdmin.settings')}</h2>
      <ErrorNotice error={change.error} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        {(['titleMinReviews', 'titleMinAverage', 'giftDays'] as const).map((k) => (
          <label key={k} className="stack" style={{ gap: 6 }}>
            <span>{t(`rewardsAdmin.set_${k}`)}</span>
            <input className="input mono" inputMode="decimal" disabled={!canManage} value={v[k]} onChange={(e) => setV({ ...v, [k]: (k === 'titleMinAverage' ? decimal : digits)(e.target.value) })} data-testid={`set-${k}`} />
          </label>
        ))}
      </div>
      {canManage ? <div><button className="btn btn-sm btn-primary" disabled={!valid || change.isPending} onClick={() => change.mutate(() => api.rewards.setSettings(n))} data-testid="settings-save">{t('opsAdmin.save')}</button></div> : null}
    </section>
  );
}

function Achievements({ who, list, canManage }: { who: AchievementAdmin['audience']; list: AchievementAdmin[]; canManage: boolean }) {
  const { t } = useI18n();
  return (
    <section className="card tight" data-testid={`rewards-list-${who}`}>
      <h2 style={{ padding: '12px 18px 0' }}>{t(`rewardsAdmin.list_${who}`)}</h2>
      <div style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th scope="col">{t('rewardsAdmin.achievement')}</th><th scope="col">{t('rewardsAdmin.threshold')}</th><th scope="col">{t('rewardsAdmin.gift')}</th><th scope="col">{t('rewardsAdmin.active')}</th><th scope="col">{t('rewardsAdmin.earned')}</th>{canManage ? <th scope="col">{t('opsAdmin.colActions')}</th> : null}</tr></thead>
          <tbody>{list.map((a) => <AchievementRow key={`${a.code}${a.threshold}${a.giftPercent}${a.active}`} a={a} canManage={canManage} />)}</tbody>
        </table>
      </div>
      <p className="subtle" style={{ padding: '0 18px 12px' }}>{t('rewardsAdmin.giftNote')}</p>
    </section>
  );
}

function AchievementRow({ a, canManage }: { a: AchievementAdmin; canManage: boolean }) {
  const { t, locale } = useI18n();
  const change = useChange();
  const [threshold, setThreshold] = useState(String(a.threshold));
  const [gift, setGift] = useState(a.giftPercent === null ? '' : String(a.giftPercent));
  const [active, setActive] = useState(a.active);
  const [open, setOpen] = useState(a.giftPercent !== null);
  const badgeOnly = METRICS_WITHOUT_GIFT.includes(a.metric);
  const name = locale === 'ar' ? a.nameAr : a.nameEn;
  const next = { threshold: Number(threshold), giftPercent: gift === '' ? null : Number(gift), active };
  const valid = next.threshold >= 1 && (next.giftPercent === null || (next.giftPercent >= 1 && next.giftPercent <= 50));
  const same = next.threshold === a.threshold && next.giftPercent === a.giftPercent && active === a.active;
  return (
    <tr data-testid={`achievement-${a.code}`}>
      <td>{name}<div className="subtle" style={{ maxWidth: 380 }}>{t(`rewards.how_${a.metric}`, { count: a.threshold })}</div>{change.error ? <ErrorNotice error={change.error} /> : null}</td>
      <td><input className="input mono" style={{ maxWidth: 90 }} inputMode="numeric" disabled={!canManage} aria-label={`${t('rewardsAdmin.threshold')} — ${name}`} value={threshold} onChange={(e) => setThreshold(digits(e.target.value))} data-testid={`threshold-${a.code}`} /></td>
      <td>{badgeOnly ? <span className="subtle">{t('rewardsAdmin.badgeOnly')}</span> : open ? (
        <label className="stack" style={{ gap: 4, maxWidth: 120 }}><span className="subtle">{t('rewardsAdmin.giftLabel')}</span>
          <input className="input mono" inputMode="numeric" disabled={!canManage} aria-label={`${t('rewardsAdmin.giftLabel')} — ${name}`} value={gift} onChange={(e) => setGift(digits(e.target.value))} data-testid={`gift-${a.code}`} />
        </label>
      ) : (
        <div className="row" style={{ gap: 8 }}><span className="badge tone-neutral" data-testid={`undecided-${a.code}`}>{t('rewardsAdmin.notDecided')}</span>{canManage ? <button className="btn btn-sm btn-ghost" aria-label={`${t('rewardsAdmin.decide')} — ${name}`} onClick={() => setOpen(true)} data-testid={`decide-${a.code}`}>{t('rewardsAdmin.decide')}</button> : null}</div>
      )}</td>
      <td><input type="checkbox" style={{ width: 20, height: 20 }} disabled={!canManage} aria-label={`${t('rewardsAdmin.active')} — ${name}`} checked={active} onChange={(e) => setActive(e.target.checked)} /></td>
      <td>{formatNumber(a.earned, locale)}</td>
      {canManage ? <td><button className="btn btn-sm btn-secondary" disabled={same || !valid || change.isPending} onClick={() => change.mutate(() => api.rewards.setAchievement(a.code, next))} data-testid={`save-${a.code}`}>{t('opsAdmin.save')}</button></td> : null}
    </tr>
  );
}
