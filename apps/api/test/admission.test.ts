import { crc32, deflateSync } from 'node:zlib';
import { INVITE_ALPHABET, normalizeInviteCode, readNationalId, REGISTER_LINKS } from '@ghayarly/shared';
import type { FastifyInstance } from 'fastify';
import * as jpeg from 'jpeg-js';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileSignals, processPaper } from '../src/lib/paper-images';
import { runPaperPurge } from '../src/modules/admission/routes';
import { createTestServer, grantRole, makeInvite, ORIGIN, ownerPool, PASSWORD, signUp, type Client } from './helpers';
import { approvePapers, imageBody, picture, putPicture, sendPhoto, sendSelfie } from './paper-fixtures';
import { testJpeg, withSegments } from './wound-fixtures';

/** Joining as a doctor or a nurse (migration 0038, ADR 0031), including the ways someone could try to get around it. */
let app: FastifyInstance;
let owner: pg.Pool;
let appPool: pg.Pool;
let admin: Client;
let reviewer: Client;
let support: Client;

beforeAll(async () => {
  app = await createTestServer();
  owner = ownerPool();
  appPool = new pg.Pool({ connectionString: process.env.DATABASE_URL_APP });
  [admin, reviewer, support] = await Promise.all([signUp(app, { name: 'Owner' }), signUp(app, { name: 'Reviewer' }), signUp(app, { name: 'Support' })]);
  await grantRole(admin.userId, 'ADMIN');
  await grantRole(reviewer.userId, 'CLINICAL_REVIEWER');
  await grantRole(support.userId, 'SUPPORT');
});
afterAll(async () => {
  await owner.end();
  await appPool.end();
  await app.close();
});

const role = (c: Client, r: string, code?: string) => c.req({ method: 'POST', url: '/v1/me/roles', body: { role: r, code } });
const as = async <T>(userId: string, fn: (q: (text: string, values?: unknown[]) => Promise<pg.QueryResult>) => Promise<T>): Promise<T> => {
  const c = await appPool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('app.user_id', $1, true)", [userId]);
    return await fn((text, values) => c.query(text, values));
  } finally {
    await c.query('rollback');
    c.release();
  }
};
const profileOf = (type: 'DOCTOR' | 'NURSE', o: Record<string, unknown> = {}) => ({
  providerType: type, displayNameAr: 'متقدم تجربة', displayNameEn: 'Test Applicant', gender: 'MALE', yearsExperience: 8, governorate: 'CAIRO', city: 'Nasr City',
  ...(type === 'DOCTOR' ? { specialty: 'GENERAL_SURGERY' } : {}), ...o,
});
let serial = 1000;
const nationalId = (birth = '2880315', gov = '01', sex = '1') => `${birth}${gov}${String(++serial).slice(-3)}${sex}7`;
const KINDS = { DOCTOR: ['NATIONAL_ID', 'MEDICAL_LICENSE', 'MEDICAL_DEGREE'], NURSE: ['NATIONAL_ID', 'NURSING_LICENSE'] } as const;
const nextYear = `${new Date().getFullYear() + 2}-01-31`;

type Mine = { credentials: { id: string; kind: string; status: string; files: { id: string; part: string }[] }[]; missingPapers: string[]; canSubmit: boolean; canWithdraw: boolean; selfie: { id: string } | null; profile: { verificationStatus: string } };
const mine = async (c: Client): Promise<Mine> => (await c.req({ method: 'GET', url: '/v1/provider/me' })).json;
async function apply(type: 'DOCTOR' | 'NURSE', o: { id?: string; licence?: string; expires?: string | null; profile?: Record<string, unknown>; submit?: boolean } = {}) {
  const c = await signUp(app, { role: type, name: 'Applicant' });
  expect((await c.req({ method: 'PUT', url: '/v1/provider/me', body: profileOf(type, o.profile) })).status).toBe(200);
  for (const kind of KINDS[type]) {
    const identifier = kind === 'NATIONAL_ID' ? (o.id ?? nationalId()) : kind.endsWith('LICENSE') ? (o.licence ?? `L-${++serial}`) : `D-${++serial}`;
    const r = await c.req({ method: 'POST', url: '/v1/provider/me/credentials', body: { kind, issuer: 'Test authority', identifier, expiresOn: o.expires === undefined ? nextYear : o.expires } });
    expect(r.status).toBe(201);
    const id = (r.json as Mine).credentials.find((x) => x.kind === kind)!.id;
    for (const r of await Promise.all((kind === 'NATIONAL_ID' ? ['FRONT', 'BACK'] : ['FRONT']).map((part) => putPicture(c, id, part)))) expect(r.status).toBe(200);
  }
  await sendSelfie(c);
  await sendPhoto(c);
  if (o.submit !== false) expect((await c.req({ method: 'POST', url: '/v1/provider/me/submit', body: { declaration: true } })).status).toBe(200);
  return c;
}
const detail = async (userId: string, who = reviewer) => (await who.req({ method: 'GET', url: `/v1/admin/providers/${userId}` })).json;
const decideAll = async (userId: string) =>
  (await approvePapers(reviewer, userId)) ?? (await reviewer.req({ method: 'POST', url: `/v1/admin/providers/${userId}/decision`, body: { decision: 'APPROVE' } }));

