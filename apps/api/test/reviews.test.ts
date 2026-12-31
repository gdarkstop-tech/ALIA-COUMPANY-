import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import * as jpeg from 'jpeg-js';
import pg from 'pg';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { processProfilePhoto } from '../src/lib/profile-photo';
import { createTestServer, grantRole, ownerPool, signUp, type Client } from './helpers';
import { exifBlock, testJpeg, withSegments } from './wound-fixtures';

/** ADR 0028 — who may review whom, what each side can see, and what a profile photo may contain. */

const owner = ownerPool();
let app: FastifyInstance;
let doctor: Client;
let rival: Client;
let draftDoctor: Client;
let patient: Client;
let stranger: Client;
let admin: Client;
let commerce: Client;
let patientId: string;

const selfProfile = (c: Client, name: string) =>
  c.req({ method: 'POST', url: '/v1/patients', body: { displayName: name, dateOfBirth: '1980-01-01', sex: 'FEMALE', relationship: 'SELF', consentBasis: 'SELF', consentAttested: true, consentStatementVersion: 'v1' } });

async function clinician(name: string, approved = true) {
  const c = await signUp(app, { role: 'DOCTOR', name });
  const r = await c.req({ method: 'PUT', url: '/v1/provider/me', body: { providerType: 'DOCTOR', displayNameAr: `د. ${name}`, displayNameEn: `Dr. ${name}`, gender: 'MALE', specialty: 'DERMATOLOGY', yearsExperience: 9, governorate: 'CAIRO', city: 'Dokki' } });
  expect(r.status).toBe(200);
  if (approved) await owner.query("update app.provider_profiles set verification_status = 'APPROVED', verified_at = now(), availability_status = 'ACCEPTING_NEW_PATIENTS' where user_id = $1", [c.userId]);
  return c;
}

/** A visit in the given state, written directly (the booking flow itself is covered by appointments.test.ts). */
async function visit(provider: Client, booker: Client, patient_: string, status = 'COMPLETED', completedDaysAgo = 1): Promise<string> {
  const { rows } = await owner.query(
    `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en,
       starts_at, ends_at, status, price_piasters, respond_by, completed_at)
     values ($1, 'DOCTOR_CLINIC', $2, $3, $4, 'Review Patient', 'د', 'Dr', now() - make_interval(days => $5), now() - make_interval(days => $5) + interval '30 minutes', $6::app.appointment_status, 1000, now(),
       case when $6 = 'COMPLETED' then now() - make_interval(days => $5) end) returning id`,
    [`BK-${randomBytes(4).toString('hex').toUpperCase()}`, provider.userId, patient_, booker.userId, completedDaysAgo, status],
  );
  return rows[0].id;
}
const review = (c: Client, id: string, body: unknown) => c.req({ method: 'PUT', url: `/v1/appointments/${id}/review`, body });
const mine = (c: Client, q = '') => c.req({ method: 'GET', url: `/v1/provider/me/reviews${q}` });

