import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestServer, grantRole, ownerPool, signUp, type Client } from './helpers';

/** ADR 0030 — who writes and approves ads, when one is live, and that the viewer is never looked at. */

const owner = ownerPool();
let app: FastifyInstance;
let commerce: Client;
let reviewer: Client;
let admin: Client;
let patient: Client;
let doctor: Client;
let productId: string;
let productSlug: string;

const list = (c: Client, placement = 'PATIENT_HOME') => c.req({ method: 'GET', url: `/v1/promotions?placement=${placement}` });
const shown = async (c: Client, id: string, placement = 'PATIENT_HOME') => (await list(c, placement)).json.some((p: { id: string }) => p.id === id);
const page = { placement: 'PATIENT_HOME', kind: 'PAGE', target: 'DOCTORS', titleAr: 'أطباء موثوقون', titleEn: 'Verified doctors', bodyAr: 'احجز موعدك من التطبيق.', bodyEn: 'Book from the app.' };
const create = (c: Client, body: object) => c.req({ method: 'POST', url: '/v1/admin/promotions', body });
const patch = (c: Client, id: string, body: object) => c.req({ method: 'PATCH', url: `/v1/admin/promotions/${id}`, body });
const approve = (c: Client, id: string) => c.req({ method: 'POST', url: `/v1/admin/promotions/${id}/approve` });

async function live(body: object = {}): Promise<string> {
  const made = await create(commerce, { ...page, active: true, ...body });
  expect(made.status).toBe(201);
  expect((await approve(reviewer, made.json.id)).status).toBe(200);
  return made.json.id;
}

beforeAll(async () => {
  app = await createTestServer();
  commerce = await signUp(app, { name: 'Commerce' });
  await grantRole(commerce.userId, 'COMMERCE_MANAGER');
  reviewer = await signUp(app, { name: 'Reviewer' });
  await grantRole(reviewer.userId, 'CLINICAL_REVIEWER');
  admin = await signUp(app, { name: 'Admin' });
  await grantRole(admin.userId, 'ADMIN');
  patient = await signUp(app, { role: 'PATIENT', name: 'Ad Reader' });
  doctor = await signUp(app, { role: 'DOCTOR', name: 'Advertised' });
  await doctor.req({ method: 'PUT', url: '/v1/provider/me', body: { providerType: 'DOCTOR', displayNameAr: 'د. معلن', displayNameEn: 'Dr. Advertised', gender: 'MALE', specialty: 'DERMATOLOGY', yearsExperience: 9, governorate: 'CAIRO', city: 'Dokki' } });
  productSlug = `ad-product-${Date.now()}`;
  const { rows } = await owner.query(
    `insert into app.products (slug, brand, name_ar, name_en, summary_ar, summary_en, description_ar, description_en, usage_ar, usage_en, content_status, approval_reference, approved_at, publication_status)
     values ($1, 'TetraSol', 'منتج الإعلان', 'Ad product', 's', 's', 'd', 'd', 'u', 'u', 'APPROVED', 'REF-AD', now(), 'PUBLISHED') returning id`,
    [productSlug],
  );
  productId = rows[0].id;
});
beforeEach(async () => {
  await owner.query('delete from app.promotions');
  await owner.query("update app.provider_profiles set verification_status = 'APPROVED', verified_at = now(), availability_status = 'ACCEPTING_NEW_PATIENTS', temporarily_unavailable = false where user_id = $1", [doctor.userId]);
});
afterAll(async () => {
  await owner.query('delete from app.promotions');
  await owner.query('delete from app.products where id = $1', [productId]);
  await app.close();
  await owner.end();
});

describe('who may write and approve', () => {
  it('patients and clinicians cannot see the staff list, write, change, approve or delete', async () => {
    const id = await live();
    for (const c of [patient, doctor]) {
      const tried = await Promise.all([
        c.req({ method: 'GET', url: '/v1/admin/promotions' }),
        c.req({ method: 'GET', url: '/v1/admin/promotions/targets' }),
        create(c, page),
        patch(c, id, { active: false }),
        approve(c, id),
        c.req({ method: 'DELETE', url: `/v1/admin/promotions/${id}` }),
      ]);
      expect(tried.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403]);
    }
  });

  it('commerce writes but cannot approve; the clinical reviewer approves but cannot write', async () => {
    const { json } = await create(commerce, { ...page, active: true });
    expect(json.state).toBe('WAITING_APPROVAL');
    expect((await approve(commerce, json.id)).status).toBe(403);
    expect((await create(reviewer, page)).status).toBe(403);
    expect((await patch(reviewer, json.id, { active: false })).status).toBe(403);
    expect((await approve(reviewer, json.id)).json.state).toBe('LIVE');
  });

  it('the application role cannot approve an ad or remove its demo mark by writing the columns', async () => {
    const { rows } = await owner.query(
      "select has_column_privilege('ghayarly_app','app.promotions',c,'UPDATE') as u, has_column_privilege('ghayarly_app','app.promotions',c,'INSERT') as i from unnest(array['approved_at','approved_by_user_id','is_demo']) c",
    );
    expect(rows).toEqual(Array(3).fill({ u: false, i: false }));
  });

  it('writing, approving, changing and deleting are in the audit log', async () => {
    const id = await live();
    await patch(commerce, id, { priority: 5 });
    await commerce.req({ method: 'DELETE', url: `/v1/admin/promotions/${id}` });
    const { rows } = await owner.query("select action from app.audit_log where entity_id = $1 order by action", [id]);
    expect(rows.map((r) => r.action)).toEqual(['promotion.approved', 'promotion.created', 'promotion.deleted', 'promotion.updated']);
  });
});

