/**
 * Wound scan (ADR 0037): the arithmetic against drawings whose true size is known, and the rules around a stored scan
 * (flag, permission, who may measure, who sees what, one scan per person and photo, deletion).
 */
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { measureScan, outlineCrosses, saveScanBody, scanChange, WOUND_CONSENT_VERSION as V, type ScanPoint, type ScanScale, type WoundCaseDetail } from '@ghayarly/shared';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { LocalEncryptedStore } from '../src/integrations/storage';
import { demoWoundPhoto, drawnSize, type DrawnWound } from '../src/lib/demo-wound-photo';
import { processWoundImage } from '../src/lib/wound-images';
import { coloursInside, findCoin, suggestOutline } from '../src/lib/wound-scan';
import { buildServer } from '../src/server';
import { ownerPool, signUp, type Client } from './helpers';
import { testJpeg } from './wound-fixtures';

const oval = (rx: number, ry: number, n = 16): ScanPoint[] => Array.from({ length: n }, (_, i) => ({ x: 0.5 + rx * Math.cos((i / n) * 2 * Math.PI), y: 0.5 + ry * Math.sin((i / n) * 2 * Math.PI) }));
const ruler: ScanScale = { kind: 'RULER', a: { x: 0.1, y: 0.9 }, b: { x: 0.35, y: 0.9 }, mm: 20 };

describe('the arithmetic', () => {
  it('length, width and area of an oval, on a photo wider than it is high', () => {
    // Photo 4:3. The ruler covers a quarter of the width = 1/3 of the height = 20 mm, so the height is 60 mm.
    const m = measureScan(oval(0.15, 0.1), ruler, 4 / 3)!;
    expect(m.lengthMm).toBeCloseTo(0.3 * (4 / 3) * 60, 0);
    expect(m.widthMm).toBeCloseTo(0.2 * 60, 0);
    expect(m.areaMm2 / (Math.PI * 12 * 6)).toBeCloseTo(1, 1);
  });
  it('the way the photo is turned does not change the size', () => {
    const turned = (p: ScanPoint): ScanPoint => ({ x: 1 - p.y, y: p.x });
    const a = measureScan(oval(0.15, 0.1), ruler, 4 / 3)!;
    const b = measureScan(oval(0.15, 0.1).map(turned), { ...ruler, a: turned(ruler.a), b: turned(ruler.b) }, 3 / 4)!;
    expect(b).toEqual(a);
  });
  it('refuses a scale without length, a crossed line, and a coin of another size', () => {
    expect(measureScan(oval(0.1, 0.1), { ...ruler, b: ruler.a }, 1)).toBeNull();
    expect(outlineCrosses(oval(0.1, 0.1))).toBe(false);
    const crossed = oval(0.1, 0.1);
    [crossed[2], crossed[9]] = [crossed[9]!, crossed[2]!];
    expect(outlineCrosses(crossed)).toBe(true);
    expect(saveScanBody.safeParse({ outline: oval(0.1, 0.1), line: 'DRAWN', scale: { ...ruler, kind: 'COIN', mm: 40 } }).success).toBe(false);
  });
  it('compares sizes without judging: small differences are "the same"', () => {
    expect(scanChange(95, { areaMm2: 100, day: 1 })).toEqual({ sinceDay: 1, percent: 5, direction: 'SAME' });
    expect(scanChange(60, { areaMm2: 100, day: 3 })).toEqual({ sinceDay: 3, percent: 40, direction: 'SMALLER' });
    expect(scanChange(150, { areaMm2: 100, day: 3 })).toEqual({ sinceDay: 3, percent: 50, direction: 'LARGER' });
    expect(scanChange(150, null)).toBeNull();
  });
});

