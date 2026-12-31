/** ADR 0042: staying inside the app is worth something. The database counts; only visits booked, paid and done here count. */
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runRewards } from '../src/modules/rewards/routes';
import { createTestServer, grantRole, ownerPool, signUp, type Client } from './helpers';

const owner = ownerPool();
const FLAGS = ['rewards.program', 'rewards.nurse_bonus', 'rewards.month_titles', 'care.home_visit_booking'];
const flag = (on: boolean, keys = FLAGS.slice(0, 3)) => owner.query(`update app.feature_flags set enabled = $1, evidence_ref = 'test' where key = any($2)`, [on, keys]);
const one = async <T = any>(q: string, args: unknown[] = []): Promise<T> => (await owner.query(q, args)).rows[0] as T;
let app: FastifyInstance;
let staff: Client;
let patient: { c: Client; id: string };
let nurse: Client;
let doctor: Client;

async function clinician(type: 'DOCTOR' | 'NURSE', name: string) {
  const c = await signUp(app, { role: type, name });
  const body = { providerType: type, displayNameAr: `م. ${name}`, displayNameEn: name, gender: 'FEMALE', ...(type === 'DOCTOR' ? { specialty: 'DERMATOLOGY' } : {}), yearsExperience: 5, governorate: 'CAIRO', city: 'Nasr City', feePiasters: 30000 };
  expect((await c.req({ method: 'PUT', url: '/v1/provider/me', body })).status).toBe(200);
  if (type === 'DOCTOR') await owner.query("insert into app.doctor_offerings (provider_user_id, kind, duration_minutes, price_piasters) values ($1, 'DOCTOR_HOME_VISIT', 30, 30000)", [c.userId]);
  await owner.query("update app.provider_profiles set verification_status = 'APPROVED', verified_at = now() where user_id = $1", [c.userId]);
  return c;
}
async function newPatient(name: string) {
  const c = await signUp(app, { role: 'PATIENT', name });
  const p = await c.req({ method: 'POST', url: '/v1/patients', body: { displayName: name, dateOfBirth: '1975-03-03', sex: 'MALE', relationship: 'SELF', consentBasis: 'SELF', consentAttested: true, consentStatementVersion: 'v1' } });
  expect(p.status, JSON.stringify(p.json)).toBe(201);
  return { c, id: p.json.id as string };
}
/** A visit in the book, written by the owner of the database. `at` is SQL for its hour. */
async function visit(who: Client, p: { c: Client; id: string }, at: string, status = 'COMPLETED', pay = 'PAID') {
  const home = (await one('select provider_type as t from app.provider_profiles where user_id = $1', [who.userId])).t === 'NURSE';
  return (await one<{ id: string }>(
    `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status, price_piasters, payment_status, service_id, offering_id,
       visit_governorate, visit_city, visit_address, contact_phone, respond_by, requested_at, completed_at)
     select 'BK-' || upper(substr(md5(random()::text), 1, 8)), $1::app.appointment_kind, $2, $3, $4, 'Reward Tester', 'م', 'N', t.at, t.at + interval '30 minutes', $5::app.appointment_status, 30000, $6,
       case when $7 then (select id from app.nursing_services limit 1) end, (select id from app.doctor_offerings where provider_user_id = $2 limit 1), 'CAIRO', 'Nasr City', '1 Test Street', '+201012345678',
       now() + interval '1 day', t.at - interval '2 days', case when $5 = 'COMPLETED' then t.at + interval '30 minutes' end from (select ${at} as at) t returning id`,
    [home ? 'NURSE_HOME_VISIT' : 'DOCTOR_HOME_VISIT', who.userId, p.id, p.c.userId, status, pay, home],
  )).id;
}
const mine = async (c: Client) => (await c.req({ method: 'GET', url: '/v1/me/rewards' })).json;
const codes = (r: any) => r.achievements.filter((a: any) => a.earnedAt).map((a: any) => a.code);
/** The middle of last month in Cairo, plus some days. */
const lastMonth = (day: number) => `(date_trunc('month', now() at time zone 'Africa/Cairo') - interval '1 month' + interval '${day} days 12 hours') at time zone 'Africa/Cairo'`;
async function review(who: Client, by: { c: Client; id: string }, rating: number, at: string) {
  const v = await visit(who, by, at);
  await owner.query(`insert into app.provider_reviews (appointment_id, provider_user_id, author_user_id, author_label, rating, created_at) values ($1, $2, $3, 'T', $4, ${at})`, [v, who.userId, by.c.userId, rating]);
}

