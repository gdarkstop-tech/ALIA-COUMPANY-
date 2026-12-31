import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { loadEnv, resolveFileSecrets } from '../config/env';
import { seedDemoFamily } from './demo-family';
import { seedDemoRewards } from './demo-rewards';

/**
 * Fills the coming days of the demo accounts, so that a demo opens on a working day instead of empty screens:
 * bookable demo doctors, a few confirmed visits, and readings for the demo patient. ENTIRELY SYNTHETIC.
 *
 *     pnpm db:demo-day
 *
 * Kept apart from the seed because it depends on today's date: run it again whenever the visits have passed. It adds
 * nothing for a clinician who still has visits ahead. The same rules as the seed apply: demo mode only, never in
 * production.
 */
const PEOPLE = ['reader-r1', 'reader-r2', 'reader-r3', 'reader-r4', 'reader-r5', 'reader-r6', 'reader-r7'];
const STREETS = [
  ['الدقي', 'شارع التحرير', 'عنوان تجريبي، شارع التحرير، الدور الثالث'],
  ['الدقي', 'شارع مصدق', 'عنوان تجريبي، شارع مصدق، الدور الأول'],
  ['المهندسين', 'جامعة الدول', 'عنوان تجريبي، جامعة الدول العربية، الدور الخامس'],
] as const;

/** [days from today, Cairo hour, minute, person] — `patient` is the demo patient's own visit. */
type Slot = [day: number, hour: number, minute: number, person: number | 'patient'];
const DOCTOR_DAY: Slot[] = [[0, 0, 0, 0], [0, 1, 0, 1], [0, 2, 0, 3], [1, 11, 0, 2], [1, 12, 0, 4], [2, 17, 30, 'patient'], [3, 13, 0, 5], [4, 11, 30, 6], [4, 12, 30, 0], [6, 11, 0, 3], [8, 12, 0, 1], [10, 13, 0, 2]];
const NURSE_DAY: Slot[] = [[0, 0, 30, 6], [0, 2, 0, 4], [1, 10, 0, 2], [1, 13, 0, 5], [4, 16, 0, 'patient'], [6, 10, 0, 1], [9, 11, 0, 3]];

const READINGS: [kind: string, unit: string, value: number, value2: number | null, daysAgo: number, context: string | null][] = [
  ['BLOOD_GLUCOSE', 'mg/dL', 118, null, 1, 'FASTING'], ['BLOOD_GLUCOSE', 'mg/dL', 131, null, 5, 'FASTING'], ['BLOOD_GLUCOSE', 'mg/dL', 124, null, 9, 'FASTING'],
  ['BLOOD_PRESSURE', 'mmHg', 122, 79, 2, null], ['BLOOD_PRESSURE', 'mmHg', 128, 82, 8, null],
  ['PAIN_SCORE', '/10', 3, null, 1, null], ['PAIN_SCORE', '/10', 5, null, 6, null],
];