beforeAll(async () => {
  app = await createTestServer();
  doctor = await clinician('Reviewed');
  rival = await clinician('Rival');
  draftDoctor = await clinician('Draft', false);
  patient = await signUp(app, { role: 'PATIENT', name: 'Salma Hassan Ali' });
  patientId = (await selfProfile(patient, 'Salma Hassan')).json.id;
  stranger = await signUp(app, { role: 'PATIENT', name: 'Someone Else' });
  await selfProfile(stranger, 'Someone Else');
  admin = await signUp(app, { name: 'Ops' });
  await grantRole(admin.userId, 'ADMIN');
  commerce = await signUp(app, { name: 'Commerce' });
  await grantRole(commerce.userId, 'COMMERCE_MANAGER');
});
afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('who can review', () => {
  let done: string;
  beforeAll(async () => {
    done = await visit(doctor, patient, patientId);
  });

  it('a visit that was not completed cannot be reviewed', async () => {
    for (const status of ['REQUESTED', 'NO_SHOW', 'DECLINED']) {
      const id = await visit(rival, patient, patientId, status === 'REQUESTED' ? 'EXPIRED' : status);
      const r = await review(patient, id, { rating: 5 });
      expect([r.status, r.json.error?.code ?? r.json.code]).toEqual([422, 'VISIT_NOT_COMPLETED']);
    }
  });

  it('only the person who booked can review: not a stranger, not the clinician, not staff', async () => {
    for (const c of [stranger, doctor, rival, admin]) expect((await review(c, done, { rating: 5 })).status).toBe(404);
    expect((await app.inject({ method: 'PUT', url: `/v1/appointments/${done}/review`, headers: { 'content-type': 'application/json' }, payload: '{"rating":5}' })).statusCode).toBeGreaterThanOrEqual(401);
  });

  it('a clinician cannot review a visit they booked with themselves', async () => {
    await doctor.req({ method: 'POST', url: '/v1/me/roles', body: { role: 'PATIENT' } });
    const own = await visit(doctor, doctor, patientId);
    const r = await review(doctor, own, { rating: 5 });
    expect(r.status).toBe(422);
    await owner.query('delete from app.appointments where id = $1', [own]);
  });

  it('refuses ratings outside 1–5, long comments and unknown fields', async () => {
    for (const body of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: 5, comment: 'x'.repeat(601) }, { rating: 5, comment: 'x' }, { rating: 5, isDemo: true }]) expect((await review(patient, done, body)).status).toBe(400);
  });

  it('writes one review per visit; writing again changes it', async () => {
    const before = await patient.req({ method: 'GET', url: `/v1/appointments/${done}` });
    expect(before.json).toMatchObject({ review: null, can: { review: true } });
    expect((await review(patient, done, { rating: 2, comment: '  waited an hour  ' })).json).toMatchObject({ rating: 2, comment: 'waited an hour', status: 'PUBLISHED' });
    expect((await review(patient, done, { rating: 3, comment: '' })).json).toMatchObject({ rating: 3, comment: null });
    expect((await owner.query('select count(*)::int as n from app.provider_reviews where appointment_id = $1', [done])).rows[0].n).toBe(1);
    expect((await patient.req({ method: 'GET', url: `/v1/appointments/${done}` })).json.review).toMatchObject({ rating: 3, comment: null });
  });

  it('the window closes after 90 days', async () => {
    const old = await visit(doctor, patient, patientId, 'COMPLETED', 91);
    expect((await patient.req({ method: 'GET', url: `/v1/appointments/${old}` })).json.can.review).toBe(false);
    expect((await review(patient, old, { rating: 5 })).status).toBe(422);
  });

  it('the author can take a review back; nobody else can', async () => {
    const id = await visit(rival, patient, patientId);
    await review(patient, id, { rating: 1 });
    expect((await stranger.req({ method: 'DELETE', url: `/v1/appointments/${id}/review` })).status).toBe(404);
    expect((await rival.req({ method: 'DELETE', url: `/v1/appointments/${id}/review` })).status).toBe(404);
    expect((await patient.req({ method: 'DELETE', url: `/v1/appointments/${id}/review` })).status).toBe(200);
    expect((await mine(rival)).json.summary).toMatchObject({ average: null, count: 0 });
  });
});