beforeAll(async () => {
  app = await createTestServer();
  await owner.query(`insert into app.nursing_services (code, name_ar, name_en, description_ar, description_en, scope_ar, scope_en, duration_minutes, base_price_piasters, requires_clinical_authorization)
    values ('REWARD_TEST', 'اختبار', 'Reward test', 'و', 'd', 'ن', 's', 30, 30000, false) on conflict (code) do nothing`);
  patient = await newPatient('Reward Tester');
  nurse = await clinician('NURSE', 'Reward Nurse');
  doctor = await clinician('DOCTOR', 'Reward Doctor');
  staff = await signUp(app, { name: 'Finance' });
  await grantRole(staff.userId, 'ADMIN');
});
afterAll(async () => {
  await flag(false, FLAGS);
  await owner.query('delete from app.together_steps');
  await owner.query('delete from app.nurse_bonus_steps');
  await owner.query('delete from app.month_titles');
  await owner.query('update app.achievements set gift_percent = null');
  await owner.query('update app.billing_plans set service_fee_bps = null');
  await app.close();
  await owner.end();
});

describe('switched off', () => {
  it('gives and shows nothing', async () => {
    await visit(nurse, patient, "now() - interval '3 days'");
    expect(await mine(patient.c)).toMatchObject({ kind: 'PATIENT', achievements: [], gifts: [], together: [], bonus: null, month: null });
    expect(await mine(nurse)).toMatchObject({ kind: 'NURSE', achievements: [], bonus: null, month: null });
    expect((await patient.c.req({ method: 'GET', url: '/v1/rewards/month-titles' })).json).toEqual([]);
    expect((await one('select count(*)::int as n from app.discounts where user_id is not null')).n).toBe(0);
  });
});

describe('what a visit earned', () => {
  const lines = async (id: string) => (await owner.query('select entry_type::text as t, amount_piasters as a from app.provider_ledger_entries where booking_id = $1 order by created_at', [id])).rows.map((r) => [r.t, r.a]);
  it('is written when the visit is done, and taken back when that was wrong or the money was returned', async () => {
    const id = await visit(nurse, patient, "now() - interval '2 hours'", 'CONFIRMED');
    expect(await lines(id)).toEqual([]);
    expect((await nurse.req({ method: 'POST', url: `/v1/appointments/${id}/progress`, body: { action: 'COMPLETE' } })).status).toBe(200);
    expect(await lines(id)).toEqual([['VISIT_EARNING', 30000]]);
    expect((await nurse.req({ method: 'GET', url: '/v1/provider/me/earnings' })).json).toMatchObject({ entries: expect.arrayContaining([expect.objectContaining({ entryType: 'VISIT_EARNING', amountPiasters: 30000 })]) });
    expect((await nurse.req({ method: 'POST', url: `/v1/appointments/${id}/progress`, body: { action: 'NO_SHOW', reason: 'Nobody was home' } })).status).toBe(200);
    expect(await lines(id)).toEqual([['VISIT_EARNING', 30000], ['ADJUSTMENT', -30000]]);
    expect((await nurse.req({ method: 'POST', url: `/v1/appointments/${id}/progress`, body: { action: 'COMPLETE' } })).status).toBe(200);
    await owner.query("update app.appointments set payment_status = 'REFUNDED' where id = $1", [id]);
    expect((await one('select sum(amount_piasters)::int as n from app.provider_ledger_entries where booking_id = $1', [id])).n).toBe(0);
  });
  it('never for a visit that was not paid', async () => {
    expect(await lines(await visit(doctor, patient, "now() - interval '9 days'", 'COMPLETED', 'UNPAID'))).toEqual([]);
  });
});