export async function seedDemoDay(client: pg.PoolClient): Promise<{ visits: number; readings: number; paid: number }> {
  const email = (key: string) => `${key}@demo.ghayarly.test`;
  const one = async (sql: string, args: unknown[]) => (await client.query<{ id: string }>(sql, args)).rows[0]?.id;
  const salma = (await client.query<{ id: string; user_id: string; display_name: string }>(
    `select p.id, u.id as user_id, p.display_name from app.patients p join auth."user" u on u.id = p.linked_user_id where u.email = $1 and p.is_demo`, [email('patient.demo')])).rows[0];
  const readers = new Map((await client.query<{ email: string; id: string; user_id: string; display_name: string }>(
    `select u.email, p.id, u.id as user_id, p.display_name from app.patients p join auth."user" u on u.id = p.linked_user_id where u.email = any($1) and p.is_demo`, [PEOPLE.map(email)])).rows.map((r) => [r.email, r]));

  // Every approved demo doctor receives patients in a (made up) clinic.
  await client.query(
    `insert into app.doctor_offerings (provider_user_id, kind, duration_minutes, price_piasters, clinic_address_ar, clinic_address_en)
     select user_id, 'DOCTOR_CLINIC', 30, fee_piasters, 'عيادة تجريبية، ليست عنوانًا حقيقيًا', 'Demo clinic, not a real address'
     from app.provider_profiles where is_demo and provider_type = 'DOCTOR' and verification_status = 'APPROVED' and user_id not in (select id from auth."user" where email = $1)
     on conflict (provider_user_id, kind) do nothing`, [email('clinician.tester')]);

  const provider = (key: string) => one(`select u.id from auth."user" u join app.provider_profiles p on p.user_id = u.id where u.email = $1 and p.is_demo`, [email(key)]);
  /** One confirmed visit at `at` (SQL giving a timestamptz, or null for "leave it out"). Nothing when that time is taken. */
  const book = async (id: string, who: { id: string; user_id: string; display_name: string }, place: readonly [string, string, string], at: string, args: unknown[] = []) =>
    (
      await client.query(
        `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status,
           price_piasters, service_id, offering_id, visit_governorate, visit_city, visit_district, visit_address, contact_phone, respond_by, requested_at, confirmed_at)
         select $1, (case when n.nurse then 'NURSE_HOME_VISIT' else 'DOCTOR_CLINIC' end)::app.appointment_kind, p.user_id, $3, $4, $5, p.display_name_ar, p.display_name_en, v.at, v.at + interval '30 minutes', 'CONFIRMED',
           p.fee_piasters, case when n.nurse then (select id from app.nursing_services where code = 'WOUND_DRESSING') end,
           case when not n.nurse then (select id from app.doctor_offerings o where o.provider_user_id = p.user_id and o.kind = 'DOCTOR_CLINIC') end,
           case when n.nurse then 'GIZA'::app.governorate end, case when n.nurse then $6 end, case when n.nurse then $7 end, case when n.nurse then $8 end, case when n.nurse then '+201000000000' end,
           v.at + interval '1 hour', now() - interval '1 day', now() - interval '20 hours'
         from app.provider_profiles p, lateral (select p.provider_type = 'NURSE' as nurse) n, lateral (${at}) v
         where p.user_id = $2 and v.at is not null
         on conflict do nothing`,
        [`BK-${randomBytes(4).toString('hex').toUpperCase()}`, id, who.id, who.user_id, who.display_name, ...place, ...args],
      )
    ).rowCount ?? 0;

  let visits = 0;
  for (const [key, slots] of [['doctor.demo', DOCTOR_DAY], ['nurse.demo', NURSE_DAY]] as const) {
    const id = await provider(key);
    if (!id || (await client.query(`select 1 from app.appointments where provider_user_id = $1 and starts_at > now() and status in ('REQUESTED', 'CONFIRMED')`, [id])).rowCount) continue;
    for (const [i, [day, hour, minute, person]] of slots.entries()) {
      const who = person === 'patient' ? salma : readers.get(email(PEOPLE[person]!));
      if (!who) continue;
      // Today's visits start from the next full hour; those that would pass midnight in Cairo are left out.
      visits += await book(id, who, STREETS[i % STREETS.length]!,
        `select t.at from (select case when $9::int = 0
             then date_trunc('hour', now()) + make_interval(hours => 1 + $10::int, mins => $11::int)
             else (date_trunc('day', now() at time zone 'Africa/Cairo') + make_interval(days => $9::int, hours => $10::int, mins => $11::int)) at time zone 'Africa/Cairo' end as at) t
         where $9::int > 0 or (t.at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date`, [day, hour, minute]);
    }
  }

  // Days that have gone by are closed, and one visit has just passed: the question "did they come?" has something to ask about (ADR 0040).
  await client.query(
    `update app.appointments a set status = 'COMPLETED', completed_at = a.ends_at from auth."user" u
     where u.id = a.booked_by_user_id and u.email = any($1) and exists (select 1 from app.provider_profiles p where p.user_id = a.provider_user_id and p.is_demo) and a.status in ('CONFIRMED', 'IN_PROGRESS') and a.ends_at < now() - interval '20 hours'`,
    [PEOPLE.map(email)]);
  for (const [key, person] of [['doctor.demo', 5], ['nurse.demo', 1]] as const) {
    const id = await provider(key);
    const who = readers.get(email(PEOPLE[person]!));
    if (!id || !who || (await client.query(`select 1 from app.appointments where provider_user_id = $1 and starts_at < now() - interval '15 minutes' and status = 'CONFIRMED'`, [id])).rowCount) continue;
    visits += await book(id, who, STREETS[1], `select date_trunc('hour', now()) + floor(extract(minute from now()) / 5) * interval '5 minutes' - interval '40 minutes' as at`);
  }

  // The demo patient's mother goes to the demo doctor and has no nurse yet: the doctor's recommendation waits on her page (ADR 0041).
  const doctor = await provider('doctor.demo');
  const nurse = await provider('nurse.demo');
  const mother = salma && (await client.query<{ id: string; display_name: string }>(
    `select p.id, p.display_name from app.patients p join app.patient_access a on a.patient_id = p.id and a.status = 'ACTIVE' where a.user_id = $1 and a.relationship = 'MOTHER' and p.is_demo order by p.created_at limit 1`, [salma.user_id])).rows[0];
  if (doctor && nurse && mother && !(await client.query(`select 1 from app.appointments where provider_user_id = $1 and patient_id = $2 and starts_at > now()`, [doctor, mother.id])).rowCount) {
    visits += await book(doctor, { ...mother, user_id: salma.user_id }, STREETS[0], `select (date_trunc('day', now() at time zone 'Africa/Cairo') + interval '7 days 12 hours') at time zone 'Africa/Cairo' as at`);
    await client.query(
      `insert into app.nurse_recommendations (patient_id, doctor_user_id, nurse_user_id, note) select $1, $2, $3, 'تأتي إلى البيت، ومعتادة على غيار القدم السكري.'
       where not exists (select 1 from app.nurse_recommendations where patient_id = $1 and doctor_user_id = $2)`, [mother.id, doctor, nurse]);
  }

  // One day each on which every time is taken, so that the calendar has a red day to show.
  for (const [key, ahead] of [['doctor.demo', 5], ['nurse.demo', 3]] as const) {
    const id = await provider(key);
    if (!id || (await client.query(`select 1 from app.provider_days($1, 30, (now() at time zone 'Africa/Cairo')::date, 30) where state = 'FULL'`, [id])).rowCount) continue;
    const people = PEOPLE.map((k) => readers.get(email(k))).filter((r) => r !== undefined);
    for (let i = 0; people.length && i < 40; i++) {
      const added = await book(id, people[i % people.length]!, STREETS[0], `select min(starts_at) as at from app.provider_slots($2, 30, (now() at time zone 'Africa/Cairo')::date + $9::int, 1)`, [ahead]);
      if (!added) break;
      visits += added;
    }
  }

  let readings = 0;
  if (salma && !(await client.query('select 1 from app.health_observations where patient_id = $1', [salma.id])).rowCount) {
    for (const [kind, unit, value, value2, daysAgo, context] of READINGS) {
      await client.query(
        `insert into app.health_observations (patient_id, kind, value, value2, unit, context, measured_at, provenance, recorded_by_user_id) values ($1, $2, $3, $4, $5, $6, now() - make_interval(days => $7), 'PATIENT_REPORTED', $8)`,
        [salma.id, kind, value, value2, unit, context, daysAgo, salma.user_id]);
      readings++;
    }
  }
  return { visits, readings, paid: await payDemoVisits(client) };
}