describe('reading a photo', () => {
  const cases: DrawnWound[] = [
    { lengthMm: 46, widthMm: 31, yellow: 0.42 },
    { lengthMm: 33, widthMm: 20, yellow: 0.12, turn: 70, light: 0.85 },
    { lengthMm: 24, widthMm: 13, yellow: 0, skin: [120, 82, 60] },
  ];
  it.each(cases)('finds the edge and the whole coin (not its yellow centre): $lengthMm × $widthMm mm', (o) => {
    const p = processWoundImage(demoWoundPhoto(o));
    const truth = drawnSize(o);
    const edge = suggestOutline(p.derived, truth.circle);
    const coin = findCoin(p.derived, truth.coin);
    if (!edge.outline || !coin.found) throw new Error('nothing found');
    expect(coin.tilted).toBe(false);
    const m = measureScan(edge.outline, { kind: 'COIN', a: coin.a, b: coin.b, mm: 25 }, p.width / p.height)!;
    expect(Math.abs(m.areaMm2 / truth.areaMm2 - 1)).toBeLessThan(0.07);
    expect(Math.abs(m.lengthMm / o.lengthMm - 1)).toBeLessThan(0.06);
    expect(outlineCrosses(edge.outline)).toBe(false);
    // The same photo and the same circle always give the same answer.
    expect(suggestOutline(p.derived, truth.circle)).toEqual(edge);
  });
  it('a circle drawn too tight or off centre still finds the whole wound, not one of its patches', () => {
    const o: DrawnWound = { lengthMm: 46, widthMm: 31, yellow: 0.42 };
    const p = processWoundImage(demoWoundPhoto(o));
    const { circle, areaMm2 } = drawnSize(o);
    for (const [r, dx, dy] of [[0.24, 0, 0], [0.23, 0.03, 0], [0.24, 0, -0.04], [0.207, 0, -0.05]] as const) {
      const edge = suggestOutline(p.derived, { x: circle.x + dx, y: circle.y + dy, r });
      const m = measureScan(edge.outline!, { kind: 'RULER', a: { x: 0, y: 0 }, b: { x: 0, y: 0.5 }, mm: 50 }, p.width / p.height)!;
      expect(Math.abs(m.areaMm2 / areaMm2 - 1), `circle ${r} ${dx} ${dy}`).toBeLessThan(0.1);
    }
  });
  it('says so when there is nothing to find', () => {
    const plain = processWoundImage(testJpeg(800, 600, () => [200, 160, 130])).derived;
    expect(findCoin(plain, { x: 0.5, y: 0.5, r: 0.2 })).toEqual({ found: false });
    const r = suggestOutline(plain, { x: 0.5, y: 0.5, r: 0.2 });
    expect(r.outline === null || r.edge === 'WEAK').toBe(true);
  });
  it('colours are shares of the picture inside the line', () => {
    const o = { lengthMm: 46, widthMm: 31, yellow: 0.42 };
    const p = processWoundImage(demoWoundPhoto(o)).derived;
    const edge = suggestOutline(p, drawnSize(o).circle);
    const c = coloursInside(p, edge.outline!)!;
    expect(c.red + c.yellow + c.dark).toBeLessThanOrEqual(101);
    expect(c.yellow).toBeGreaterThan(20);
    expect(c.dark).toBeLessThan(5);
  });
});

