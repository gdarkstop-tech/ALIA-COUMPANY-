import pg from 'pg';
import { seedDemoLibrary } from './demo-library';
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
const OPEN = ['care.clinic_booking', 'care.home_visit_booking', 'commerce.checkout', 'wound.registry', 'wound.scan', 'assistant.library', 'ai.assistant', 'rewards.program', 'rewards.nurse_bonus', 'rewards.month_titles'];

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

/**
 * The assistant's models on a demo: Google's free ones, stronger with a higher plan. They answer only once the owner puts a
 * key of their own in the hosting settings (AI_GEMINI_API_KEY), and only for the made-up test accounts: a real person's
 * account still needs the data-processing and clinical approvals. On the free tier Google may use what is sent to improve
 * its products, one more reason for made-up data only. Usage counts here at the paid price, so the limit below holds either way.
 * Prices and models: https://ai.google.dev/gemini-api/docs/pricing, read 31 December 2026.
 */
const MODELS = [
  { id: 'gemini-4-hydrogen', name: 'Gemini Hydrogen', tiers: [['BASIC', 'low']] },
  { id: 'gemini-helium', name: 'Gemini Helium', tiers: [['ADVANCED', 'medium'], ['PREMIUM', 'high']] },
] as const;
const MONTHLY_LIMIT_MICROS = 5_000_000;
/** The parts of the app that write with a model: the assistant, the weekly summary, and the clinicians' note helper. */
const ROUTES: Record<string, number> = { 'patient.chat': 8192, 'patient.health_summary': 6000, 'clinician.documentation': 8192 };
/** Made-up people. As internal test accounts they may use what waits for approvals; real accounts still may not. */
const TEST_PEOPLE = ['patient.demo@demo.ghayarly.test', 'doctor.demo@demo.ghayarly.test', 'nurse.demo@demo.ghayarly.test'];

/** Never touches a model, a price or a limit somebody set in the console. */
export async function openDemoAssistant(client: pg.ClientBase): Promise<number> {
  let n = 0;
  for (const m of MODELS) {
    const r = await client.query<{ id: string }>(
      `insert into app.ai_models (provider, model_id, display_name, input_price_micros, output_price_micros, cache_read_price_micros, price_source, price_verified_at, active, capabilities, notes)
       values ('GEMINI', $1, $2, 1500000, 7500000, 75000, 'https://ai.google.dev/gemini-api/docs/pricing (2026-12-31)', now(), true, '{CHAT}', $3)
       on conflict (provider, model_id) do nothing returning id`,
      [m.id, m.name, REASON],
    );
    if (!r.rows[0]) continue;
    n++;
    for (const [tier, effort] of m.tiers) {
      for (const route of Object.keys(ROUTES)) {
        await client.query(`insert into app.ai_route_candidates (route_key, tier, model, priority, effort) values ($4, $1, $2, 5, $3) on conflict do nothing`, [tier, r.rows[0].id, effort, route]);
      }
    }
  }
  if (n) {
    for (const [route, tokens] of Object.entries(ROUTES)) {
      await client.query(`update app.ai_routes set enabled = true, max_output_tokens = greatest(max_output_tokens, $2) where key = $1`, [route, tokens]);
    }
    await client.query(`update app.ai_budget set monthly_limit_micros = $1 where monthly_limit_micros is null`, [MONTHLY_LIMIT_MICROS]);
  }
  return n;
}

export async function markTestPeople(client: pg.ClientBase): Promise<number> {
  const r = await client.query(
    `update app.user_profiles set account_kind = 'INTERNAL_TEST' where account_kind = 'STANDARD' and user_id in (select id from auth."user" where email = any($1))`,
    [TEST_PEOPLE],
  );
  return r.rowCount ?? 0;
}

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

/** Test fees on a visit, per plan, so that the difference can be seen. The owner sets the real ones in the console (Finance); a fee someone set is never touched. */
export async function openDemoFees(client: pg.ClientBase): Promise<number> {
  const { rowCount } = await client.query(
    `update app.billing_plans p set service_fee_bps = t.bps from (values ('SILVER'::app.plan_code, 500), ('GOLD', 250), ('PLATINUM', 0)) t(code, bps)
     where p.code = t.code and p.service_fee_bps is null and p.updated_by_user_id is null`,
  );
  return rowCount ?? 0;
}

/** Test gifts for a year with us, and a larger one after two, for each kind of member. The owner sets the real ones in the console (Discounts); nothing is added once there is one. */
export async function openDemoYearGifts(client: pg.ClientBase): Promise<number> {
  const { rowCount } = await client.query(
    `insert into app.discounts (name_ar, name_en, kind, value, scope, active, min_years, audience)
     select case y when 1 then 'هدية السنة الأولى' else 'هدية السنة الثانية' end, case y when 1 then 'First year gift' else 'Second year gift' end, 'PERCENT', percent, 'ALL', true, y, who::app.member_kind
     from (values (1, 'PATIENT', 10), (2, 'PATIENT', 15), (1, 'DOCTOR', 15), (2, 'DOCTOR', 20), (1, 'NURSE', 15), (2, 'NURSE', 20)) t(y, who, percent)
     where not exists (select 1 from app.discounts where min_years is not null)`,
  );
  return rowCount ?? 0;
}

/**
 * Test figures for staying in the app (ADR 0042): what the fee loses with the same clinician, and the nurse's bonus of a month.
 * The owner sets the real ones in the console (Rewards), against what the app earns; nothing is added where there is a step.
 */
export async function openDemoRewards(client: pg.ClientBase): Promise<number> {
  const together = await client.query(`insert into app.together_steps (after_visits, fee_off_percent) select * from (values (3, 25), (6, 50)) t(a, b) where not exists (select 1 from app.together_steps)`);
  const bonus = await client.query(`insert into app.nurse_bonus_steps (visits, bonus_piasters) select * from (values (10, 4000), (20, 6000), (40, 14000)) t(a, b) where not exists (select 1 from app.nurse_bonus_steps)`);
  return (together.rowCount ?? 0) + (bonus.rowCount ?? 0);
}

/** What the demo months already earned, both months: the hourly round looks only a few days back. */
export async function giveDemoRewards(client: pg.ClientBase): Promise<number> {
  const { rows } = await client.query<{ id: string }>(`select p.user_id as id from app.provider_profiles p where p.is_demo and p.verification_status = 'APPROVED'`);
  for (const r of rows) await client.query(`select app.achievements_collect($1)`, [r.id]);
  await client.query(`select app.rewards_round()`);
  return rows.length;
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
    console.log(`✓ test fees on visits set: ${await openDemoFees(client)}`);
    console.log(`✓ test gifts for years with us: ${await openDemoYearGifts(client)}`);
    console.log(`✓ test steps for the rewards: ${await openDemoRewards(client)}`);
    console.log(`✓ clinicians whose achievements were counted: ${await giveDemoRewards(client)}`);
    console.log(`✓ models ready for a key: ${await openDemoAssistant(client)}`);
    console.log(`✓ demo accounts marked as test people: ${await markTestPeople(client)}`);
    console.log(`✓ articles added for the assistant: ${await seedDemoLibrary(client)}`);
  } finally {
    await client.end();
  }
}