const JOINED = "now() - interval '1 year 6 days'";
/**
 * The three demo accounts have just completed a year with us, so that the year page has something to show; and every demo
 * clinician has a number for colleagues. The numbers are made up, on a prefix no Egyptian network uses: they ring nowhere.
 */
export async function seedDemoYears(client: pg.ClientBase): Promise<{ members: number; phones: number }> {
  const demo = ['patient.demo', 'doctor.demo', 'nurse.demo'].map((k) => `${k}@demo.ghayarly.test`);
  const members = await client.query(`update auth."user" set "createdAt" = ${JOINED} where email = any($1) and "createdAt" > ${JOINED}`, [demo]);
  await client.query(
    `update app.provider_profiles p set created_at = least(p.created_at, ${JOINED}), experience_set_on = least(p.experience_set_on, (${JOINED})::date)
     from auth."user" u where u.id = p.user_id and u.email = any($1) and p.is_demo and p.experience_set_on > (${JOINED})::date`, [demo]);
  const phones = await client.query(
    `insert into app.provider_colleague_phones (provider_user_id, phone)
     select user_id, '+2019' || lpad(row_number() over (order by user_id)::text, 8, '0') from app.provider_profiles where is_demo and verification_status = 'APPROVED' on conflict do nothing`);
  return { members: members.rowCount ?? 0, phones: phones.rowCount ?? 0 };
}