describe('achievements and gifts', () => {
  it('are earned once, by what was done here, and told as news until looked at', async () => {
    // Nothing is given for any of them until the owner says so.
    expect((await one('select count(gift_percent)::int as n from app.achievements')).n).toBe(0);
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/achievements/P_FIRST_VISIT', body: { threshold: 1, giftPercent: 5, active: true } })).status).toBe(200);
    await flag(true);
    const first = await mine(patient.c);
    // One visit done and paid; the refunded and the unpaid one do not count.
    expect(first.achievements.find((a: any) => a.code === 'P_FIRST_VISIT')).toMatchObject({ value: 1, threshold: 1, giftPercent: 5, isNew: true });
    expect(codes(first)).toEqual(['P_FIRST_VISIT']);
    expect(first.gifts).toEqual([expect.objectContaining({ percent: 5, nameEn: 'Gift: First visit' })]);
    expect((await patient.c.req({ method: 'POST', url: '/v1/me/rewards/seen' })).status).toBe(200);
    const again = await mine(patient.c);
    expect(again.achievements.every((a: any) => !a.isNew)).toBe(true);
    expect(again.gifts).toEqual(first.gifts);
  });
  it('a clinician sees their own list, never a patient’s', async () => {
    const r = await mine(nurse);
    expect(r.kind).toBe('NURSE');
    expect(r.achievements.map((a: any) => a.code)).toContain('N_VISITS_25');
    expect(r.achievements.some((a: any) => a.code.startsWith('P_'))).toBe(false);
    expect(codes(r)).toEqual(['N_FIRST_VISIT']);
  });
  it('time counts too: months with us, and months in which visits went through the app; without a gift', async () => {
    const p = await newPatient('Staying Patient');
    const n = await clinician('NURSE', 'Staying Nurse');
    expect(codes(await mine(p.c))).toEqual([]);
    await owner.query(`update auth."user" set "createdAt" = now() - interval '7 months' where id = $1`, [p.c.userId]);
    await owner.query("update app.provider_profiles set created_at = now() - interval '40 days' where user_id = $1", [n.userId]);
    for (const month of [1, 2, 3]) for (const day of [1, 2, 3, 4]) await visit(n, p, `${lastMonth(day)} - interval '${31 * (month - 1)} days'`);
    const mineNow = await mine(p.c);
    expect(codes(mineNow)).toEqual(expect.arrayContaining(['P_MONTH_1', 'P_MONTHS_6', 'P_VISIT_MONTHS_3']));
    expect(mineNow.gifts.map((g: any) => g.nameEn)).toEqual(['Gift: First visit']);
    const hers = await mine(n);
    expect(codes(hers)).toEqual(expect.arrayContaining(['N_MONTH_1', 'N_BUSY_MONTHS_3']));
    expect(codes(hers)).not.toContain('N_MONTHS_6');
    expect(hers.gifts).toEqual([]);
    // Her page speaks of the work; how long she has been here is said there already.
    expect((await p.c.req({ method: 'GET', url: `/v1/providers/${n.userId}` })).json.badges.map((b: any) => b.metric)).toEqual(expect.not.arrayContaining(['months']));
  });
  it('health records and reviews can never carry a gift, whoever asks', async () => {
    for (const code of ['P_PHOTOS_7', 'P_READINGS_14', 'P_HEALED', 'P_REVIEWS_3', 'N_REVIEWS_10', 'D_TRUSTED_25']) await expect(owner.query('update app.achievements set gift_percent = 10 where code = $1', [code])).rejects.toThrow(/no_gift_for_health_or_reviews/);
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/achievements/P_HEALED', body: { threshold: 1, giftPercent: 10, active: true } })).status).toBe(422);
  });
  it('a gift is one person’s and one order’s; a cancelled order gives it back', async () => {
    const gift = (await one('select id from app.discounts where user_id = $1', [patient.c.userId])).id;
    const open = async (user: string) => {
      const c = await owner.connect();
      try {
        await c.query('begin');
        await c.query("select set_config('app.user_id', $1, true)", [user]);
        return (await c.query('select id from app.applicable_discounts(null) where user_id is not null')).rows.map((r) => r.id);
      } finally {
        await c.query('rollback');
        c.release();
      }
    };
    expect(await open(patient.c.userId)).toEqual([gift]);
    expect(await open(nurse.userId)).toEqual([]);
    const order = (n: number, status: string) =>
      one<{ id: string }>(
        `insert into app.orders (reference, user_id, idempotency_key, status, subtotal_piasters, discount_piasters, delivery_fee_piasters, total_piasters, discount_id, recipient_name, phone, governorate, city, address, payment_expires_at)
         values ('OR-0000AA0${n}', $1, 'gift-test-${n}', $2, 10000, 500, 0, 9500, $3, 'Tester', '+201012345678', 'CAIRO', 'Nasr City', '1 Test Street', now() + interval '1 hour') returning id`, [patient.c.userId, status, gift]);
    const o = await order(1, 'PENDING_PAYMENT');
    expect(await open(patient.c.userId)).toEqual([]);
    expect((await mine(patient.c)).gifts).toEqual([]);
    await expect(order(2, 'PENDING_PAYMENT')).rejects.toThrow(/DISCOUNT_NOT_APPLICABLE/);
    await owner.query("update app.orders set status = 'CANCELLED', cancelled_by = 'CUSTOMER' where id = $1", [o.id]);
    expect(await open(patient.c.userId)).toEqual([gift]);
    // It is a person's own: the console's list of discounts does not carry it.
    expect((await staff.req({ method: 'GET', url: '/v1/admin/catalog/discounts' })).json.some((d: any) => d.id === gift)).toBe(false);
  });
});