describe('invite codes', () => {
  it('nobody becomes a doctor or a nurse without a code', async () => {
    const patient = await signUp(app, { role: 'PATIENT' });
    for (const r of ['DOCTOR', 'NURSE']) {
      const none = await role(patient, r);
      expect([none.status, none.json.error.code]).toEqual([422, 'INVITE_REQUIRED']);
      const wrong = await role(patient, r, 'ABCD-2345');
      expect([wrong.status, wrong.json.error.code]).toEqual([422, 'INVITE_INVALID']);
      expect((await role(patient, r, 'x')).json.error.code).toBe('INVITE_INVALID');
    }
    expect((await patient.req({ method: 'GET', url: '/v1/me' })).json.roles).toEqual(['PATIENT']);
    expect((await patient.req({ method: 'GET', url: '/v1/provider/me' })).status).toBe(403);
    // Refused attempts are recorded, without the text that was typed.
    const log = await owner.query("select metadata from app.audit_log where actor_user_id = $1 and action = 'clinician.invite.refused'", [patient.userId]);
    expect(log.rowCount).toBe(4);
    expect(JSON.stringify(log.rows)).not.toContain('2345');
  });

  it('nor by writing to the database as the application', async () => {
    const patient = await signUp(app, { role: 'PATIENT' });
    for (const r of ['DOCTOR', 'NURSE']) {
      await expect(as(patient.userId, (q) => q('insert into app.user_roles (user_id, role, granted_by_user_id) values ($1, $2, $1)', [patient.userId, r]))).rejects.toThrow(/row-level security/);
      // Not even the owner of the company can hand the role out without a code.
      await expect(as(admin.userId, (q) => q('insert into app.user_roles (user_id, role, granted_by_user_id) values ($1, $2, $3)', [patient.userId, r, admin.userId]))).rejects.toThrow(/row-level security/);
    }
    await expect(as(patient.userId, (q) => q("insert into app.clinician_invites (code_hash, code_hint, provider_type, place, max_uses, expires_at) values (repeat('a', 64), 'AA', 'DOCTOR', 'me', 1, now() + interval '1 day')"))).rejects.toThrow(/permission denied/);
    await expect(as(patient.userId, (q) => q("select app.clinician_invite_create(repeat('a', 64), 'AA', 'DOCTOR', 'me', 1, 5)"))).rejects.toThrow(/NOT_ALLOWED/);
    // The stored form of a code cannot be read by the application at all.
    await expect(as(admin.userId, (q) => q('select code_hash from app.clinician_invites'))).rejects.toThrow(/permission denied/);
    expect((await as(patient.userId, (q) => q('select id from app.clinician_invites'))).rowCount).toBe(0);
  });

  it('the owner makes a code for a hospital; it is shown once and works however it is typed', async () => {
    const made = await admin.req({ method: 'POST', url: '/v1/admin/invites', body: { providerType: 'NURSE', place: 'مستشفى التجربة', maxUses: 2, days: 7 } });
    expect(made.status).toBe(201);
    expect(made.json.code).toMatch(new RegExp(`^[${INVITE_ALPHABET}]{4}-[${INVITE_ALPHABET}]{4}$`));
    expect(made.json).toMatchObject({ status: 'ACTIVE', usedCount: 0, maxUses: 2, hint: made.json.code.slice(-2) });
    const list = await admin.req({ method: 'GET', url: '/v1/admin/invites' });
    expect(JSON.stringify(list.json)).not.toContain(made.json.code);
    expect(JSON.stringify(list.json)).not.toContain(made.json.code.replace('-', ''));

    const doctor = await signUp(app);
    const other = await role(doctor, 'DOCTOR', made.json.code);
    expect([other.status, other.json.error.code]).toEqual([422, 'INVITE_OTHER_PROFESSION']);

    const typed = ` ${made.json.code.toLowerCase().replace('-', ' ').replace(/[2-9]/g, (d: string) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]!)} `;
    const [a, b, c] = await Promise.all([signUp(app), signUp(app), signUp(app)]);
    const ok = await role(a, 'NURSE', typed);
    expect(ok.status).toBe(200);
    expect(ok.json.roles).toEqual(['NURSE']);
    // Coming back later needs no code and uses nothing up.
    expect((await role(a, 'NURSE')).status).toBe(200);
    expect((await role(b, 'NURSE', made.json.code)).status).toBe(200);
    expect((await role(c, 'NURSE', made.json.code)).json.error.code).toBe('INVITE_INVALID');
    const after = (await admin.req({ method: 'GET', url: '/v1/admin/invites' })).json.find((i: { id: string }) => i.id === made.json.id);
    expect(after).toMatchObject({ status: 'USED', usedCount: 2 });
    expect(after.people.map((p: { userId: string }) => p.userId).sort()).toEqual([a.userId, b.userId].sort());
  });

  it('a single-use code used by two people at the same moment lets one in', async () => {
    const code = await makeInvite('DOCTOR');
    const people = await Promise.all([signUp(app), signUp(app), signUp(app)]);
    const results = await Promise.all(people.map((p) => role(p, 'DOCTOR', code)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('refuses expired and cancelled codes, with the same answer', async () => {
    const person = await signUp(app);
    expect((await role(person, 'DOCTOR', await makeInvite('DOCTOR', { expired: true }))).json.error.code).toBe('INVITE_INVALID');
    const made = await admin.req({ method: 'POST', url: '/v1/admin/invites', body: { providerType: 'DOCTOR', place: 'Clinic' } });
    expect((await admin.req({ method: 'POST', url: `/v1/admin/invites/${made.json.id}/revoke` })).json.status).toBe('REVOKED');
    expect((await role(person, 'DOCTOR', made.json.code)).json.error.code).toBe('INVITE_INVALID');
    expect((await admin.req({ method: 'POST', url: `/v1/admin/invites/${made.json.id}/revoke` })).status).toBe(404);
  });

  it('only the owner makes, lists or cancels codes', async () => {
    const nurse = await signUp(app, { role: 'NURSE' });
    for (const c of [reviewer, support, nurse]) {
      expect((await c.req({ method: 'GET', url: '/v1/admin/invites' })).status).toBe(403);
      expect((await c.req({ method: 'POST', url: '/v1/admin/invites', body: { providerType: 'DOCTOR', place: 'Clinic' } })).status).toBe(403);
    }
    expect((await admin.req({ method: 'POST', url: '/v1/admin/invites', body: { providerType: 'DOCTOR', place: 'Clinic', days: 365 } })).status).toBe(400);
  });

  it('one account holds one profession, whatever codes it has', async () => {
    const nurse = await signUp(app, { role: 'NURSE' });
    const r = await role(nurse, 'DOCTOR', await makeInvite('DOCTOR'));
    expect([r.status, r.json.error.code]).toEqual([422, 'ONE_PROFESSION_PER_ACCOUNT']);
    const doctor = await signUp(app, { role: 'DOCTOR' });
    expect((await role(doctor, 'NURSE', await makeInvite('NURSE'))).json.error.code).toBe('ONE_PROFESSION_PER_ACCOUNT');
    await expect(owner.query("insert into app.user_roles (user_id, role) values ($1, 'DOCTOR')", [nurse.userId])).rejects.toThrow(/user_roles_one_profession/);
    // Being a patient as well is fine.
    expect((await role(nurse, 'PATIENT')).json.roles.sort()).toEqual(['NURSE', 'PATIENT']);
    // Losing the profession does not open the other one: the professional file stays what it was.
    expect((await nurse.req({ method: 'PUT', url: '/v1/provider/me', body: profileOf('NURSE') })).status).toBe(200);
    await owner.query("update app.user_roles set revoked_at = now() where user_id = $1 and role = 'NURSE'", [nurse.userId]);
    expect((await role(nurse, 'DOCTOR', await makeInvite('DOCTOR'))).json.error.code).toBe('ONE_PROFESSION_PER_ACCOUNT');
    expect((await role(nurse, 'NURSE')).json.error.code).toBe('INVITE_REQUIRED');
    expect((await role(nurse, 'NURSE', await makeInvite('NURSE'))).json.roles).toContain('NURSE');
  });

  it('guessing is slowed down', async () => {
    const person = await signUp(app);
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await role(person, 'DOCTOR', 'ABCD-EFGH')).status;
    expect(last).toBe(429);
  });

  it('reads codes the way people write them', () => {
    expect(normalizeInviteCode('ab2c-٣٤٥k')).toBe('AB2C345K');
    expect(normalizeInviteCode('AB2C 345')).toBeNull();
    expect(normalizeInviteCode('AB0C-345K')).toBeNull();
  });
});

describe('the application', () => {
  it('a code only opens the application: no patients, no visits, no records before approval', async () => {
    const doctor = await apply('DOCTOR');
    for (const url of ['/v1/dashboard/clinician', '/v1/clinician/patients', '/v1/provider/me/reviews', '/v1/provider/me/appointments']) {
      const r = await doctor.req({ method: 'GET', url });
      expect([url, r.status, r.json.error?.code]).toEqual([url, 403, 'CLINICIAN_NOT_APPROVED']);
    }
    expect((await decideAll(doctor.userId)).json.status).toBe('APPROVED');
    expect((await doctor.req({ method: 'GET', url: '/v1/dashboard/clinician' })).status).toBe(200);
    // Taking the approval away closes the door again at once.
    await admin.req({ method: 'POST', url: `/v1/admin/providers/${doctor.userId}/decision`, body: { decision: 'SUSPEND', reason: 'Test' } });
    expect((await doctor.req({ method: 'GET', url: '/v1/dashboard/clinician' })).json.error.code).toBe('CLINICIAN_NOT_APPROVED');
  });

  it('cannot be sent without every picture, the picture of the person and their statement', async () => {
    const c = await signUp(app, { role: 'NURSE' });
    await c.req({ method: 'PUT', url: '/v1/provider/me', body: profileOf('NURSE') });
    const submit = (body: unknown = { declaration: true }) => c.req({ method: 'POST', url: '/v1/provider/me/submit', body });
    expect((await submit()).json.error.code).toBe('REQUIRED_CREDENTIALS_MISSING');
    for (const kind of KINDS.NURSE) await c.req({ method: 'POST', url: '/v1/provider/me/credentials', body: { kind, issuer: 'Test', identifier: kind === 'NATIONAL_ID' ? nationalId() : `L-${++serial}` } });
    const missing = await submit();
    expect([missing.json.error.code, missing.json.error.details.detail]).toEqual(['PAPERS_MISSING', 'NATIONAL_ID:BACK,NATIONAL_ID:FRONT,NURSING_LICENSE:FRONT,SELFIE,PHOTO']);
    const m = await mine(c);
    expect(m.canSubmit).toBe(false);
    const [id, licence] = [m.credentials.find((x) => x.kind === 'NATIONAL_ID')!.id, m.credentials.find((x) => x.kind === 'NURSING_LICENSE')!.id];
    await putPicture(c, id, 'FRONT');
    await putPicture(c, id, 'BACK');
    expect((await putPicture(c, licence, 'BACK')).status).toBe(422);
    await putPicture(c, licence, 'FRONT');
    expect((await mine(c)).missingPapers).toEqual(['SELFIE', 'PHOTO']);
    await sendPhoto(c);
    expect((await mine(c)).missingPapers).toEqual(['SELFIE']);
    // No number asked for → no picture accepted.
    const old = await c.req({ method: 'PUT', url: '/v1/provider/me/selfie', body: imageBody(picture()) });
    expect(old.json.error.code).toBe('SELFIE_CODE_EXPIRED');
    const code = await sendSelfie(c);
    expect(code).toMatch(/^\d{4}$/);
    // The number works once.
    expect((await c.req({ method: 'PUT', url: '/v1/provider/me/selfie', body: imageBody(picture()) })).json.error.code).toBe('SELFIE_CODE_EXPIRED');
    expect((await submit({})).json.error.code).toBe('DECLARATION_REQUIRED');
    expect((await submit()).json.profile.verificationStatus).toBe('SUBMITTED');
    expect((await detail(c.userId)).review.selfie.code).toBe(code);
  });

  it('an expired number is refused', async () => {
    const c = await signUp(app, { role: 'NURSE' });
    await c.req({ method: 'PUT', url: '/v1/provider/me', body: profileOf('NURSE') });
    await c.req({ method: 'POST', url: '/v1/provider/me/selfie-code' });
    await owner.query("update app.selfie_codes set expires_at = now() - interval '1 second' where user_id = $1", [c.userId]);
    expect((await c.req({ method: 'PUT', url: '/v1/provider/me/selfie', body: imageBody(picture()) })).json.error.code).toBe('SELFIE_CODE_EXPIRED');
  });

  it('is locked while it is with us; its owner can take it back until someone starts on it', async () => {
    const c = await apply('DOCTOR');
    const m = await mine(c);
    const licence = m.credentials.find((x) => x.kind === 'MEDICAL_LICENSE')!;
    const locked = async () => {
      expect((await putPicture(c, licence.id, 'FRONT')).json.error.code).toBe('SUBMISSION_LOCKED');
      expect((await c.req({ method: 'DELETE', url: `/v1/provider/me/credentials/${licence.id}` })).json.error.code).toBe('SUBMISSION_LOCKED');
      expect((await c.req({ method: 'PUT', url: `/v1/provider/me/credentials/${licence.id}`, body: { kind: 'MEDICAL_LICENSE', issuer: 'X authority', identifier: 'other' } })).json.error.code).toBe('SUBMISSION_LOCKED');
      expect((await c.req({ method: 'PUT', url: '/v1/provider/me', body: profileOf('DOCTOR', { displayNameEn: 'Somebody Else' }) })).json.error.code).toBe('SUBMISSION_LOCKED');
    };
    await locked();
    expect(m.canWithdraw).toBe(true);
    expect((await c.req({ method: 'POST', url: '/v1/provider/me/withdraw' })).json.profile.verificationStatus).toBe('DRAFT');
    expect((await putPicture(c, licence.id, 'FRONT')).status).toBe(200);
    expect((await c.req({ method: 'POST', url: '/v1/provider/me/submit', body: { declaration: true } })).status).toBe(200);
    await reviewer.req({ method: 'POST', url: `/v1/admin/providers/${c.userId}/decision`, body: { decision: 'START_REVIEW' } });
    await locked();
    expect((await c.req({ method: 'POST', url: '/v1/provider/me/withdraw' })).json.error.code).toBe('INVALID_VERIFICATION_TRANSITION');
  });

  it('a rejected paper is corrected and sent again', async () => {
    const c = await apply('NURSE');
    const licence = (await detail(c.userId)).credentials.find((x: { kind: string }) => x.kind === 'NURSING_LICENSE');
    await reviewer.req({ method: 'POST', url: `/v1/admin/credentials/${licence.id}/decision`, body: { status: 'REJECTED', note: 'الصورة غير واضحة' } });
    await reviewer.req({ method: 'POST', url: `/v1/admin/providers/${c.userId}/decision`, body: { decision: 'REQUEST_CHANGES', reason: 'صورة الترخيص غير واضحة' } });
    expect((await mine(c)).canSubmit).toBe(false);
    await c.req({ method: 'PUT', url: `/v1/provider/me/credentials/${licence.id}`, body: { kind: 'NURSING_LICENSE', issuer: 'Test authority', identifier: licence.identifier, expiresOn: nextYear } });
    await putPicture(c, licence.id, 'FRONT');
    expect((await mine(c)).canSubmit).toBe(true);
    expect((await c.req({ method: 'POST', url: '/v1/provider/me/submit', body: { declaration: true } })).status).toBe(200);
    expect((await decideAll(c.userId)).json.status).toBe('APPROVED');
  });

  it('nobody can add, see or remove pictures of someone else', async () => {
    const [a, b] = await Promise.all([apply('NURSE', { submit: false }), signUp(app, { role: 'DOCTOR' })]);
    const m = await mine(a);
    const file = m.credentials[0]!.files[0]!;
    expect((await putPicture(b, m.credentials[0]!.id, 'FRONT')).status).toBe(404);
    const get = (c: Client, id: string) => app.inject({ method: 'GET', url: `/v1/provider-files/${id}`, headers: { origin: ORIGIN, cookie: c.cookie } });
    expect((await get(a, file.id)).statusCode).toBe(200);
    const patient = await signUp(app, { role: 'PATIENT' });
    // Support staff can see the queue, not the pictures.
    for (const c of [b, patient, support]) expect((await get(c, file.id)).statusCode).toBe(404);
    const seen = await get(reviewer, m.selfie!.id);
    expect(seen.statusCode).toBe(200);
    expect(seen.headers['content-type']).toBe('image/jpeg');
    expect(seen.headers['cache-control']).toContain('no-store');
    const log = await owner.query("select count(*)::int as n from app.audit_log where actor_user_id = $1 and entity_id = $2 and action = 'admin.provider_file.viewed'", [reviewer.userId, a.userId]);
    expect(log.rows[0].n).toBe(1);
    expect((await as(b.userId, (q) => q('delete from app.provider_files where id = $1', [file.id]))).rowCount).toBe(0);
    await expect(as(b.userId, (q) => q("insert into app.provider_files (provider_user_id, credential_id, part, bytes, width, height, sha256, original_sha256) values ($1, $2, 'BACK', decode(repeat('00', 200), 'hex'), 10, 10, repeat('a', 64), repeat('a', 64))", [b.userId, m.credentials[0]!.id]))).rejects.toThrow(/NOT_ALLOWED|foreign key/);
    const forSupport = await detail(a.userId, support);
    expect(forSupport.review).toMatchObject({ canSeePapers: false, selfie: null, checks: [] });
    expect(forSupport.credentials.every((x: { files: unknown[] }) => x.files.length === 0)).toBe(true);
  });
});

describe('the decision', () => {
  const approve = (id: string, body: Record<string, unknown>) => reviewer.req({ method: 'POST', url: `/v1/admin/credentials/${id}/decision`, body: { status: 'APPROVED', ...body } });

  it('needs the pictures on screen, a licence look-up and a paper that is still valid', async () => {
    const c = await apply('DOCTOR', { expires: '2024-01-31' });
    const d = await detail(c.userId);
    const licence = d.credentials.find((x: { kind: string }) => x.kind === 'MEDICAL_LICENSE');
    const seen = licence.files.map((f: { id: string }) => f.id);
    expect((await approve(licence.id, {})).json.error.code).toBe('PAPERS_CHANGED');
    expect((await approve(licence.id, { filesSeen: [licence.id] })).json.error.code).toBe('PAPERS_CHANGED');
    expect((await approve(licence.id, { filesSeen: seen, registerSource: 'SYNDICATE' })).json.error.code).toBe('CREDENTIAL_EXPIRED');
    expect(d.review.checks).toContainEqual({ code: 'EXPIRY', level: 'ALERT', kind: 'MEDICAL_LICENSE', detail: '2024-01-31' });
    await owner.query('update app.provider_credentials set expires_on = $2 where id = $1', [licence.id, nextYear]);
    expect((await approve(licence.id, { filesSeen: seen })).json.error.code).toBe('REGISTER_CHECK_REQUIRED');
    const ok = await approve(licence.id, { filesSeen: seen, registerSource: 'SYNDICATE', registerNote: 'ممارس عام، ساري' });
    expect(ok.json).toMatchObject({ status: 'APPROVED', registerSource: 'SYNDICATE', registerNote: 'ممارس عام، ساري' });
    const log = await owner.query("select metadata from app.audit_log where entity_id = $1 and action = 'provider.credential.approved'", [licence.id]);
    expect(log.rows[0].metadata).toMatchObject({ registerSource: 'SYNDICATE' });
  });

  it('refuses a paper without a picture and a person without their own picture, also below the API', async () => {
    const c = await apply('NURSE');
    await owner.query("delete from app.provider_files where provider_user_id = $1 and part = 'BACK'", [c.userId]);
    const d = await detail(c.userId);
    const id = d.credentials.find((x: { kind: string }) => x.kind === 'NATIONAL_ID');
    expect((await approve(id.id, { filesSeen: id.files.map((f: { id: string }) => f.id) })).json.error.code).toBe('PAPERS_MISSING');
    const other = await apply('NURSE');
    await owner.query("delete from app.provider_files where provider_user_id = $1 and part = 'SELFIE'", [other.userId]);
    const r = await decideAll(other.userId);
    expect([r.json.error.code, r.json.error.details.detail]).toEqual(['PAPERS_MISSING', 'SELFIE']);
    // An applicant cannot decide about themselves, whatever they send.
    await expect(as(other.userId, (q) => q("update app.provider_profiles set verification_status = 'APPROVED' where user_id = $1", [other.userId]))).rejects.toThrow(/INVALID_VERIFICATION_TRANSITION/);
    await expect(as(other.userId, (q) => q("update app.provider_credentials set status = 'APPROVED' where provider_user_id = $1", [other.userId]))).rejects.toThrow(/SUBMISSION_LOCKED|NOT_ALLOWED|APPROVED_CREDENTIAL_LOCKED/);
  });

  it('nobody is approved without the picture patients see, and it can be changed but not taken away', async () => {
    const c = await apply('NURSE');
    const reviewer = (await detail(c.userId)).review;
    expect(reviewer.photoId).toMatch(/^[0-9a-f-]{36}$/);
    // The reviewer sees it before the approval; another account does not.
    const photo = async (who: Client, id: string) => (await app.inject({ method: 'GET', url: `/v1/profile-photos/${id}`, headers: { cookie: who.cookie } })).statusCode;
    expect(await photo(admin, reviewer.photoId)).toBe(200);
    const stranger = await signUp(app, { role: 'PATIENT' });
    expect(await photo(stranger, reviewer.photoId)).toBe(404);
    // While the application is with us it can be changed, not removed.
    const remove = () => c.req({ method: 'DELETE', url: '/v1/me/photo' });
    expect((await remove()).json.error.code).toBe('PHOTO_REQUIRED');
    await sendPhoto(c);
    // Gone in some other way: the approval is refused, whatever the console shows.
    const saved = (await owner.query('delete from app.profile_photos where user_id = $1 returning *', [c.userId])).rows[0];
    const refused = await decideAll(c.userId);
    expect([refused.json.error.code, refused.json.error.details.detail]).toEqual(['PAPERS_MISSING', 'PHOTO']);
    await owner.query('insert into app.profile_photos (user_id, bytes, sha256, side) values ($1, $2, $3, $4)', [c.userId, saved.bytes, saved.sha256, saved.side]);
    const ok = await admin.req({ method: 'POST', url: `/v1/admin/providers/${c.userId}/decision`, body: { decision: 'APPROVE' } });
    expect(ok.json.status).toBe('APPROVED');
    const now = (await detail(c.userId)).review.photoId;
    expect(await photo(stranger, now)).toBe(200);
    expect((await remove()).json.error.code).toBe('PHOTO_REQUIRED');
    // Leaving altogether takes the picture along.
    await owner.query("insert into app.account_deletions (user_id, method, status, summary) values ($1, 'IN_APP', 'COMPLETED', '{}')", [c.userId]);
    expect((await owner.query('select 1 from app.profile_photos where user_id = $1', [c.userId])).rowCount).toBe(0);
    // A patient may still take their own away.
    await sendPhoto(stranger);
    expect((await stranger.req({ method: 'DELETE', url: '/v1/me/photo' })).status).toBe(200);
  });

  it('one ID card and one licence number belong to one person, however they are written', async () => {
    const id = nationalId();
    const licence = `AB-${++serial}`;
    const first = await apply('DOCTOR', { id, licence });
    expect((await decideAll(first.userId)).json.status).toBe('APPROVED');
    const second = await apply('DOCTOR', { id: id.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]!), licence: licence.toLowerCase().replace('-', ' ') });
    const d = await detail(second.userId);
    expect(d.review.checks.filter((x: { code: string }) => x.code === 'SAME_NUMBER').map((x: { kind: string; detail: string }) => [x.kind, x.detail])).toEqual([['NATIONAL_ID', 'APPROVED'], ['MEDICAL_LICENSE', 'APPROVED']]);
    expect((await decideAll(second.userId)).json.error.code).toBe('CREDENTIAL_NUMBER_IN_USE');
    await expect(owner.query("update app.provider_credentials set status = 'APPROVED' where provider_user_id = $1", [second.userId])).rejects.toThrow(/provider_credentials_one_holder/);
  });

  it('points out copied pictures, a wrong gender, impossible experience and small pictures', async () => {
    const a = await apply('NURSE', { submit: false });
    const shared = picture();
    const aId = (await mine(a)).credentials[0]!.id;
    await putPicture(a, aId, 'FRONT', shared);
    const b = await apply('DOCTOR', { submit: false, id: nationalId('3040315', '01', '2'), profile: { yearsExperience: 15 } });
    const bm = await mine(b);
    await putPicture(b, bm.credentials.find((x) => x.kind === 'MEDICAL_LICENSE')!.id, 'FRONT', shared);
    await putPicture(b, bm.credentials.find((x) => x.kind === 'MEDICAL_DEGREE')!.id, 'FRONT', picture(500, 400));
    const { checks, invite } = (await detail(b.userId)).review;
    expect(checks).toContainEqual({ code: 'SAME_PICTURE', level: 'ALERT', kind: 'MEDICAL_LICENSE', detail: 'OTHER_ACCOUNT' });
    expect(checks).toContainEqual({ code: 'NATIONAL_ID', level: 'ALERT', kind: 'NATIONAL_ID', detail: 'GENDER' });
    expect(checks).toContainEqual({ code: 'PICTURE_SIZE', level: 'LOOK', kind: 'MEDICAL_DEGREE', detail: '500×400' });
    expect(checks.find((x: { code: string }) => x.code === 'EXPERIENCE').level).toBe('ALERT');
    expect(checks.find((x: { code: string }) => x.code === 'AI_MARK').level).toBe('OK');
    expect(invite.place).toBe('Test hospital');
  });
});

describe('what a picture says about itself', () => {
  const app1 = (text: string) => {
    const body = Buffer.concat([Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'latin1'), Buffer.from(text, 'latin1')]);
    const head = Buffer.alloc(4);
    head.writeUInt16BE(0xffe1, 0);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, body]);
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const png = (extra: Buffer[]) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.alloc(13)), ...extra, chunk('IEND', Buffer.alloc(0))]);

  it('finds the standard mark of generated pictures and the names of generators and editors', () => {
    const base = testJpeg(400, 320);
    expect(fileSignals(base, 'image/jpeg')).toEqual([]);
    expect(fileSignals(withSegments(base, [app1('<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>')]), 'image/jpeg')).toEqual(['AI_MARK']);
    expect(fileSignals(withSegments(base, [app1('<xmp:CreatorTool>Adobe Photoshop 25.1 (Windows)</xmp:CreatorTool>')]), 'image/jpeg')).toEqual(['EDITOR:Photoshop']);
    // A camera's ordinary "Photoshop 3.0" data block is not an edit.
    expect(fileSignals(withSegments(base, [app1('Photoshop 3.0 8BIM')]), 'image/jpeg')).toEqual([]);
    expect(fileSignals(png([chunk('tEXt', Buffer.from('parameters\0a doctor certificate, Steps: 20', 'latin1'))]), 'image/png')).toEqual(['AI_MARK']);
    expect(fileSignals(png([chunk('zTXt', Buffer.concat([Buffer.from('Software\0\0', 'latin1'), deflateSync(Buffer.from('Made with Midjourney v7'))]))]), 'image/png')).toEqual(['AI_MARK']);
    expect(fileSignals(png([chunk('tEXt', Buffer.from('Software\0GIMP 2.10', 'latin1'))]), 'image/png')).toEqual(['EDITOR:GIMP']);
  });

  it('is shown to the reviewer, while the stored picture keeps nothing of the file', async () => {
    const c = await apply('NURSE', { submit: false });
    const cred = (await mine(c)).credentials.find((x) => x.kind === 'NURSING_LICENSE')!;
    const marked = withSegments(picture(), [app1('Made with Google AI secret-location-tag')]);
    await putPicture(c, cred.id, 'FRONT', marked);
    expect((await detail(c.userId)).review.checks).toContainEqual({ code: 'AI_MARK', level: 'ALERT', kind: 'NURSING_LICENSE', detail: 'FRONT' });
    const stored = await owner.query("select bytes from app.provider_files where credential_id = $1", [cred.id]);
    expect(stored.rows[0].bytes.includes('secret-location-tag')).toBe(false);
  });

  it('keeps pictures readable and refuses what is not a picture', async () => {
    const big = processPaper(testJpeg(3000, 2000));
    expect([big.width, big.height]).toEqual([2000, 1333]);
    expect(jpeg.decode(big.bytes).width).toBe(2000);
    const c = await apply('NURSE', { submit: false });
    const id = (await mine(c)).credentials[0]!.id;
    expect((await putPicture(c, id, 'FRONT', Buffer.from('%PDF-1.7 '.padEnd(400, 'x')))).json.error.code).toBe('IMAGE_TYPE_INVALID');
    expect((await putPicture(c, id, 'FRONT', testJpeg(200, 900))).json.error.code).toBe('IMAGE_TOO_SMALL');
    expect((await putPicture(c, id, 'FRONT', testJpeg(600, 600).subarray(0, 900))).json.error.code).toBe('IMAGE_UNREADABLE');
  });

  it('reads the structure of an Egyptian ID number without claiming it is real', () => {
    expect(readNationalId('29001011234567')).toEqual({ birthDate: '1990-01-01', gender: 'FEMALE' });
    expect(readNationalId('٣٠٤٠٢٢٩٠١٠٠١١٧')).toEqual({ birthDate: '2004-02-29', gender: 'MALE' });
    for (const bad of ['19001011234567', '29002301234567', '29001019934567', '2900101123456', 'A12345678', '39901011234567']) expect(readNationalId(bad)).toBeNull();
    expect(REGISTER_LINKS.DOCTOR[0]!.url).toMatch(/^https:\/\/www\.ems\.org\.eg\//);
  });
});