describe('what each side sees', () => {
  let bad: string;
  beforeAll(async () => {
    for (const [rating, comment] of [[5, 'Clear and kind'], [4, null], [1, 'Very late']] as const) {
      const id = await visit(doctor, patient, patientId);
      expect((await review(patient, id, { rating, comment })).status).toBe(200);
      if (rating === 1) bad = id;
    }
  });

  it('the clinician gets the average, the spread, and separate positive and negative lists', async () => {
    const all = (await mine(doctor)).json;
    expect(all.summary).toEqual({ average: 3.3, count: 4, stars: [1, 0, 1, 1, 1], positive: 2, negative: 2 });
    expect((await mine(doctor, '?filter=positive')).json.reviews.map((r: { rating: number }) => r.rating).sort()).toEqual([4, 5]);
    const negative = (await mine(doctor, '?filter=negative')).json;
    expect(negative.reviews.map((r: { rating: number }) => r.rating).sort()).toEqual([1, 3]);
    // The numbers above the list describe every review, whatever the filter.
    expect(negative.summary.count).toBe(4);
  });

  it('the clinician sees a first name only, and nothing that leads to the visit or the account', async () => {
    const body = JSON.stringify((await mine(doctor)).json);
    expect(body).toContain('"authorName":"Salma"');
    for (const secret of ['Hassan', patient.userId, patient.email, bad, patientId]) expect(body).not.toContain(secret);
    const appt = await doctor.req({ method: 'GET', url: `/v1/appointments/${bad}` });
    expect(appt.json).toMatchObject({ viewerRole: 'PROVIDER', review: null, can: { review: false } });
  });

  it('the database itself refuses the hidden columns and any direct write', async () => {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL_APP });
    const as = async (userId: string, text: string) => {
      const c = await pool.connect();
      try {
        await c.query('begin');
        await c.query("select set_config('app.user_id', $1, true)", [userId]);
        return await c.query(text);
      } finally {
        await c.query('rollback');
        c.release();
      }
    };
    await expect(as(doctor.userId, 'select author_user_id from app.provider_reviews')).rejects.toThrow(/permission denied/);
    await expect(as(doctor.userId, 'select appointment_id from app.provider_reviews')).rejects.toThrow(/permission denied/);
    await expect(as(doctor.userId, 'update app.provider_reviews set rating = 5')).rejects.toThrow(/permission denied/);
    await expect(as(doctor.userId, "delete from app.provider_reviews where rating = 1")).rejects.toThrow(/permission denied/);
    await pool.end();
  });

  it('patients see the rating on the card and the page, only for approved clinicians', async () => {
    const card = (await stranger.req({ method: 'GET', url: '/v1/providers?type=DOCTOR&q=Reviewed' })).json.find((p: { userId: string }) => p.userId === doctor.userId);
    expect(card.rating).toEqual({ average: 3.3, count: 4 });
    expect((await stranger.req({ method: 'GET', url: `/v1/providers/${rival.userId}` })).json.rating).toBeNull();
    const list = await stranger.req({ method: 'GET', url: `/v1/providers/${doctor.userId}/reviews` });
    expect(list.json.reviews).toHaveLength(4);
    expect(list.json.reviews[0]).not.toHaveProperty('report');
    expect((await stranger.req({ method: 'GET', url: `/v1/providers/${draftDoctor.userId}/reviews` })).status).toBe(404);
  });

  it('the average never changes the recommended order', async () => {
    const order = async () => (await stranger.req({ method: 'GET', url: '/v1/providers?type=DOCTOR' })).json.map((p: { userId: string }) => p.userId).filter((id: string) => [doctor.userId, rival.userId].includes(id));
    const before = await order();
    const id = await visit(rival, patient, patientId);
    await review(patient, id, { rating: 5 });
    expect(await order()).toEqual(before);
    await patient.req({ method: 'DELETE', url: `/v1/appointments/${id}/review` });
  });

  it('patients cannot open the clinician list, and shop staff cannot open the staff list', async () => {
    expect((await mine(patient)).status).toBe(403);
    expect((await commerce.req({ method: 'GET', url: '/v1/admin/ops/reviews' })).status).toBe(403);
    expect((await doctor.req({ method: 'GET', url: '/v1/admin/ops/reviews' })).status).toBe(403);
  });
});