describe('staying with the same clinician', () => {
  it('makes the app’s fee smaller, step by step, for that clinician only', async () => {
    await owner.query("update app.billing_plans set service_fee_bps = 500 where code = 'SILVER'");
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/steps/together', body: { steps: [{ visits: 3, value: 25 }, { visits: 6, value: 50 }] } })).status).toBe(200);
    await owner.query('insert into app.provider_services (provider_user_id, service_id) select $1, id from app.nursing_services where active limit 1 on conflict do nothing', [nurse.userId]);
    const option = async (who: Client) => (await patient.c.req({ method: 'GET', url: `/v1/providers/${who.userId}` })).json.bookingOptions[0];
    const price = (await option(nurse)).pricePiasters as number;
    const full = Math.round((price * 5) / 10000) * 100;
    expect(await option(nurse)).toMatchObject({ serviceFeePiasters: full, standardFeePiasters: full, togetherOffPiasters: 0 });
    await visit(nurse, patient, "now() - interval '5 days'");
    await visit(nurse, patient, "now() - interval '6 days'");
    const off = Math.round((full * 25) / 10000) * 100;
    expect(await option(nurse)).toMatchObject({ serviceFeePiasters: full - off, togetherOffPiasters: off });
    expect((await option(doctor)).togetherOffPiasters).toBe(0);
    expect((await mine(patient.c)).together).toEqual([expect.objectContaining({ userId: nurse.userId, visits: 3, feeOffPercent: 25, next: { afterVisits: 6, feeOffPercent: 50 } })]);
    // A visit more than a year ago is no longer counted.
    await visit(nurse, patient, "now() - interval '400 days'");
    expect((await mine(patient.c)).together[0].visits).toBe(3);
  });
});

describe('the nurse’s bonus', () => {
  it('comes once for each step of the month, in the earnings, a day after the visits', async () => {
    const n = await clinician('NURSE', 'Bonus Nurse');
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/steps/nurse_bonus', body: { steps: [{ visits: 3, value: 4000 }, { visits: 5, value: 6000 }] } })).json.nurseBonus).toEqual([{ visits: 3, value: 4000 }, { visits: 5, value: 6000 }]);
    for (const d of [3, 4, 5, 6]) await visit(n, patient, lastMonth(d));
    await visit(n, patient, lastMonth(7), 'NO_SHOW');
    await Promise.all([mine(n), mine(n), runRewards(app)]);
    const given = (await owner.query("select amount_piasters as a from app.provider_ledger_entries where provider_user_id = $1 and entry_type = 'BONUS'", [n.userId])).rows.map((r) => r.a);
    expect(given).toEqual([4000]);
    // This month: three visits, one of them closed just now and still open to correction.
    const r = await mine(n);
    expect(r.bonus).toMatchObject({ done: 0, steps: [{ visits: 3, bonusPiasters: 4000, given: false }, { visits: 5, bonusPiasters: 6000, given: false }] });
    expect((await one("select count(*)::int as n from app.audit_log where action = 'rewards.bonus.given' and metadata ->> 'nurse' = $1", [n.userId])).n).toBe(1);
  });
  it('is not for doctors', async () => {
    for (const d of [3, 4, 5]) await visit(doctor, patient, lastMonth(d));
    expect((await mine(doctor)).bonus).toBe(null);
  });
});

