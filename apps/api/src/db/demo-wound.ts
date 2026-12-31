import { measureScan, WOUND_CONSENT_VERSION, type CareShare, type ScanCoin, type ScanSuggestion, type WoundCaseDetail } from '@ghayarly/shared';
import { demoWoundPhoto, drawnSize, type DrawnWound } from '../lib/demo-wound-photo';

/**
 * One followed wound for the demo patient: three DRAWN pictures (a coin beside a made-up wound), each measured. It goes
 * through the app's own API with the demo patient's password, like a person would, so it works on any installation:
 *
 *     DEMO_API=http://localhost:4000 DEMO_ORIGIN=http://localhost:8081 DEMO_PASSWORD=… pnpm db:demo-wound
 *
 * DEMO_LINK is the private link to open first, on an installation that asks for one (docs/operations/TEST_LINK_HOSTING.md).
 * DEMO_ORIGIN is the address the app is opened at, when it is not the API's own.
 *
 * The demo doctor and nurse get a share that includes wounds, so the same wound can be followed from their side.
 * Adds nothing that is already there. Demo accounts only (…@demo.ghayarly.test).
 */
const LABEL = 'جرح تجريبي (صور مرسومة)';
const DAY = 86_400_000;
const PHOTOS: { ago: number; wound: DrawnWound }[] = [
  { ago: 13, wound: { lengthMm: 46, widthMm: 31, yellow: 0.42 } },
  { ago: 7, wound: { lengthMm: 40, widthMm: 25, yellow: 0.28, turn: 21, light: 0.95 } },
  { ago: 0, wound: { lengthMm: 32, widthMm: 19, yellow: 0.12, turn: 16 } },
];

const CLINICIANS = ['doctor.demo@demo.ghayarly.test', 'nurse.demo@demo.ghayarly.test'];

/** Signed in like the app: the session cookie is kept between calls. */
async function session(base: string, origin: string, email: string, password: string) {
  if (!email.endsWith('@demo.ghayarly.test')) throw new Error('Demo accounts only');
  let cookie = '';
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetch(path.startsWith('http') ? path : `${base}${path}`, { method, redirect: 'manual', headers: { origin, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.getSetCookie().map((c) => c.split(';')[0]!);
    if (set.length) cookie = [cookie, ...set].filter(Boolean).join('; ');
    const text = await res.text();
    if (res.status >= 400) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 200)}`);
    return (res.status < 300 ? JSON.parse(text) : null) as T;
  };
  if (process.env.DEMO_LINK) await call('GET', process.env.DEMO_LINK);
  await call('POST', '/api/auth/sign-in/email', { email, password });
  return call;
}

export async function seedDemoWound(base: string, email: string, password: string, origin = new URL(base).origin): Promise<string> {
  const call = await session(base, origin, email, password);
  const people = await call<{ id: string; relationship: string }[]>('GET', '/v1/patients');
  const self = people.find((p) => p.relationship === 'SELF') ?? people[0];
  if (!self) throw new Error('This demo account has no profile');
  const known = (await call<{ id: string; label: string }[]>('GET', `/v1/patients/${self.id}/wounds`)).find((w) => w.label === LABEL);
  const share = async () => {
    const shares = (await call<CareShare[]>('GET', `/v1/patients/${self.id}/care-shares`)).filter((s) => s.status === 'ACTIVE');
    for (const who of CLINICIANS) {
      const them = (await (await session(base, origin, who, password))<{ user: { id: string } }>('GET', '/v1/me')).user.id;
      const mine = shares.find((s) => s.providerUserId === them) ?? (await call<CareShare>('POST', '/v1/care-shares', { patientId: self.id, providerUserId: them, days: 90, aiAllowed: false }));
      if (!mine.woundsAllowed) await call('POST', `/v1/care-shares/${mine.id}/wounds`, { allowed: true });
    }
  };
  if (known) {
    await share();
    return 'already there';
  }
  await call('POST', `/v1/patients/${self.id}/wound-permissions`, { purpose: 'SCAN', action: 'GRANT', version: WOUND_CONSENT_VERSION });
  let wound = await call<WoundCaseDetail>('POST', '/v1/wounds', { patientId: self.id, label: LABEL, bodySite: 'ANKLE', bodySide: 'LEFT', reportedCategory: 'DIABETIC_FOOT', followUpDays: [7, 14, 21] });
  const done: string[] = [];
  for (const { ago, wound: drawn } of PHOTOS) {
    const before = new Set(wound.images.map((i) => i.id));
    wound = await call<WoundCaseDetail>('POST', `/v1/wounds/${wound.id}/images`, { contentType: 'image/jpeg', dataBase64: demoWoundPhoto(drawn).toString('base64'), capturedAt: new Date(Date.now() - ago * DAY).toISOString() });
    const image = wound.images.find((i) => !before.has(i.id))!;
    const at = drawnSize(drawn);
    const edge = await call<ScanSuggestion>('POST', `/v1/wound-images/${image.id}/scan/edge`, at.circle);
    const coin = await call<ScanCoin>('POST', `/v1/wound-images/${image.id}/scan/coin`, at.coin);
    if (!edge.outline || !coin.found) throw new Error('The drawing could not be measured');
    const scale = { kind: 'COIN' as const, a: coin.a, b: coin.b, mm: 25 };
    done.push(`${Math.round(measureScan(edge.outline, scale, image.width / image.height)!.areaMm2)} of ${Math.round(at.areaMm2)} mm²`);
    wound = await call<WoundCaseDetail>('POST', `/v1/wound-images/${image.id}/scans`, { outline: edge.outline, line: 'SUGGESTED', scale });
  }
  await share();
  return `added, measured ${done.join(', ')}`;
}

if (/(^|[\\/])demo-wound\.ts$/.test(process.argv[1] ?? '')) {
  const base = (process.env.DEMO_API ?? 'http://localhost:4000').replace(/\/$/, '');
  if (!process.env.DEMO_PASSWORD) throw new Error('DEMO_PASSWORD is required');
  console.log(`✓ demo wound: ${await seedDemoWound(base, 'patient.demo@demo.ghayarly.test', process.env.DEMO_PASSWORD, process.env.DEMO_ORIGIN)}`);
}
