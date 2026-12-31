/** ADR 0041: the doctor and the nurse of one patient know of each other; years of experience grow; a year with us counts. */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestServer, grantRole, ownerPool, signUp, type Client } from './helpers';

const owner = ownerPool();
let app: FastifyInstance;
let patient: { c: Client; id: string };
let doctor: Client;
let nurse: Client;
let oldNurse: Client;

async function clinician(type: 'DOCTOR' | 'NURSE', name: string, approved = true) {
  const c = await signUp(app, { role: type, name });
  const body = { providerType: type, displayNameAr: `م. ${name}`, displayNameEn: name, gender: 'FEMALE', ...(type === 'DOCTOR' ? { specialty: 'DERMATOLOGY' } : {}), yearsExperience: 15, governorate: 'CAIRO', city: 'Nasr City', feePiasters: 30000 };
  expect((await c.req({ method: 'PUT', url: '/v1/provider/me', body })).status).toBe(200);
  if (type === 'DOCTOR') await owner.query("insert into app.doctor_offerings (provider_user_id, kind, duration_minutes, price_piasters) values ($1, 'DOCTOR_HOME_VISIT', 30, 30000)", [c.userId]);
  if (approved) await owner.query("update app.provider_profiles set verification_status = 'APPROVED', verified_at = now() where user_id = $1", [c.userId]);
  return c;
}
async function newPatient(name: string) {
  const c = await signUp(app, { role: 'PATIENT', name });
  const p = await c.req({ method: 'POST', url: '/v1/patients', body: { displayName: name, dateOfBirth: '1975-03-03', sex: 'MALE', relationship: 'SELF', consentBasis: 'SELF', consentAttested: true, consentStatementVersion: 'v1' } });
  expect(p.status, JSON.stringify(p.json)).toBe(201);
  return { c, id: p.json.id as string };
}
/** A visit as it stands in the book, written by the owner of the database: who, when (hours from now), and how it ended. */
async function visit(who: Client, p: { c: Client; id: string }, hours: number, status: string, paid = true) {
  const home = (await owner.query('select provider_type as t from app.provider_profiles where user_id = $1', [who.userId])).rows[0].t === 'NURSE';
  const r = await owner.query(
    `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status, price_piasters, payment_status, service_id, offering_id,
       visit_governorate, visit_city, visit_address, contact_phone, respond_by, requested_at, completed_at)
     select 'BK-' || upper(substr(md5(random()::text), 1, 8)), $1::app.appointment_kind, $2, $3, $4, 'Team Tester', 'م', 'N', now() + make_interval(hours => $5), now() + make_interval(hours => $5) + interval '30 minutes', $6::app.appointment_status, 30000, $7,
       case when $8 then (select id from app.nursing_services limit 1) end, (select id from app.doctor_offerings where provider_user_id = $2 limit 1), 'CAIRO', 'Nasr City', '1 Test Street', '+201012345678',
       now() + interval '1 day', now(), case when $6 = 'COMPLETED' then now() end returning id`,
    [home ? 'NURSE_HOME_VISIT' : 'DOCTOR_HOME_VISIT', who.userId, p.id, p.c.userId, hours, status, paid ? 'PAID' : 'UNPAID', home],
  );
  return r.rows[0].id as string;
}
const team = (c: Client, id = patient.id) => c.req({ method: 'GET', url: `/v1/patients/${id}/care-team` });

beforeAll(async () => {
  app = await createTestServer();
  await owner.query(`insert into app.nursing_services (code, name_ar, name_en, description_ar, description_en, scope_ar, scope_en, duration_minutes, base_price_piasters, requires_clinical_authorization)
    values ('TEAM_TEST', 'اختبار', 'Team test', 'و', 'd', 'ن', 's', 30, 30000, false) on conflict (code) do nothing`);
  patient = await newPatient('Team Tester');
  doctor = await clinician('DOCTOR', 'Team Doctor');
  nurse = await clinician('NURSE', 'Current Nurse');
  oldNurse = await clinician('NURSE', 'Old Nurse');
});
afterAll(async () => {
  await owner.query('delete from app.discounts where min_years is not null');
  await app.close();
  await owner.end();
});