describe('when an ad is live', () => {
  it('needs approval, the switch, and the right dates', async () => {
    const { json } = await create(commerce, page);
    expect(await shown(patient, json.id)).toBe(false);
    await approve(reviewer, json.id);
    expect(await shown(patient, json.id)).toBe(false);
    expect((await patch(commerce, json.id, { active: true })).json.state).toBe('LIVE');
    expect(await shown(patient, json.id)).toBe(true);
    const day = 86_400_000;
    const at = (days: number) => new Date(Date.now() + days * day).toISOString();
    expect((await patch(commerce, json.id, { startsAt: at(1), endsAt: at(2) })).json.state).toBe('SCHEDULED');
    expect(await shown(patient, json.id)).toBe(false);
    expect((await patch(commerce, json.id, { startsAt: at(-2), endsAt: at(-1) })).json.state).toBe('ENDED');
    expect(await shown(patient, json.id)).toBe(false);
  });

  it('changed words or a changed target need a new approval; dates and order do not', async () => {
    const id = await live();
    expect((await patch(commerce, id, { priority: 9 })).json.state).toBe('LIVE');
    expect((await patch(commerce, id, { bodyAr: 'نص جديد لم يراجعه أحد.' })).json.state).toBe('WAITING_APPROVAL');
    expect(await shown(patient, id)).toBe(false);
    await approve(reviewer, id);
    expect((await patch(commerce, id, { kind: 'PAGE', target: 'NURSES' })).json.state).toBe('WAITING_APPROVAL');
  });

  it('a clinician who is suspended, away or full takes the ad down', async () => {
    const id = await live({ kind: 'PROVIDER', target: doctor.userId, titleAr: null, titleEn: null });
    const ad = (await list(patient)).json.find((p: { id: string }) => p.id === id);
    expect([ad.titleAr, ad.provider.userId]).toEqual(['د. معلن', doctor.userId]);
    for (const change of ["verification_status = 'SUSPENDED'", 'temporarily_unavailable = true', "availability_status = 'FULLY_BOOKED'"]) {
      await owner.query("update app.provider_profiles set verification_status = 'APPROVED', availability_status = 'ACCEPTING_NEW_PATIENTS', temporarily_unavailable = false where user_id = $1", [doctor.userId]);
      expect(await shown(patient, id)).toBe(true);
      await owner.query(`update app.provider_profiles set ${change} where user_id = $1`, [doctor.userId]);
      expect(await shown(patient, id), change).toBe(false);
    }
    const row = (await commerce.req({ method: 'GET', url: '/v1/admin/promotions' })).json.find((p: { id: string }) => p.id === id);
    expect(row.state).toBe('TARGET_UNAVAILABLE');
  });

  it('a product that loses its approval takes the ad down', async () => {
    const id = await live({ placement: 'STORE', kind: 'PRODUCT', target: productId, titleAr: null, titleEn: null });
    expect((await list(patient, 'STORE')).json.find((p: { id: string }) => p.id === id).product.slug).toBe(productSlug);
    await owner.query("update app.products set content_status = 'PENDING_APPROVAL', publication_status = 'DRAFT' where id = $1", [productId]);
    expect(await shown(patient, id, 'STORE')).toBe(false);
    await owner.query("update app.products set content_status = 'APPROVED', publication_status = 'PUBLISHED' where id = $1", [productId]);
  });

  it('shows at most four, highest priority first, only in its own place', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await live({ priority: i }));
    const { json } = await list(patient);
    expect(json.map((p: { id: string }) => p.id)).toEqual(ids.slice(1).reverse());
    expect((await list(patient, 'CARE')).json).toEqual([]);
  });
});

describe('what the reader gives and gets', () => {
  it('needs a signed-in user', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/promotions?placement=STORE' })).statusCode).toBe(401);
  });

  it('everyone sees the same ads: a patient, a clinician and staff', async () => {
    for (let i = 0; i < 3; i++) await live({ titleEn: `Same for all ${i}`, titleAr: `واحد للجميع ${i}` });
    const seen = await Promise.all([patient, doctor, admin].map(async (c) => (await list(c)).json));
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
  });

  it('tells the reader nothing about staff, dates or approval', async () => {
    await live();
    expect(Object.keys((await list(patient)).json[0]).sort()).toEqual(['bodyAr', 'bodyEn', 'id', 'isDemo', 'kind', 'page', 'product', 'provider', 'titleAr', 'titleEn']);
  });

  it('refuses incomplete ads and unknown targets', async () => {
    const bad = [
      { ...page, titleEn: null },
      { ...page, titleAr: null, titleEn: null },
      { ...page, target: 'SOMEWHERE' },
      { ...page, kind: 'PRODUCT', target: 'not-an-id' },
      { ...page, startsAt: '2027-01-02T00:00:00Z', endsAt: '2027-01-01T00:00:00Z' },
      { ...page, isDemo: false },
      { ...page, bodyAr: 'x'.repeat(200) },
    ];
    for (const body of bad) expect((await create(commerce, body)).status).toBe(400);
    const unknown = await create(commerce, { ...page, kind: 'PROVIDER', target: 'nobody' });
    expect(unknown.status).toBeGreaterThanOrEqual(400);
    expect(unknown.status).toBeLessThan(500);
  });
});
