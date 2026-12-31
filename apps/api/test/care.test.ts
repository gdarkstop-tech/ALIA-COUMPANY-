/** ADR 0039: reminders, the day, what each plan opens, and the app's fee on a visit. The database decides; these tests drive it through the API. */
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/db/client';
import { createTestServer, grantRole, ownerPool, signUp, type Client } from './helpers';

const owner = ownerPool();
let app: FastifyInstance;
let live: FastifyInstance;

const SELF = { displayName: 'Care Tester', dateOfBirth: '1975-03-03', sex: 'MALE', relationship: 'SELF', consentBasis: 'SELF', consentAttested: true, consentStatementVersion: 'v1' };
async function patient(on = app) {
  const c = await signUp(on, { role: 'PATIENT' });
  const p = await c.req({ method: 'POST', url: '/v1/patients', body: SELF });
  expect(p.status, JSON.stringify(p.json)).toBe(201);
  return { c, id: p.json.id as string };
}
const cairo = (d = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
};
const add = (c: Client, id: string, body: object = {}) => c.req({ method: 'POST', url: `/v1/patients/${id}/reminders`, body: { kind: 'MEDICATION', title: 'Metformin', times: [cairo().minute], ...body } });
const tryPlan = (c: Client, plan: string) => c.req({ method: 'POST', url: '/v1/billing/demo-plan', body: { plan } });

beforeAll(async () => {
  app = await createTestServer();
  live = await createTestServer({ DEMO_MODE: 'false' });
  await owner.query("update app.feature_flags set enabled = true, evidence_ref = coalesce(evidence_ref, 'AUTOMATED TEST ONLY') where key in ('care.clinic_booking')");
});
afterAll(async () => {
  await owner.query('update app.billing_plans set service_fee_bps = null');
  await owner.query("update app.feature_flags set enabled = false where key = 'care.clinic_booking'");
  await app.close();
  await live.close();
  await owner.end();
});

describe('reminders', () => {
  it('shows a reminder in the day, and ticks and unticks it', async () => {
    const { c, id } = await patient();
    const made = await add(c, id);
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    expect(made.json).toMatchObject({ used: 1, limit: 3, canEdit: true });
    const day = async () => (await c.req({ method: 'GET', url: `/v1/patients/${id}/day` })).json;
    const [item] = (await day()).items;
    expect(item).toMatchObject({ type: 'REMINDER', title: 'Metformin', done: false });
    const tick = (body: object) => c.req({ method: 'PUT', url: `/v1/reminders/${item.reminderId}/tick`, body: { day: item.day, minute: item.minute, done: true, ...body } });
    expect((await tick({})).status).toBe(200);
    expect((await day()).items[0].done).toBe(true);
    expect((await tick({ done: false })).status).toBe(200);
    expect((await day()).items[0].done).toBe(false);
    // A time it does not have, and a day that is history.
    expect((await tick({ minute: (item.minute + 7) % 1440 })).json.error.code).toBe('REMINDER_NOT_DUE');
    expect((await tick({ day: '2020-01-01' })).json.error.code).toBe('REMINDER_NOT_DUE');
    expect((await c.req({ method: 'DELETE', url: `/v1/reminders/${item.reminderId}` })).status).toBe(200);
    expect((await c.req({ method: 'GET', url: `/v1/patients/${id}/reminders` })).json.reminders).toEqual([]);
    expect((await tick({})).json.error.code).toBe('REMINDER_NOT_FOUND');
  });

  it('is closed to anyone else', async () => {
    const { c, id } = await patient();
    const { c: other } = await patient();
    const reminderId = (await add(c, id)).json.reminders[0].id;
    expect((await add(other, id)).status).toBe(404);
    expect((await other.req({ method: 'GET', url: `/v1/patients/${id}/reminders` })).status).toBe(404);
    expect((await other.req({ method: 'GET', url: `/v1/patients/${id}/day` })).status).toBe(404);
    expect((await other.req({ method: 'PUT', url: `/v1/reminders/${reminderId}/tick`, body: { ...cairo(), done: true } })).status).toBe(404);
    expect((await other.req({ method: 'DELETE', url: `/v1/reminders/${reminderId}` })).status).toBe(404);
  });

  it('allows three on the free plan and any number on Gold', async () => {
    const { c, id } = await patient();
    for (const n of [1, 2, 3]) expect((await add(c, id, { title: `Medicine ${n}` })).status).toBe(201);
    expect((await add(c, id, { title: 'Medicine 4' })).json.error.code).toBe('REMINDER_LIMIT');
    expect((await tryPlan(c, 'GOLD')).json.effectivePlan).toBe('GOLD');
    const fourth = await add(c, id, { title: 'Medicine 4' });
    expect(fourth.json).toMatchObject({ used: 4, limit: null });
  });

  it('refuses impossible times', async () => {
    const { c, id } = await patient();
    for (const body of [{ times: [] }, { times: [1440] }, { times: [-1] }, { title: '  ' }, { everyDays: 0 }]) expect((await add(c, id, body)).status, JSON.stringify(body)).toBe(400);
  });
});

