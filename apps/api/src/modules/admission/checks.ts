import { readNationalId, type Credential, type CredentialKind, type ReviewCheck } from '@ghayarly/shared';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Tx } from '../../db/client';
import { providerCredentials, providerFiles, providerProfiles } from '../../db/schema';

type Profile = typeof providerProfiles.$inferSelect;
type FileRow = typeof providerFiles.$inferSelect;
const HOLDER_KINDS: CredentialKind[] = ['NATIONAL_ID', 'MEDICAL_LICENSE', 'NURSING_LICENSE'];
const EXPIRING_KINDS: CredentialKind[] = ['MEDICAL_LICENSE', 'NURSING_LICENSE'];
/** Smaller than this, small print on a certificate is hard to read. */
const READABLE_SIDE = 700;

const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * What a computer can check by itself before a person looks. Everything here is advice for the reviewer: nothing
 * approves or refuses an application. The hard rules (expired paper, number already approved for someone else,
 * missing picture, licence not looked up) are enforced by the database when the reviewer decides.
 */
export async function reviewChecks(tx: Tx, profile: Profile, credentials: Credential[], files: FileRow[]): Promise<ReviewCheck[]> {
  const today = cairoToday();
  const kindOf = new Map(credentials.map((c) => [c.id, c.kind]));
  const kind = (f: FileRow) => (f.credentialId ? (kindOf.get(f.credentialId) ?? null) : null);
  const out: ReviewCheck[] = [];
  const add = (code: ReviewCheck['code'], found: Omit<ReviewCheck, 'code'>[], checked = true) => {
    if (found.length) out.push(...found.map((f) => ({ code, ...f })));
    else if (checked) out.push({ code, level: 'OK', kind: null, detail: null });
  };

  if (files.length) {
    add('AI_MARK', files.filter((f) => f.signals.includes('AI_MARK')).map((f) => ({ level: 'ALERT' as const, kind: kind(f), detail: f.part })));
    add('EDITOR', files.flatMap((f) => f.signals.filter((s) => s.startsWith('EDITOR:')).map((s) => ({ level: 'LOOK' as const, kind: kind(f), detail: s.slice(7) }))));
    const hashes = files.map((f) => f.originalSha256);
    const others = await tx
      .select({ sha: providerFiles.originalSha256 })
      .from(providerFiles)
      .where(and(ne(providerFiles.providerUserId, profile.userId), inArray(providerFiles.originalSha256, hashes)));
    const elsewhere = new Set(others.map((o) => o.sha));
    add('SAME_PICTURE', [
      ...files.filter((f) => elsewhere.has(f.originalSha256)).map((f) => ({ level: 'ALERT' as const, kind: kind(f), detail: 'OTHER_ACCOUNT' })),
      ...files.filter((f, i) => hashes.indexOf(f.originalSha256) !== i).map((f) => ({ level: 'LOOK' as const, kind: kind(f), detail: 'TWICE' })),
    ]);
    add('PICTURE_SIZE', files.filter((f) => Math.min(f.width, f.height) < READABLE_SIDE).map((f) => ({ level: 'LOOK' as const, kind: kind(f), detail: `${f.width}×${f.height}` })));
  }

  const holders = credentials.filter((c) => HOLDER_KINDS.includes(c.kind));
  const reused: Omit<ReviewCheck, 'code'>[] = [];
  for (const c of holders) {
    const [other] = await tx
      .select({ status: providerCredentials.status })
      .from(providerCredentials)
      .where(and(eq(providerCredentials.kind, c.kind), ne(providerCredentials.providerUserId, profile.userId), sql`${providerCredentials.numberKey} = app.number_key(${c.identifier})`))
      .orderBy(sql`(${providerCredentials.status} = 'APPROVED') desc`)
      .limit(1);
    if (other) reused.push({ level: 'ALERT', kind: c.kind, detail: other.status });
  }
  add('SAME_NUMBER', reused, holders.length > 0);

  const expiry: Omit<ReviewCheck, 'code'>[] = [];
  for (const c of credentials) {
    if (!c.expiresOn) {
      if (EXPIRING_KINDS.includes(c.kind)) expiry.push({ level: 'LOOK', kind: c.kind, detail: null });
    } else if (c.expiresOn < today) expiry.push({ level: 'ALERT', kind: c.kind, detail: c.expiresOn });
    else if (daysBetween(today, c.expiresOn) <= 60) expiry.push({ level: 'LOOK', kind: c.kind, detail: c.expiresOn });
  }
  add('EXPIRY', expiry, credentials.length > 0);

  const id = credentials.find((c) => c.kind === 'NATIONAL_ID');
  if (id) {
    const read = readNationalId(id.identifier);
    if (!read) out.push({ code: 'NATIONAL_ID', level: 'LOOK', kind: 'NATIONAL_ID', detail: 'NOT_EGYPTIAN_FORMAT' });
    else {
      out.push(read.gender === profile.gender ? { code: 'NATIONAL_ID', level: 'OK', kind: null, detail: read.birthDate } : { code: 'NATIONAL_ID', level: 'ALERT', kind: 'NATIONAL_ID', detail: 'GENDER' });
      const age = Math.floor(daysBetween(read.birthDate, today) / 365.25);
      const startedAt = age - profile.yearsExperience;
      // A doctor graduates at about 23–25; a nurse may start at 17–18 with a secondary diploma.
      out.push({ code: 'EXPERIENCE', level: startedAt < (profile.providerType === 'DOCTOR' ? 22 : 17) ? 'ALERT' : 'OK', kind: null, detail: `${age}/${profile.yearsExperience}` });
    }
  }
  return out;
}