describe('reporting and staff decisions', () => {
  const find = async (rating: number) => (await mine(doctor)).json.reviews.find((r: { rating: number }) => r.rating === rating);

  it('a report does not hide the review; only the reviewed clinician can report', async () => {
    const r = await find(1);
    expect(r.canReport).toBe(true);
    expect((await rival.req({ method: 'POST', url: `/v1/provider/me/reviews/${r.id}/report`, body: { reason: 'ABUSIVE' } })).status).toBe(404);
    expect((await doctor.req({ method: 'POST', url: `/v1/provider/me/reviews/${r.id}/report`, body: { reason: 'ABUSIVE' } })).status).toBe(200);
    expect(await find(1)).toMatchObject({ canReport: false, report: { reason: 'ABUSIVE', state: 'WAITING' } });
    expect((await mine(doctor)).json.summary.count).toBe(4);
  });

  it('staff keep it: the clinician is told and cannot report the same text again', async () => {
    const queue = (await admin.req({ method: 'GET', url: '/v1/admin/ops/reviews' })).json;
    expect(queue.waiting).toBeGreaterThanOrEqual(1);
    const r = queue.reviews.find((x: { providerUserId: string }) => x.providerUserId === doctor.userId);
    expect(JSON.stringify(r)).not.toContain(patient.userId);
    expect((await admin.req({ method: 'POST', url: `/v1/admin/ops/reviews/${r.id}/moderate`, body: { hide: false } })).status).toBe(200);
    expect(await find(1)).toMatchObject({ canReport: false, report: { state: 'KEPT' } });
    expect((await doctor.req({ method: 'POST', url: `/v1/provider/me/reviews/${r.id}/report`, body: { reason: 'OTHER' } })).status).toBe(409);
  });

  it('hiding needs a reason, is audited, and the author cannot write over it', async () => {
    const r = await find(1);
    expect((await doctor.req({ method: 'POST', url: `/v1/admin/ops/reviews/${r.id}/moderate`, body: { hide: true, note: 'I dislike it' } })).status).toBe(403);
    expect((await admin.req({ method: 'POST', url: `/v1/admin/ops/reviews/${r.id}/moderate`, body: { hide: true } })).status).toBe(422);
    expect((await admin.req({ method: 'POST', url: `/v1/admin/ops/reviews/${r.id}/moderate`, body: { hide: true, note: 'Insult' } })).status).toBe(200);
    expect((await mine(doctor)).json.summary).toMatchObject({ count: 3, average: 4 });
    const appt = (await owner.query('select appointment_id from app.provider_reviews where id = $1', [r.id])).rows[0].appointment_id;
    expect((await patient.req({ method: 'GET', url: `/v1/appointments/${appt}` })).json).toMatchObject({ review: { status: 'HIDDEN' }, can: { review: false } });
    expect((await review(patient, appt, { rating: 1, comment: 'again' })).status).toBe(422);
    expect((await owner.query("select count(*)::int as n from app.audit_log where action = 'review.hidden' and entity_id = $1", [r.id])).rows[0].n).toBe(1);
  });
});