describe('what a plan opens', () => {
  it('opens the family day and the week with Gold only', async () => {
    const { c, id } = await patient();
    const family = () => c.req({ method: 'GET', url: '/v1/family/day' });
    const week = () => c.req({ method: 'GET', url: `/v1/patients/${id}/week` });
    expect((await family()).json.error.code).toBe('PLAN_REQUIRED');
    expect((await week()).json.error.code).toBe('PLAN_REQUIRED');
    await tryPlan(c, 'GOLD');
    expect((await family()).json.members).toHaveLength(1);
    expect((await week()).json).toMatchObject({ patientId: id, reminders: { due: 0, done: 0, before: null } });
    expect((await tryPlan(c, 'SILVER')).json.effectivePlan).toBe('SILVER');
    expect((await week()).json.error.code).toBe('PLAN_REQUIRED');
  });

  it('counts the week from what was ticked and measured', async () => {
    const { c, id } = await patient();
    await tryPlan(c, 'PLATINUM');
    const rid = (await add(c, id, { times: [0] })).json.reminders[0].id;
    await owner.query("update app.care_reminders set starts_on = app.cairo_today() - 13, created_at = now() - interval '14 days' where id = $1", [rid]);
    await owner.query('insert into app.care_reminder_checks (reminder_id, day, minute, done_by_user_id) select $1, app.cairo_today() - n, 0, $2 from unnest(array[0, 1, 2, 9]) n', [rid, c.userId]);
    const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    for (const [value, days] of [[120, 1], [130, 2], [150, 9]]) expect((await c.req({ method: 'POST', url: `/v1/patients/${id}/observations`, body: { kind: 'BLOOD_GLUCOSE', value, measuredAt: at(days!) } })).status).toBe(201);
    const w = (await c.req({ method: 'GET', url: `/v1/patients/${id}/week` })).json;
    expect(w.reminders).toEqual({ due: 7, done: 3, before: { due: 7, done: 1 } });
    expect(w.readings).toEqual([{ kind: 'BLOOD_GLUCOSE', unit: 'mg/dL', count: 2, mean: 125, mean2: null, before: { count: 1, mean: 150, mean2: null } }]);
  });

  it('lets a plan be tried on the test version only', async () => {
    const { c } = await patient(live);
    expect((await tryPlan(c, 'GOLD')).status).toBe(403);
    // The database refuses as well, whatever the API says.
    const refused = await withContext(live.services.db, { userId: c.userId, demoMode: false }, (tx) => tx.execute(sql`select app.demo_try_plan('GOLD')`)).catch((e) => e.cause ?? e);
    expect(refused.message).toBe('NOT_ALLOWED');
    expect((await c.req({ method: 'GET', url: '/v1/billing/entitlements' })).json.effectivePlan).toBe('SILVER');
  });

  it('describes every plan with the numbers the server uses', async () => {
    const { c } = await patient();
    const plans = (await c.req({ method: 'GET', url: '/v1/billing/plans?platform=web' })).json as { code: string; allowance: Record<string, unknown>; benefits: { key: string }[] }[];
    const of = (code: string) => plans.find((p) => p.code === code)!;
    expect(of('SILVER').allowance).toMatchObject({ reminders: 3, familyDay: false, weeklySummary: false, woundReport: false, questionsPerWeek: 50, assistant: 'BASIC' });
    expect(of('GOLD').allowance).toMatchObject({ reminders: null, familyDay: true, weeklySummary: true, woundReport: true, questionsPerWeek: 150, assistant: 'ADVANCED' });
    // Nothing is promised that does not exist.
    for (const p of plans) for (const b of p.benefits) expect(['profile', 'reminders', 'assistant', 'care', 'family_day', 'family', 'weekly', 'wound_report', 'fee']).toContain(b.key);
  });
});

