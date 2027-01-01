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
// Not opened: rewards.nurse_bonus. What is given for an achievement, and how much, is the owner's decision (ADR 0042); no test figure stands in for it.
const OPEN = ['care.clinic_booking', 'care.home_visit_booking', 'commerce.checkout', 'wound.registry', 'wound.scan', 'assistant.library', 'ai.assistant', 'rewards.program', 'rewards.month_titles'];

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
 * The assistant's models on a demo (ADR 0044, ADR 0045). For now Google's general ones, free of charge: they chat and help
 * with the app, and never see a question about health (scope.ts). The medical one, MedGemma 27B, is put aside until the owner
 * comes back to it; with its key it comes first again. They answer once the owner puts a key of their own in the hosting
 * settings (AI_GEMINI_API_KEY, later AI_MEDGEMMA_API_KEY), and only for the made-up test accounts: a real person's account
 * still needs the approvals. On the free tier Google may use what is sent to improve its products. Usage counts here at the
 * paid price, so the limit below holds either way.
 */
const GEMINI = { provider: 'GEMINI', input: 1_500_000, output: 7_500_000, cached: 75_000, source: 'https://ai.google.dev/gemini-api/docs/pricing (2026-12-31)', priority: 5 } as const;
const MODELS = [
  {
    provider: 'MEDGEMMA', id: 'google/medgemma-27b-text-it', name: 'MedGemma 27B (medical)', input: 265_000, output: 650_000, cached: 53_000,
    source: 'https://featherless.ai/models/google/medgemma-27b-text-it (2027-01-01)', priority: 1, tiers: [['BASIC', 'low'], ['ADVANCED', 'medium'], ['PREMIUM', 'high']],
  },
  { ...GEMINI, id: 'gemini-4-hydrogen', name: 'Gemini Hydrogen', tiers: [['BASIC', 'low']] },
  { ...GEMINI, id: 'gemini-helium', name: 'Gemini Helium', tiers: [['ADVANCED', 'medium'], ['PREMIUM', 'high']] },
] as const;
/** The owner's decision of 1 January 2027: the app's assistant does not use Claude. */
const CLOSED = { provider: 'ANTHROPIC', reason: 'Owner decision, 1 January 2027: the assistant uses a medical model, not Claude.' } as const;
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
       values ($4::app.ai_provider, $1, $2, $5, $6, $7, $8, now(), true, '{CHAT}', $3)
       on conflict (provider, model_id) do nothing returning id`,
      [m.id, m.name, REASON, m.provider, m.input, m.output, m.cached, m.source],
    );
    if (!r.rows[0]) continue;
    n++;
    if (m.provider === 'MEDGEMMA') await client.query(`update app.ai_models set medical_specialized = true where id = $1`, [r.rows[0].id]);
    for (const [tier, effort] of m.tiers) {
      for (const route of m.provider === 'GEMINI' ? ['patient.chat'] : Object.keys(ROUTES)) {
        await client.query(`insert into app.ai_route_candidates (route_key, tier, model, priority, effort) values ($4, $1, $2, $5, $3) on conflict do nothing`, [tier, r.rows[0].id, effort, route, m.priority]);
      }
    }
  }
  if (n) {
    for (const [route, tokens] of Object.entries(ROUTES)) {
      await client.query(`update app.ai_routes set enabled = true, max_output_tokens = greatest(max_output_tokens, $2) where key = $1`, [route, tokens]);
    }
    await client.query(`update app.ai_budget set monthly_limit_micros = $1 where monthly_limit_micros is null`, [MONTHLY_LIMIT_MICROS]);
  }
  await client.query(`update app.ai_provider_controls set enabled = false, reason = $2 where provider = $1::app.ai_provider and enabled and updated_by_user_id is null`, [CLOSED.provider, CLOSED.reason]);
  return n;
}

/** Three neutral examples, so that the page is not empty and the test patient can try them. Only on a demo where nobody wrote one. */
export async function openDemoReplies(client: pg.ClientBase): Promise<number> {
  const examples: [phrases: string[], mode: 'EXACT' | 'GUIDE', ar: string | null, en: string | null, guidance: string | null, action: string | null][] = [
    [['خدمة العملاء', 'اكلم حد', 'عايز اكلمكم', 'customer service', 'talk to someone'], 'EXACT', 'خدمة العملاء لسه مش شغالة في النسخة التجريبية. لو محتاج دكتور أو ممرض، احجز من صفحة الرعاية.', 'Customer service is not open yet in this trial version. If you need a doctor or a nurse, book one from Care.', null, 'BOOK_NURSE'],
    [['مين انتم', 'انتم مين', 'مين عمل التطبيق', 'يعني ايه غير لي', 'who are you', 'who made this app'], 'EXACT', 'إحنا «غير لي»، تطبيق بيساعد الأسرة في مصر تعتني بالجروح في البيت وتوصل لدكتور أو ممرض متراجع ورقه.', 'We are Dress My Wound, an app that helps families in Egypt care for wounds at home and reach doctors and nurses whose papers were checked.', null, null],
    [['زعلان', 'متضايق', 'خايف', 'قلقان', 'i am sad', 'i am worried'], 'GUIDE', null, null, 'ابدأ بجملة تطمّن فيها الشخص بهدوء، وبعدها اسأله محتاج إيه دلوقتي. جملتين بس.', null],
  ];
  if ((await client.query('select 1 from app.assistant_replies limit 1')).rowCount || (await client.query(`select 1 from app.audit_log where action like 'assistant.reply%' limit 1`)).rowCount) return 0;
  for (const [phrases, mode, ar, en, guidance, action] of examples) {
    await client.query('insert into app.assistant_replies (phrases, mode, reply_ar, reply_en, guidance, action) values ($1, $2, $3, $4, $5, $6)', [phrases, mode, ar, en, guidance, action]);
  }
  return examples.length;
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
    console.log(`✓ clinicians whose achievements were counted: ${await giveDemoRewards(client)}`);
    console.log(`✓ models ready for a key: ${await openDemoAssistant(client)}`);
    console.log(`✓ demo accounts marked as test people: ${await markTestPeople(client)}`);
    console.log(`✓ sample replies written for the assistant: ${await openDemoReplies(client)}`);
    console.log(`✓ articles added for the assistant: ${await seedDemoLibrary(client)}`);
  } finally {
    await client.end();
  }
}
