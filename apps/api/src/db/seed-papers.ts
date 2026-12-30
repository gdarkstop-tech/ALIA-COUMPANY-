import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type pg from 'pg';
import { inspectImage } from '../lib/images';

/**
 * Drawn, clearly marked SAMPLE papers for the two demo applicants waiting for review, so a decision can be tried
 * from start to finish. They belong to nobody. The nurse's licence carries an "AI-made" mark on purpose, to show
 * what the warning looks like. Safe to run again, and on a demo database seeded before papers had pictures.
 */
const APPLICANTS = [
  { email: 'doctor.pending@demo.ghayarly.test', key: 'karim', idNumber: 'DEMO-ID-1001', licence: ['MEDICAL_LICENSE', 'DEMO-LIC-2001'], degree: 'DEMO-DEG-3001', number: '4821', signals: [] as string[] },
  { email: 'nurse.pending@demo.ghayarly.test', key: 'hoda', idNumber: 'DEMO-ID-1002', licence: ['NURSING_LICENSE', 'DEMO-LIC-2002'], degree: null, number: '7350', signals: ['AI_MARK'] },
] as const;

export async function seedSamplePapers(client: pg.PoolClient): Promise<void> {
  for (const a of APPLICANTS) {
    const { rows } = await client.query<{ id: string }>(
      `select p.user_id as id from app.provider_profiles p join auth."user" u on u.id = p.user_id
       where u.email = $1 and p.is_demo and p.verification_status = 'SUBMITTED' and p.verified_at is null
         and not exists (select 1 from app.provider_files f where f.provider_user_id = p.user_id)`,
      [a.email],
    );
    const user = rows[0]?.id;
    if (!user) continue;
    const credential = async (kind: string, identifier: string, expires: string | null) =>
      (
        await client.query<{ id: string }>(
          `update app.provider_credentials set identifier = $3, expires_on = $4 where id = (select id from app.provider_credentials where provider_user_id = $1 and kind = $2 order by created_at limit 1) returning id`,
          [user, kind, identifier, expires],
        )
      ).rows[0]?.id ?? null;
    const file = async (credentialId: string | null, part: string, name: string, signals: readonly string[] = []) => {
      const bytes = readFileSync(new URL(`./samples/${a.key}-${name}.jpg`, import.meta.url));
      const { width, height, sha256 } = inspectImage(bytes)!;
      await client.query(
        `insert into app.provider_files (provider_user_id, credential_id, part, bytes, width, height, sha256, original_sha256, signals, selfie_code) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [user, credentialId, part, bytes, width, height, sha256, createHash('sha256').update(bytes).digest('hex'), signals, part === 'SELFIE' ? a.number : null],
      );
    };
    const id = await credential('NATIONAL_ID', a.idNumber, '2029-12-31');
    await file(id, 'FRONT', 'id-front');
    await file(id, 'BACK', 'id-back');
    await file(await credential(a.licence[0], a.licence[1], '2028-12-31'), 'FRONT', 'licence', a.signals);
    if (a.degree) await file(await credential('MEDICAL_DEGREE', a.degree, null), 'FRONT', 'degree');
    await file(null, 'SELFIE', 'selfie');
    await client.query('update app.provider_profiles set declared_at = submitted_at where user_id = $1', [user]);
  }
}
