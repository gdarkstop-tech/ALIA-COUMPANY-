import pg from 'pg';
import { loadEnv, resolveFileSecrets } from '../config/env';

/**
 * Opens, on a demo installation, the features the owner wants to try there: they stay switched off everywhere else until
 * the owner turns them on in the console with the approval they need. Refuses outside demo mode and in production.
 *
 *     pnpm db:open-demo
 *
 * What it may never open: a feature that would judge a wound or name a disease (`ai.wound_assessment`,
 * `clinical.diagnostic_suggestions`). Those need clinical validation, not a test link.
 */
const OPEN = ['care.clinic_booking', 'care.home_visit_booking'];
const REASON = 'Private test link with made-up people only (DEMO_MODE). Not an approval for real patients.';

export async function openDemoFeatures(client: pg.ClientBase): Promise<string[]> {
  const { rows } = await client.query<{ key: string }>(
    `update app.feature_flags set enabled = true, evidence_ref = coalesce(evidence_ref, $2) where key = any($1) and not enabled returning key`,
    [OPEN, REASON],
  );
  return rows.map((r) => r.key);
}

if (/(^|[\\/])open-demo\.ts$/.test(process.argv[1] ?? '')) {
  const source = resolveFileSecrets(process.env);
  const env = loadEnv({ ...source, ...(source.NODE_ENV === 'production' ? { DATABASE_URL_OWNER: '' } : {}) });
  if (env.NODE_ENV === 'production' && env.DEPLOYMENT_ENVIRONMENT !== 'staging') throw new Error('Refusing to open demo features in production');
  if (!env.DEMO_MODE) throw new Error('Refusing to run: DEMO_MODE must be true');
  if (!source.DATABASE_URL_OWNER) throw new Error('DATABASE_URL_OWNER is required');
  const client = new pg.Client({ connectionString: source.DATABASE_URL_OWNER });
  await client.connect();
  try {
    const opened = await openDemoFeatures(client);
    console.log(opened.length ? `✓ opened for the demo: ${opened.join(', ')}` : '✓ nothing to open');
  } finally {
    await client.end();
  }
}