describe("the app's fee on a visit", () => {
  it('is set by finance, follows the plan, is paid with the visit and given back with it', async () => {
    const boss = await signUp(app, { role: 'PATIENT' });
    const setFee = (c: Client, plan: string, serviceFeeBps: number | null) => c.req({ method: 'PUT', url: `/v1/admin/finance/plans/${plan}/fee`, body: { serviceFeeBps } });
    expect((await setFee(boss, 'SILVER', 500)).status).toBe(403);
    await grantRole(boss.userId, 'ADMIN');
    for (const [plan, bps] of [['SILVER', 500], ['GOLD', 250], ['PLATINUM', 0]] as const) expect((await setFee(boss, plan, bps)).status).toBe(200);
    expect((await setFee(boss, 'GOLD', 2001)).status).toBe(400);
    expect((await owner.query("select metadata from app.audit_log where action = 'billing.plan_fee.changed' and actor_user_id = $1", [boss.userId])).rowCount).toBe(3);

    const doctor = await signUp(app, { role: 'DOCTOR', name: 'Fee Doctor' });
    await doctor.req({ method: 'PUT', url: '/v1/provider/me', body: { providerType: 'DOCTOR', displayNameAr: 'د. رسوم', displayNameEn: 'Dr. Fee', gender: 'FEMALE', specialty: 'DERMATOLOGY', yearsExperience: 10, governorate: 'CAIRO', city: 'Nasr City', feePiasters: 45000 } });
    await owner.query("update app.provider_profiles set verification_status = 'APPROVED', verified_at = now(), availability_status = 'ACCEPTING_NEW_PATIENTS' where user_id = $1", [doctor.userId]);
    await doctor.req({ method: 'PUT', url: '/v1/provider/me/working-hours', body: { slots: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 540, endMinute: 900 })) } });
    const offers = await doctor.req({ method: 'PUT', url: '/v1/provider/me/offerings', body: { offerings: [{ kind: 'DOCTOR_CLINIC', durationMinutes: 30, pricePiasters: 45000, clinicAddressAr: 'عيادة اختبار، القاهرة', clinicAddressEn: 'Test clinic, Cairo' }] } });
    expect(offers.status, JSON.stringify(offers.json)).toBe(200);

    const { c, id } = await patient();
    const option = async () => (await c.req({ method: 'GET', url: `/v1/providers/${doctor.userId}` })).json.bookingOptions[0];
    // 5% of 450 is 22.5: whole pounds, so 23.
    expect(await option()).toMatchObject({ pricePiasters: 45000, serviceFeePiasters: 2300, standardFeePiasters: 2300 });
    await tryPlan(c, 'GOLD');
    const o = await option();
    expect(o).toMatchObject({ serviceFeePiasters: 1100, standardFeePiasters: 2300 });
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const slot = (await c.req({ method: 'GET', url: `/v1/providers/${doctor.userId}/availability?kind=DOCTOR_CLINIC&offeringId=${o.offeringId}&from=${day}&days=3` })).json.slots[0];
    const booked = await c.req({ method: 'POST', url: '/v1/appointments', body: { kind: 'DOCTOR_CLINIC', providerUserId: doctor.userId, patientId: id, offeringId: o.offeringId, startsAt: slot.startsAt } });
    expect(booked.json, JSON.stringify(booked.json)).toMatchObject({ pricePiasters: 45000, serviceFeePiasters: 1100 });
    // Fixed at booking: a later plan or fee does not change it. The clinician sees their own price only.
    await tryPlan(c, 'SILVER');
    const yes = await doctor.req({ method: 'POST', url: `/v1/appointments/${booked.json.id}/respond`, body: { accept: true } });
    expect(yes.json).toMatchObject({ status: 'CONFIRMED', pricePiasters: 45000, serviceFeePiasters: 0 });
    const pay = await c.req({ method: 'POST', url: `/v1/appointments/${booked.json.id}/pay` });
    expect(pay.status, JSON.stringify(pay.json)).toBe(200);
    expect((await c.req({ method: 'POST', url: `/v1/payments/test-card/${pay.json.paymentId}`, body: { outcome: 'APPROVED' } })).status).toBe(200);
    expect((await owner.query('select amount_piasters from app.payments where appointment_id = $1', [booked.json.id])).rows).toEqual([{ amount_piasters: 46100 }]);
    await c.req({ method: 'POST', url: `/v1/appointments/${booked.json.id}/cancel`, body: {} });
    expect((await owner.query('select amount_piasters from app.refunds where appointment_id = $1', [booked.json.id])).rows).toEqual([{ amount_piasters: 46100 }]);
  });
});