describe('who looks after a patient now', () => {
  it('says nothing to a clinician who does not treat the patient, or only asked to', async () => {
    expect((await team(doctor)).status).toBe(404);
    await visit(doctor, patient, 48, 'REQUESTED', false);
    expect((await team(doctor)).status).toBe(404);
    expect((await team((await newPatient('Someone Else')).c)).status).toBe(404);
  });

  it('shows the doctor the nurse of now with the number, never an earlier one, and says when there is none', async () => {
    await visit(doctor, patient, 72, 'CONFIRMED');
    expect((await team(doctor)).json).toMatchObject({ viewer: 'DOCTOR', visible: true, nurse: null, doctor: null, recommendation: null });
    await visit(oldNurse, patient, -24 * 40, 'COMPLETED');
    expect((await team(doctor)).json.nurse).toBe(null);
    await visit(oldNurse, patient, -24 * 10, 'COMPLETED');
    expect((await team(doctor)).json.nurse).toMatchObject({ userId: oldNurse.userId, phone: null });
    // The next booking takes over once it is paid for.
    const next = await visit(nurse, patient, 30, 'CONFIRMED', false);
    expect((await team(doctor)).json.nurse.userId).toBe(oldNurse.userId);
    await owner.query("update app.appointments set payment_status = 'PAID' where id = $1", [next]);
    expect((await nurse.req({ method: 'PUT', url: '/v1/provider/me/colleague-phone', body: { phone: '12' } })).status).toBeGreaterThanOrEqual(400);
    expect((await nurse.req({ method: 'PUT', url: '/v1/provider/me/colleague-phone', body: { phone: '010 1234 5678' } })).json).toEqual({ phone: '+201012345678' });
    expect((await team(doctor)).json.nurse).toMatchObject({ userId: nurse.userId, nameEn: 'Current Nurse', phone: '+201012345678', visitStatus: 'CONFIRMED' });
    expect((await owner.query("select count(*)::int as n from app.audit_log where action = 'care.colleague.viewed' and actor_user_id = $1", [doctor.userId])).rows[0].n).toBe(1);
  });

  it('tells the nurse about the doctor; the patient sees both without the numbers', async () => {
    await doctor.req({ method: 'PUT', url: '/v1/provider/me/colleague-phone', body: { phone: '+201112345678' } });
    expect((await team(nurse)).json).toMatchObject({ viewer: 'NURSE', nurse: null, doctor: { userId: doctor.userId, phone: '+201112345678' } });
    expect((await team(patient.c)).json).toMatchObject({ viewer: 'PATIENT', nurse: { userId: nurse.userId, phone: null }, doctor: { userId: doctor.userId, phone: null } });
    // The number itself is in no other answer a patient can ask for.
    expect(JSON.stringify((await patient.c.req({ method: 'GET', url: `/v1/providers/${nurse.userId}` })).json)).not.toContain('1012345678');
  });

  it('stops when the patient says so, and only they can', async () => {
    const set = (c: Client, visible: boolean) => c.req({ method: 'PUT', url: `/v1/patients/${patient.id}/care-team/visibility`, body: { visible } });
    expect((await set(doctor, false)).status).toBe(404);
    expect((await set(patient.c, false)).json).toMatchObject({ visible: false, nurse: { userId: nurse.userId } });
    expect((await team(doctor)).json).toMatchObject({ visible: false, nurse: null });
    expect((await team(nurse)).json).toMatchObject({ visible: false, doctor: null });
    await set(patient.c, true);
  });

  it('a suspended nurse is nobody’s nurse', async () => {
    await owner.query("update app.provider_profiles set verification_status = 'SUSPENDED' where user_id = $1", [nurse.userId]);
    expect((await team(doctor)).json.nurse.userId).toBe(oldNurse.userId);
    expect((await team(nurse)).status).toBe(404);
    await owner.query("update app.provider_profiles set verification_status = 'APPROVED' where user_id = $1", [nurse.userId]);
  });
});

describe('recommending a nurse', () => {
  const recommend = (c: Client, id: string, nurseUserId: string, note?: string) => c.req({ method: 'POST', url: `/v1/patients/${id}/nurse-recommendation`, body: { nurseUserId, note } });

  it('only by a doctor who treats the patient, only an approved nurse; the last one counts; it ends by itself or by the patient', async () => {
    const p = await newPatient('Needs Nurse');
    expect((await recommend(doctor, p.id, nurse.userId)).status).toBe(404);
    await visit(doctor, p, 100, 'CONFIRMED');
    expect((await recommend(nurse, p.id, oldNurse.userId)).status).toBe(403);
    expect((await recommend(doctor, p.id, doctor.userId)).json.error.code).toBe('CLINICIAN_NOT_AVAILABLE');
    expect((await recommend(doctor, p.id, (await clinician('NURSE', 'Not Yet', false)).userId)).json.error.code).toBe('CLINICIAN_NOT_AVAILABLE');
    expect((await recommend(doctor, p.id, oldNurse.userId)).status).toBe(201);
    const second = await recommend(doctor, p.id, nurse.userId, 'Lives close to you');
    expect(second.json).toMatchObject({ viewer: 'DOCTOR', nurse: null, recommendation: { nurse: { userId: nurse.userId }, note: 'Lives close to you' } });
    const seen = (await team(p.c, p.id)).json.recommendation;
    expect(seen).toMatchObject({ nurse: { nameEn: 'Current Nurse' }, doctorNameEn: 'Team Doctor' });
    // Nobody else closes it.
    expect((await patient.c.req({ method: 'DELETE', url: `/v1/nurse-recommendations/${seen.id}` })).status).toBe(404);
    expect((await p.c.req({ method: 'DELETE', url: `/v1/nurse-recommendations/${seen.id}` })).status).toBe(200);
    expect((await team(p.c, p.id)).json.recommendation).toBe(null);
    await recommend(doctor, p.id, nurse.userId);
    await visit(nurse, p, 130, 'REQUESTED', false);
    expect((await team(p.c, p.id)).json.recommendation).toBe(null);
  });
});