describe('through the API', () => {
  let app: FastifyInstance;
  let owner: pg.Pool;
  let dir: string;
  const flag = (key: string, on: boolean) => owner.query("update app.feature_flags set enabled = $2, evidence_ref = coalesce(evidence_ref, 'AUTOMATED TEST ONLY — not a real approval') where key = $1", [key, on]);
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dmw-scan-'));
    app = await buildServer(loadEnv({ ...process.env, LOG_LEVEL: 'silent' }), { objects: new LocalEncryptedStore(dir, randomBytes(32)) });
    await app.ready();
    owner = ownerPool();
    await flag('wound.registry', true);
    await flag('wound.scan', true);
  });
  afterAll(async () => {
    await flag('wound.registry', false);
    await flag('wound.scan', false);
    await owner.end();
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  const DAY = 86_400_000;
  const wounds: DrawnWound[] = [{ lengthMm: 46, widthMm: 31 }, { lengthMm: 33, widthMm: 20 }];
  async function withPhotos() {
    const c = await signUp(app, { role: 'PATIENT', name: 'Hoda Mahmoud' });
    const p = await c.req({ method: 'POST', url: '/v1/patients', body: { displayName: 'Hoda Mahmoud', dateOfBirth: '1962-04-04', sex: 'FEMALE', relationship: 'SELF', consentBasis: 'SELF', consentAttested: true, consentStatementVersion: 'v1' } });
    const patientId = p.json.id as string;
    expect((await c.req({ method: 'POST', url: `/v1/patients/${patientId}/wound-permissions`, body: { purpose: 'SCAN', action: 'GRANT', version: V } })).status).toBe(200);
    const cs = await c.req({ method: 'POST', url: '/v1/wounds', body: { patientId, label: 'Left heel', bodySite: 'HEEL', bodySide: 'LEFT', reportedCategory: 'DIABETIC_FOOT' } });
    let detail = cs.json as WoundCaseDetail;
    for (const [i, o] of wounds.entries()) {
      const r = await c.req({ method: 'POST', url: `/v1/wounds/${detail.id}/images`, body: { contentType: 'image/jpeg', dataBase64: demoWoundPhoto(o).toString('base64'), capturedAt: new Date(Date.now() - (6 - i * 6) * DAY).toISOString() } });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      detail = r.json;
    }
    return { c, patientId, detail };
  }
  async function propose(c: Client, imageId: string, o: DrawnWound) {
    const t = drawnSize(o);
    const edge = await c.req({ method: 'POST', url: `/v1/wound-images/${imageId}/scan/edge`, body: t.circle });
    const coin = await c.req({ method: 'POST', url: `/v1/wound-images/${imageId}/scan/coin`, body: t.coin });
    expect([edge.status, coin.status], JSON.stringify([edge.json, coin.json])).toEqual([200, 200]);
    return { outline: edge.json.outline as ScanPoint[], line: 'SUGGESTED' as const, scale: { kind: 'COIN' as const, a: coin.json.a, b: coin.json.b, mm: 25 } };
  }
  const save = (c: Client, imageId: string, body: object) => c.req({ method: 'POST', url: `/v1/wound-images/${imageId}/scans`, body });

  it('measures two photos, compares them, and keeps one scan per person and photo', async () => {
    const { c, detail } = await withPhotos();
    expect(detail.scanAvailable).toBe(true);
    const [first, second] = detail.images;
    for (const [i, image] of [first!, second!].entries()) expect((await save(c, image.id, await propose(c, image.id, wounds[i]!))).status).toBe(201);
    let d = (await c.req({ method: 'GET', url: `/v1/wounds/${detail.id}` })).json as WoundCaseDetail;
    expect(d.scans.map((s) => s.day)).toEqual([1, 7]);
    expect(Math.abs(d.scans[0]!.measure.areaMm2 / drawnSize(wounds[0]!).areaMm2 - 1)).toBeLessThan(0.07);
    expect(d.scans[0]!.change).toBeNull();
    expect(d.scans[1]!.change).toMatchObject({ sinceDay: 1, direction: 'SMALLER' });
    expect(d.scans[1]).toMatchObject({ provenance: 'PATIENT_REPORTED', colours: null }); // colours are for clinicians
    // The scan is a measurement of the record: dated by the photo, with the area inside the line.
    expect(d.measurements.map((m) => [m.day, m.scanned, m.areaMm2])).toEqual(d.scans.map((s) => [s.day, true, s.measure.areaMm2]));

    // Again, with the line moved: replaces, never adds. The figures sent by an app are not even accepted.
    const again = await propose(c, second!.id, wounds[1]!);
    const r = await save(c, second!.id, { ...again, line: 'ADJUSTED', measure: { areaMm2: 1 } });
    expect(r.status).toBe(201);
    d = r.json;
    expect(d.scans).toHaveLength(2);
    expect(d.scans[1]!.line).toBe('ADJUSTED');
    expect(d.scans[1]!.measure.areaMm2).toBeGreaterThan(400);
    expect(d.observations).toHaveLength(2);

    const log = await owner.query("select action from app.audit_log where action like 'wound.scan.%' order by occurred_at desc limit 4");
    expect(log.rows.map((x: { action: string }) => x.action)).toEqual(expect.arrayContaining(['wound.scan.record', 'wound.scan.delete']));

    // The entry takes its scan with it; the photo takes both.
    expect((await c.req({ method: 'DELETE', url: `/v1/wound-observations/${d.scans[1]!.observationId}` })).status).toBe(200);
    expect(((await c.req({ method: 'GET', url: `/v1/wounds/${detail.id}` })).json as WoundCaseDetail).scans).toHaveLength(1);
    expect((await c.req({ method: 'DELETE', url: `/v1/wound-images/${first!.id}` })).status).toBe(200);
    expect(((await c.req({ method: 'GET', url: `/v1/wounds/${detail.id}` })).json as WoundCaseDetail).scans).toHaveLength(0);
  });

  it('a stranger, a closed flag, a withdrawn permission and a closed wound all stop it', async () => {
    const { c, patientId, detail } = await withPhotos();
    const image = detail.images[0]!;
    const body = await propose(c, image.id, wounds[0]!);
    const other = await signUp(app, { role: 'PATIENT', name: 'Someone Else' });
    expect((await save(other, image.id, body)).status).toBe(404);
    expect((await other.req({ method: 'POST', url: `/v1/wound-images/${image.id}/scan/edge`, body: { x: 0.5, y: 0.5, r: 0.2 } })).status).toBe(404);

    const crossed = [...body.outline];
    [crossed[2], crossed[9]] = [crossed[9]!, crossed[2]!];
    expect((await save(c, image.id, { ...body, outline: crossed })).json.error.code).toBe('SCAN_LINE_CROSSED');

    await flag('wound.scan', false);
    expect((await save(c, image.id, body)).json.error.code).toBe('FEATURE_DISABLED');
    expect(((await c.req({ method: 'GET', url: `/v1/wounds/${detail.id}` })).json as WoundCaseDetail).scanAvailable).toBe(false);
    await flag('wound.scan', true);

    expect((await c.req({ method: 'PATCH', url: `/v1/wounds/${detail.id}`, body: { status: 'CLOSED' } })).status).toBe(200);
    expect((await save(c, image.id, body)).json.error.code).toBe('WOUND_CASE_CLOSED');
    expect((await c.req({ method: 'PATCH', url: `/v1/wounds/${detail.id}`, body: { status: 'OPEN' } })).status).toBe(200);
    expect((await c.req({ method: 'POST', url: `/v1/patients/${patientId}/wound-permissions`, body: { purpose: 'SCAN', action: 'WITHDRAW', version: V } })).status).toBe(200);
    expect((await save(c, image.id, body)).json.error.code).toBe('WOUND_SCAN_CONSENT_REQUIRED');
  });

  it('a nurse the photos were shared with measures too; that one is shown first, with the colours', async () => {
    const { c, patientId, detail } = await withPhotos();
    const image = detail.images[1]!;
    const body = await propose(c, image.id, wounds[1]!);
    expect((await save(c, image.id, body)).status).toBe(201);
    const nurse = await signUp(app, { role: 'NURSE', name: 'NURSE' });
    expect((await nurse.req({ method: 'PUT', url: '/v1/provider/me', body: { providerType: 'NURSE', displayNameAr: 'ممرضة جروح', displayNameEn: 'Wound Nurse', gender: 'FEMALE', yearsExperience: 9, governorate: 'CAIRO', city: 'Nasr City' } })).status).toBe(200);
    await owner.query("update app.provider_profiles set verification_status = 'APPROVED', verified_at = now() where user_id = $1", [nurse.userId]);
    const share = await c.req({ method: 'POST', url: '/v1/care-shares', body: { patientId, providerUserId: nurse.userId, days: 30, aiAllowed: false } });
    expect(share.status).toBe(201);
    expect((await save(nurse, image.id, body)).status).toBe(404); // shared, but not the wound photos
    expect((await c.req({ method: 'POST', url: `/v1/care-shares/${share.json.id}/wounds`, body: { allowed: true } })).status).toBe(200);
    const r = await save(nurse, image.id, body);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const seen = (r.json as WoundCaseDetail).scans.at(-1)!;
    expect(seen.provenance).toBe('PROFESSIONALLY_VERIFIED');
    expect(seen.colours!.red).toBeGreaterThan(50);
    const mine = ((await c.req({ method: 'GET', url: `/v1/wounds/${detail.id}` })).json as WoundCaseDetail).scans.at(-1)!;
    expect(mine).toMatchObject({ provenance: 'PROFESSIONALLY_VERIFIED', colours: null });
  });
});