describe('doctor and nurse of the month', () => {
  it('goes to the best rated by enough different patients, once, and can be withdrawn with a reason', async () => {
    const [good, few, stuffed] = [await clinician('DOCTOR', 'Good Doctor'), await clinician('DOCTOR', 'Few Reviews'), await clinician('DOCTOR', 'Stuffed Reviews')];
    const people = [];
    for (let i = 0; i < 6; i++) people.push(await newPatient(`Voter ${i}`));
    for (const [i, p] of people.entries()) await review(good, p, i ? 5 : 4, lastMonth(10));
    for (const p of people.slice(0, 4)) await review(few, p, 5, lastMonth(11));
    // Many reviews from one person are one voice.
    for (let i = 1; i <= 8; i++) await review(stuffed, people[0]!, 5, lastMonth(11 + i));
    await owner.query('delete from app.month_titles');
    const titles = (await patient.c.req({ method: 'GET', url: '/v1/rewards/month-titles' })).json;
    expect(titles).toEqual([expect.objectContaining({ type: 'DOCTOR', userId: good.userId, reviews: 6, average: 4.8 })]);
    expect(codes(await mine(good))).toContain('D_MONTH');
    expect(codes(await mine(few))).not.toContain('D_MONTH');
    // Decided once: a later review does not move it.
    await review(few, people[4]!, 5, lastMonth(12));
    await review(few, people[5]!, 5, lastMonth(12));
    expect((await patient.c.req({ method: 'GET', url: '/v1/rewards/month-titles' })).json[0].userId).toBe(good.userId);
    const month = titles[0].month;
    expect((await patient.c.req({ method: 'POST', url: '/v1/admin/rewards/titles/withdraw', body: { month, kind: 'DOCTOR', reason: 'No' } })).status).toBeGreaterThanOrEqual(400);
    expect((await staff.req({ method: 'POST', url: '/v1/admin/rewards/titles/withdraw', body: { month, kind: 'DOCTOR', reason: 'Reviews under investigation' } })).status).toBe(200);
    expect((await patient.c.req({ method: 'GET', url: '/v1/rewards/month-titles' })).json).toEqual([]);
    // Their own way there this month, and nobody else's.
    expect((await mine(few)).month).toMatchObject({ reviews: 0, average: null, needReviews: 5, needAverage: 4.5 });
  });
  it('badges earned show on the clinician’s page; what is missing does not', async () => {
    await owner.query("update app.achievements set threshold = 2 where code = 'D_RETURNING_10'");
    const other = await newPatient('Second Patient');
    await visit(doctor, other, "now() - interval '1 day'");
    await visit(doctor, other, "now() - interval '2 days'");
    await runRewards(app);
    const page = (await patient.c.req({ method: 'GET', url: `/v1/providers/${doctor.userId}` })).json;
    expect(page.badges).toEqual([expect.objectContaining({ code: 'D_RETURNING_10', metric: 'returning' })]);
    expect(JSON.stringify(page.badges)).not.toContain('value');
    await owner.query("update app.achievements set threshold = 10 where code = 'D_RETURNING_10'");
  });
  it('a review that came long after the visit is counted by the next round, without the clinician looking', async () => {
    await owner.query("update app.achievements set threshold = 2 where code = 'D_REVIEWS_10'");
    const late = await clinician('DOCTOR', 'Late Reviews');
    for (const name of ['Late One', 'Late Two']) {
      const p = await newPatient(name);
      const v = await visit(late, p, "now() - interval '9 days'");
      await owner.query("insert into app.provider_reviews (appointment_id, provider_user_id, author_user_id, author_label, rating) values ($1, $2, $3, 'T', 5)", [v, late.userId, p.c.userId]);
    }
    await runRewards(app);
    const page = (await patient.c.req({ method: 'GET', url: `/v1/providers/${late.userId}` })).json;
    expect(page.badges).toEqual([expect.objectContaining({ code: 'D_REVIEWS_10' })]);
    await owner.query("update app.achievements set threshold = 10 where code = 'D_REVIEWS_10'");
  });
});

