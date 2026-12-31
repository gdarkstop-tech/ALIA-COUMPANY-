import pg from 'pg';
import { loadEnv, resolveFileSecrets } from '../config/env';

/**
 * Opens, on a demo installation, the features the owner wants to try there: they stay switched off everywhere else until
 * the owner turns them on in the console with the approval they need. Refuses outside demo mode and in production.
 *
 *     pnpm db:open-demo
 *
 * Wound photos on a demo are pictures made for testing: the app says so where a photo is added.
 *
 * What it may never open: a feature that would judge a wound or name a disease (`ai.wound_assessment`,
 * `clinical.diagnostic_suggestions`). Those need clinical validation, not a test link.
 */
const OPEN = ['care.clinic_booking', 'care.home_visit_booking', 'commerce.checkout', 'wound.registry', 'wound.scan'];

/** Test delivery prices, one per governorate, by distance from Cairo. The owner sets the courier's real prices in the console. */
const DELIVERY: [governorate: string, egp: number, minDays: number, maxDays: number][] = [
  ['CAIRO', 40, 1, 2],
  ['GIZA', 45, 1, 2],
  ['QALYUBIA', 50, 1, 2],
  ['MONUFIA', 55, 2, 3],
  ['SHARQIA', 58, 2, 3],
  ['GHARBIA', 60, 2, 3],
  ['ALEXANDRIA', 62, 2, 3],
  ['BEHEIRA', 64, 2, 3],
  ['DAKAHLIA', 66, 2, 3],
  ['SUEZ', 68, 2, 3],
  ['ISMAILIA', 70, 2, 3],
  ['KAFR_EL_SHEIKH', 72, 2, 4],
  ['DAMIETTA', 74, 2, 4],
  ['PORT_SAID', 76, 2, 4],
  ['FAIYUM', 78, 2, 4],
  ['BENI_SUEF', 80, 2, 4],
  ['MINYA', 85, 3, 4],
  ['ASYUT', 90, 3, 5],
  ['SOHAG', 95, 3, 5],
  ['QENA', 100, 3, 5],
  ['LUXOR', 105, 3, 5],
  ['RED_SEA', 110, 3, 5],
  ['ASWAN', 115, 3, 6],
  ['MATROUH', 120, 3, 6],
  ['SOUTH_SINAI', 125, 4, 6],
  ['NEW_VALLEY', 135, 4, 7],
  ['NORTH_SINAI', 145, 4, 7],
];
const REASON = 'Private test link with made-up people only (DEMO_MODE). Not an approval for real patients.';

export async function openDemoFeatures(client: pg.ClientBase): Promise<string[]> {
  const { rows } = await client.query<{ key: string }>(
    `update app.feature_flags set enabled = true, evidence_ref = coalesce(evidence_ref, $2) where key = any($1) and not enabled returning key`,
    [OPEN, REASON],
  );
  return rows.map((r) => r.key);
}

/** Fills the prices nobody set yet; a price the owner entered is never touched. */
export async function openDemoDelivery(client: pg.ClientBase): Promise<number> {
  let n = 0;
  for (const [governorate, egp, min, max] of DELIVERY) {
    const r = await client.query(
      `update app.delivery_zones set active = true, fee_piasters = $2, eta_min_days = $3, eta_max_days = $4 where governorate = $1::app.governorate and fee_piasters is null and updated_by_user_id is null`,
      [governorate, egp * 100, min, max],
    );
    n += r.rowCount ?? 0;
  }
  return n;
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
    const zones = await openDemoDelivery(client);
    console.log(opened.length ? `✓ opened for the demo: ${opened.join(', ')}` : '✓ nothing to open');
    console.log(`✓ test delivery prices set: ${zones}`);
  } finally {
    await client.end();
  }
}