/** Visits are paid by card (ADR 0036): the made-up visits between made-up people get their test payment, always in test mode. */
export async function payDemoVisits(client: pg.ClientBase): Promise<number> {
  const { rowCount } = await client.query(
    `with due as (
       select a.id, a.price_piasters + a.service_fee_piasters as total, coalesce(a.confirmed_at, a.requested_at) as at from app.appointments a
       join app.provider_profiles p on p.user_id = a.provider_user_id and p.is_demo
       join auth."user" u on u.id = a.booked_by_user_id and u.email like '%@demo.ghayarly.test'
       where a.status in ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW') and a.payment_status = 'UNPAID' and a.pay_by is null and a.price_piasters > 0),
     cards as (
       insert into app.payments (appointment_id, provider, mode, status, amount_piasters, provider_order_id, transaction_id, last_verified_at, created_at)
       select id, 'DEMO', 'TEST', 'PAID', total, 'demo-' || replace(id::text, '-', ''), 'demo-' || replace(id::text, '-', ''), at, at from due returning appointment_id)
     update app.appointments a set payment_status = 'PAID', paid_at = due.at from due join cards on cards.appointment_id = due.id where a.id = due.id`,
  );
  return rowCount ?? 0;
}

if (/(^|[\\/])seed-demo-day\.ts$/.test(process.argv[1] ?? '')) {
  const source = resolveFileSecrets(process.env);
  const env = loadEnv({ ...source, ...(source.NODE_ENV === 'production' ? { DATABASE_URL_OWNER: '' } : {}) });
  if (env.NODE_ENV === 'production' && env.DEPLOYMENT_ENVIRONMENT !== 'staging') throw new Error('Refusing to write synthetic data in production');
  if (!env.DEMO_MODE) throw new Error('Refusing to run: DEMO_MODE must be true');
  if (!source.DATABASE_URL_OWNER) throw new Error('DATABASE_URL_OWNER is required');
  const pool = new pg.Pool({ connectionString: source.DATABASE_URL_OWNER });
  const client = await pool.connect();
  try {
    await client.query('begin');
    const done = await seedDemoDay(client);
    const family = await seedDemoFamily(client);
    const years = await seedDemoYears(client);
    const months = await seedDemoRewards(client);
    done.paid += await payDemoVisits(client);
    await client.query('commit');
    console.log(`✓ demo day: ${done.visits} visits, ${done.readings} readings, ${done.paid} visits paid with the test card`);
    console.log(`✓ demo years: ${years.members} members a year with us, ${years.phones} numbers for colleagues`);
    console.log(`✓ demo months: ${months.visits} finished visits, ${months.reviews} reviews`);
    console.log(`✓ demo family: ${family.reminders} reminders, ${family.readings} readings`);
  } catch (e) {
    await client.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}