describe('the numbers in the visit', () => {
  it('leave the clinician a day after it, and come back with the next one', async () => {
    const contact = async (id: string) => (await nurse.req({ method: 'GET', url: `/v1/appointments/${id}` })).json.visit;
    expect(await contact(await visit(nurse, patient, "now() - interval '3 hours'"))).toMatchObject({ contactPhone: '+201012345678', address: '1 Test Street' });
    expect(await contact(await visit(nurse, patient, "now() - interval '3 days 3 hours'"))).toMatchObject({ contactPhone: null, address: null });
    const dropped = await visit(nurse, patient, "now() + interval '3 days'", 'CONFIRMED');
    await owner.query("update app.appointments set status = 'CANCELLED', cancelled_at = now(), cancelled_by = 'PATIENT' where id = $1", [dropped]);
    expect(await contact(dropped)).toMatchObject({ contactPhone: null, address: null });
    expect(await contact(await visit(nurse, patient, "now() + interval '4 days'", 'CONFIRMED'))).toMatchObject({ contactPhone: '+201012345678' });
  });
});

describe('the owner’s figures', () => {
  it('are read and changed by finance staff only, and every change is written down', async () => {
    for (const c of [patient.c, nurse]) {
      expect((await c.req({ method: 'GET', url: '/v1/admin/rewards' })).status).toBe(403);
      expect((await c.req({ method: 'PUT', url: '/v1/admin/rewards/steps/nurse_bonus', body: { steps: [{ visits: 1, value: 900000 }] } })).status).toBe(403);
    }
    const view = (await staff.req({ method: 'GET', url: '/v1/admin/rewards' })).json;
    expect(view.money).toHaveLength(3);
    // Near the start of a month the visits of a few days ago belong to the last one too, so the sum is asked for, not assumed.
    const given = (await one('select sum(amount_piasters)::int as n from app.nurse_bonuses where month = $1', [view.money[1].month])).n;
    expect(given).toBeGreaterThanOrEqual(4000);
    expect(view.money[1]).toMatchObject({ bonusPiasters: given });
    expect(view.achievements.find((a: any) => a.code === 'P_FIRST_VISIT').earned).toBeGreaterThanOrEqual(1);
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/achievements/P_VISITS_10', body: { threshold: 12, giftPercent: 15, active: true } })).json.achievements.find((a: any) => a.code === 'P_VISITS_10')).toMatchObject({ threshold: 12, giftPercent: 15 });
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/steps/together', body: { steps: [{ visits: 3, value: 25 }, { visits: 3, value: 50 }] } })).status).toBe(422);
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/steps/together', body: { steps: [{ visits: 3, value: 250 }] } })).status).toBe(422);
    expect((await staff.req({ method: 'PUT', url: '/v1/admin/rewards/settings', body: { giftDays: 45, titleMinReviews: 6, titleMinAverage: 4.4 } })).json.settings).toEqual({ giftDays: 45, titleMinReviews: 6, titleMinAverage: 4.4 });
    await staff.req({ method: 'PUT', url: '/v1/admin/rewards/settings', body: { giftDays: 60, titleMinReviews: 5, titleMinAverage: 4.5 } });
    expect((await one("select count(*)::int as n from app.audit_log where action in ('rewards.achievement.changed', 'rewards.steps.changed', 'rewards.settings.changed', 'rewards.title.withdrawn')")).n).toBe(7);
    await owner.query("update app.achievements set threshold = 10, gift_percent = null where code = 'P_VISITS_10'");
  });
  it('the tables themselves say nothing to anyone else', async () => {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL_APP });
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query("select set_config('app.user_id', $1, true)", [nurse.userId]);
      for (const t of ['achievements_earned', 'nurse_bonuses', 'month_titles', 'reward_settings']) expect((await c.query(`select 1 from app.${t}`)).rowCount).toBe(0);
      for (const f of ["app.achievements_collect('x')", "app.nurse_bonus_give('x')", "app.reward_metrics('x', 'PATIENT')", 'app.month_titles_decide()']) {
        await c.query('savepoint s');
        await expect(c.query(`select ${f}`)).rejects.toThrow(/permission denied/);
        await c.query('rollback to savepoint s');
      }
      await c.query('savepoint s');
      await expect(c.query('select 1 from app.counted_visits')).rejects.toThrow(/permission denied/);
    } finally {
      await c.query('rollback');
      c.release();
      await pool.end();
    }
  });
});