describe('AI second look', () => {
  const start = (userId: string, who = reviewer) => who.req({ method: 'POST', url: `/v1/admin/providers/${userId}/ai-check` });
  // Two switches, both off after installation: the feature flag and the route in the AI console.
  const flag = async (on: boolean) => {
    await owner.query("update app.feature_flags set enabled = $1 where key = 'staff.paper_check'", [on]);
    await owner.query("update app.ai_routes set enabled = $1 where key = 'staff.paper_check'", [on]);
  };

  it('is off, says so, and never decides', async () => {
    const c = await apply('DOCTOR');
    expect((await detail(c.userId)).review.ai).toEqual({ blocked: 'FEATURE_DISABLED', latest: null });
    expect((await start(c.userId)).json.error.code).toBe('FEATURE_DISABLED');
    await flag(true);
    try {
      expect((await detail(c.userId)).review.ai.blocked).toBeNull();
      expect((await start(c.userId, support)).status).toBe(403);
      expect((await start(c.userId, c)).status).toBe(403);
      expect((await start(c.userId)).status).toBe(202);
      let latest;
      for (let i = 0; i < 50 && latest?.status !== 'DONE'; i++) {
        await new Promise((r) => setTimeout(r, 50));
        latest = (await detail(c.userId)).review.ai.latest;
      }
      expect(latest).toMatchObject({ status: 'DONE', simulated: true });
      expect(latest.result.papers.map((p: { paper: string }) => p.paper)).toEqual(['NATIONAL_ID:FRONT', 'NATIONAL_ID:BACK', 'MEDICAL_LICENSE:FRONT', 'MEDICAL_DEGREE:FRONT', 'SELFIE']);
      const after = await detail(c.userId);
      expect(after.profile.verificationStatus).toBe('SUBMITTED');
      expect(after.credentials.every((x: { status: string }) => x.status === 'PENDING')).toBe(true);
    } finally {
      await flag(false);
    }
  });

  it('never sends papers to a provider whose data terms were not approved', async () => {
    await flag(true);
    try {
      const r = await as(reviewer.userId, (q) => q("select app.provider_ai_check_blocked('{ANTHROPIC,OPENAI}'::app.ai_provider[]) as reason"));
      expect(r.rows[0].reason).toBe('AI_NO_ELIGIBLE_MODEL');
    } finally {
      await flag(false);
    }
  });
});