describe('years', () => {
  it('experience grows by a year with every year here, and saving the form does not start it again', async () => {
    const c = await clinician('DOCTOR', 'Growing Doctor');
    const mine = async () => (await c.req({ method: 'GET', url: '/v1/provider/me' })).json.profile;
    expect((await mine()).yearsExperience).toBe(15);
    await owner.query("update app.provider_profiles set experience_set_on = current_date - interval '1 year 3 days', created_at = now() - interval '1 year 3 days' where user_id = $1", [c.userId]);
    expect((await mine()).yearsExperience).toBe(16);
    expect((await patient.c.req({ method: 'GET', url: `/v1/providers/${c.userId}` })).json).toMatchObject({ yearsExperience: 16, yearsWithUs: 1 });
    const save = (yearsExperience: number) => c.req({ method: 'PUT', url: '/v1/provider/me', body: { providerType: 'DOCTOR', displayNameAr: 'م. Growing Doctor', displayNameEn: 'Growing Doctor', gender: 'FEMALE', specialty: 'DERMATOLOGY', yearsExperience, governorate: 'CAIRO', city: 'Nasr City', feePiasters: 30000 } });
    expect((await save(16)).json.profile).toMatchObject({ yearsExperience: 16, verificationStatus: 'APPROVED' });
    expect((await owner.query('select years_experience as y from app.provider_profiles where user_id = $1', [c.userId])).rows[0].y).toBe(15);
    // A new statement counts from today.
    const said = await save(20);
    expect(said.json.profile, JSON.stringify(said.json)).toMatchObject({ yearsExperience: 20 });
    expect((await owner.query('select years_experience as y, experience_set_on = (now() at time zone $2)::date as today from app.provider_profiles where user_id = $1', [c.userId, 'Africa/Cairo'])).rows[0]).toEqual({ y: 20, today: true });
    expect((await c.req({ method: 'GET', url: '/v1/me/membership' })).json).toMatchObject({ kind: 'DOCTOR', years: 1, experience: { said: 20, now: 20 } });
  });

  it('a discount for a year with us opens after the year, for that kind of member only', async () => {
    const admin = await signUp(app, { role: 'PATIENT', name: 'Catalogue Admin' });
    await grantRole(admin.userId, 'ADMIN');
    for (const [audience, value] of [['PATIENT', 10], ['DOCTOR', 15]] as const) {
      const made = await admin.req({ method: 'POST', url: '/v1/admin/catalog/discounts', body: { nameAr: 'سنة معنا', nameEn: 'A year with us', kind: 'PERCENT', value, scope: 'ALL', active: true, minYears: 1, audience } });
      expect(made.status, JSON.stringify(made.json)).toBe(201);
      expect(made.json).toMatchObject({ minYears: 1, audience });
    }
    const membership = async (c: Client) => (await c.req({ method: 'GET', url: '/v1/me/membership' })).json;
    const p = await newPatient('One Year');
    expect(await membership(p.c)).toMatchObject({ kind: 'PATIENT', years: 0, experience: null, offers: [{ value: 10, minYears: 1, open: false }] });
    const applies = async (c: Client) => {
      const { withContext } = await import('../src/db/client');
      const { sql } = await import('drizzle-orm');
      return withContext(app.services.db, { userId: c.userId, demoMode: false }, async (tx) => (await tx.execute<{ value: number }>(sql`select value from app.applicable_discounts(null) where min_years is not null`)).rows.map((r) => r.value));
    };
    expect(await applies(p.c)).toEqual([]);
    await owner.query(`update auth."user" set "createdAt" = now() - interval '1 year 1 day' where id = $1`, [p.c.userId]);
    expect(await membership(p.c)).toMatchObject({ years: 1, offers: [{ value: 10, open: true }] });
    expect(await applies(p.c)).toEqual([10]);
    await owner.query("update app.provider_profiles set created_at = now() - interval '2 years' where user_id = $1", [doctor.userId]);
    expect(await applies(doctor)).toEqual([15]);
    expect(await applies(nurse)).toEqual([]);
  });
});