describe('profile photo', () => {
  const put = (c: Client, img: Buffer) => c.req({ method: 'PUT', url: '/v1/me/photo', body: { imageBase64: img.toString('base64') } });
  const get = (c: Client | null, id: string) => app.inject({ method: 'GET', url: `/v1/profile-photos/${id}`, headers: c ? { cookie: c.cookie } : {} });

  it('keeps only a small square re-encoded picture: no location, no camera data', () => {
    const src = withSegments(testJpeg(900, 600, (x) => (x < 450 ? [200, 30, 30] : [30, 30, 200])), [exifBlock({ orientation: 6, gps: 'GPS-30.0444-31.2357' })]);
    const out = processProfilePhoto(src);
    expect(out.side).toBe(512);
    expect(out.bytes.length).toBeLessThanOrEqual(200 * 1024);
    expect(out.bytes.toString('latin1')).not.toMatch(/Exif|GPS/);
    const px = jpeg.decode(out.bytes, { useTArray: true });
    const at = (x: number, y: number) => [px.data[(y * px.width + x) * 4]!, px.data[(y * px.width + x) * 4 + 2]!];
    // Orientation 6: the left half of the stored picture is the top half of the upright one.
    expect(at(256, 40)[0]).toBeGreaterThan(at(256, 40)[1]!);
    expect(at(256, 470)[1]).toBeGreaterThan(at(256, 470)[0]!);
  });

  it('refuses files that are not a usable picture', async () => {
    for (const bad of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">'.padEnd(200, ' ')), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(400)]), testJpeg(40, 40)]) {
      expect((await put(patient, bad)).status).toBe(422);
    }
    const huge = new PNG({ width: 1, height: 1 });
    const bytes = PNG.sync.write(huge);
    bytes.writeUInt32BE(60_000, 16);
    bytes.writeUInt32BE(60_000, 20);
    expect((await put(patient, Buffer.concat([bytes, Buffer.alloc(200)]))).status).toBe(422);
  });

  it('a verified clinician is seen by signed-in people; a patient only by themselves', async () => {
    const d = (await put(doctor, testJpeg(300, 400))).json.photoId;
    const p = (await put(patient, testJpeg(300, 300))).json.photoId;
    const unverified = (await put(draftDoctor, testJpeg(300, 300))).json.photoId;
    expect((await get(stranger, d)).statusCode).toBe(200);
    expect((await get(stranger, d)).headers['content-type']).toBe('image/jpeg');
    expect((await get(null, d)).statusCode).toBe(401);
    expect((await get(patient, p)).statusCode).toBe(200);
    for (const c of [stranger, doctor, admin]) expect((await get(c, p)).statusCode).toBe(404);
    expect((await get(stranger, unverified)).statusCode).toBe(404);
    expect((await get(draftDoctor, unverified)).statusCode).toBe(200);
    // Each card carries its own clinician's photo, never someone else's.
    const cards = (await stranger.req({ method: 'GET', url: '/v1/providers?type=DOCTOR' })).json as { userId: string; photoId: string | null }[];
    expect(cards.find((x) => x.userId === doctor.userId)!.photoId).toBe(d);
    expect(cards.find((x) => x.userId === rival.userId)!.photoId).toBeNull();
    expect((await patient.req({ method: 'GET', url: '/v1/me' })).json.profile.photoId).toBe(p);
  });

  it('a new photo replaces the old one; a patient can remove theirs, an approved clinician cannot', async () => {
    const first = (await doctor.req({ method: 'GET', url: '/v1/me' })).json.profile.photoId;
    const second = (await put(doctor, testJpeg(200, 200))).json.photoId;
    expect(second).not.toBe(first);
    expect((await get(doctor, first)).statusCode).toBe(404);
    expect((await doctor.req({ method: 'DELETE', url: '/v1/me/photo' })).json.error.code).toBe('PHOTO_REQUIRED');
    expect((await get(doctor, second)).statusCode).toBe(200);
    const own = (await patient.req({ method: 'GET', url: '/v1/me' })).json.profile.photoId;
    expect((await patient.req({ method: 'DELETE', url: '/v1/me/photo' })).status).toBe(200);
    expect((await get(patient, own)).statusCode).toBe(404);
  });

  it('deleting the account removes the photo and the written reviews', async () => {
    const leaver = await signUp(app, { role: 'PATIENT', name: 'Leaving Soon' });
    const pid = (await selfProfile(leaver, 'Leaving Soon')).json.id;
    const id = await visit(rival, leaver, pid);
    expect((await review(leaver, id, { rating: 4, comment: 'Good' })).status).toBe(200);
    const photo = (await put(leaver, testJpeg(120, 120))).json.photoId;
    await owner.query("insert into app.account_deletions (user_id, method, status, summary) values ($1, 'IN_APP', 'COMPLETED', '{}')", [leaver.userId]);
    expect((await owner.query('select 1 from app.profile_photos where id = $1', [photo])).rowCount).toBe(0);
    expect((await owner.query('select 1 from app.provider_reviews where author_user_id = $1', [leaver.userId])).rowCount).toBe(0);
  });
});