describe('keeping pictures only as long as they are needed', () => {
  const parts = async (userId: string) => (await owner.query("select coalesce(c.kind::text || ':', '') || f.part::text as p from app.provider_files f left join app.provider_credentials c on c.id = f.credential_id where f.provider_user_id = $1 order by 1", [userId])).rows.map((r) => r.p);

  it('drops the ID card and personal pictures 30 days after approval, and abandoned applications after 90', async () => {
    const approved = await apply('NURSE');
    expect((await decideAll(approved.userId)).json.status).toBe('APPROVED');
    const abandoned = await apply('NURSE', { submit: false });
    const waiting = await apply('NURSE');
    await runPaperPurge(app);
    expect(await parts(approved.userId)).toHaveLength(4);
    await owner.query("update app.provider_profiles set verified_at = now() - interval '31 days' where user_id = $1", [approved.userId]);
    await owner.query("update app.provider_files set created_at = now() - interval '91 days' where provider_user_id = any($1)", [[abandoned.userId, waiting.userId]]);
    await owner.query('alter table app.provider_profiles disable trigger user');
    await owner.query("update app.provider_profiles set updated_at = now() - interval '91 days' where user_id = any($1)", [[abandoned.userId, waiting.userId]]);
    await owner.query('alter table app.provider_profiles enable trigger user');
    expect(await runPaperPurge(app)).toBeGreaterThanOrEqual(7);
    expect(await parts(approved.userId)).toEqual(['NURSING_LICENSE:FRONT']);
    expect(await parts(abandoned.userId)).toEqual([]);
    // An application waiting for us is never emptied.
    expect(await parts(waiting.userId)).toHaveLength(4);
    // The approved nurse keeps working: approved papers need no picture again.
    expect((await approved.req({ method: 'GET', url: '/v1/dashboard/clinician' })).status).toBe(200);
  });

  it('deletes every picture with the account', async () => {
    const c = await apply('NURSE', { submit: false });
    expect(await parts(c.userId)).toHaveLength(4);
    const r = await c.req({ method: 'POST', url: '/v1/me/account-deletion', body: { confirmation: 'DELETE', password: PASSWORD } });
    expect([r.status, r.json]).toEqual([200, expect.anything()]);
    expect(await parts(c.userId)).toEqual([]);
  });
});
