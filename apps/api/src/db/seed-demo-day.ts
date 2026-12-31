import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { loadEnv, resolveFileSecrets } from '../config/env';
import { seedDemoFamily } from './demo-family';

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

  let visits = 0;
  for (const [key, slots] of [['doctor.demo', DOCTOR_DAY], ['nurse.demo', NURSE_DAY]] as const) {
    const id = await one(`select u.id from auth."user" u join app.provider_profiles p on p.user_id = u.id where u.email = $1 and p.is_demo`, [email(key)]);
    if (!id || (await client.query(`select 1 from app.appointments where provider_user_id = $1 and starts_at > now() and status in ('REQUESTED', 'CONFIRMED')`, [id])).rowCount) continue;
    const nurse = key === 'nurse.demo';
    for (const [i, [day, hour, minute, person]] of slots.entries()) {
      const who = person === 'patient' ? salma : readers.get(email(PEOPLE[person]!));
      if (!who) continue;
      const [city, district, address] = STREETS[i % STREETS.length]!;
      // Today's visits start from the next full hour; those that would pass midnight in Cairo are left out.
      const { rowCount } = await client.query(
        `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status,
           price_piasters, service_id, offering_id, visit_governorate, visit_city, visit_district, visit_address, contact_phone, respond_by, requested_at, confirmed_at)
         select $1, (case when $6 then 'NURSE_HOME_VISIT' else 'DOCTOR_CLINIC' end)::app.appointment_kind, p.user_id, $3, $4, $5, p.display_name_ar, p.display_name_en, v.at, v.at + interval '30 minutes', 'CONFIRMED',
           p.fee_piasters, case when $6 then (select id from app.nursing_services where code = 'WOUND_DRESSING') end,
           case when not $6 then (select id from app.doctor_offerings o where o.provider_user_id = p.user_id and o.kind = 'DOCTOR_CLINIC') end,
           case when $6 then 'GIZA'::app.governorate end, case when $6 then $10 end, case when $6 then $11 end, case when $6 then $12 end, case when $6 then '+201000000000' end,
           now() + interval '1 hour', now() - interval '1 day', now() - interval '20 hours'
         from app.provider_profiles p, lateral (select case when $7 = 0
             then date_trunc('hour', now()) + make_interval(hours => 1 + $8, mins => $9)
             else (date_trunc('day', now() at time zone 'Africa/Cairo') + make_interval(days => $7, hours => $8, mins => $9)) at time zone 'Africa/Cairo' end as at) v
         where p.user_id = $2 and ($7 > 0 or (v.at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date)`,
        [`BK-${randomBytes(4).toString('hex').toUpperCase()}`, id, who.id, who.user_id, who.display_name, nurse, day, hour, minute, city, district, address],
      );
      visits += rowCount ?? 0;
    }
  }

  // One day each on which every time is taken, so that the calendar has a red day to show.
  for (const [key, ahead] of [['doctor.demo', 5], ['nurse.demo', 3]] as const) {
    const id = await one(`select u.id from auth."user" u join app.provider_profiles p on p.user_id = u.id where u.email = $1 and p.is_demo`, [email(key)]);
    if (!id || (await client.query(`select 1 from app.provider_days($1, 30, (now() at time zone 'Africa/Cairo')::date, 30) where state = 'FULL'`, [id])).rowCount) continue;
    const people = PEOPLE.map((k) => readers.get(email(k))).filter((r) => r !== undefined);
    const nurse = key === 'nurse.demo';
    const [city, district, address] = STREETS[0];
    for (let i = 0; people.length && i < 40; i++) {
      const who = people[i % people.length]!;
      const { rowCount } = await client.query(
        `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status,
           price_piasters, service_id, offering_id, visit_governorate, visit_city, visit_district, visit_address, contact_phone, respond_by, requested_at, confirmed_at)
         select $1, (case when $6 then 'NURSE_HOME_VISIT' else 'DOCTOR_CLINIC' end)::app.appointment_kind, p.user_id, $3, $4, $5, p.display_name_ar, p.display_name_en, s.starts_at, s.ends_at, 'CONFIRMED',
           p.fee_piasters, case when $6 then (select id from app.nursing_services where code = 'WOUND_DRESSING') end,
           case when not $6 then (select id from app.doctor_offerings o where o.provider_user_id = p.user_id and o.kind = 'DOCTOR_CLINIC') end,
           case when $6 then 'GIZA'::app.governorate end, case when $6 then $8 end, case when $6 then $9 end, case when $6 then $10 end, case when $6 then '+201000000000' end,
           now() + interval '1 hour', now() - interval '1 day', now() - interval '20 hours'
         from app.provider_profiles p,
           lateral (select * from app.provider_slots(p.user_id, 30, (now() at time zone 'Africa/Cairo')::date + $7::int, 1) order by 1 limit 1) s
         where p.user_id = $2`,
        [`BK-${randomBytes(4).toString('hex').toUpperCase()}`, id, who.id, who.user_id, who.display_name, nurse, ahead, city, district, address],
      );
      if (!rowCount) break;
      visits++;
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

/** Visits are paid by card (ADR 0036): the made-up visits between made-up people get their test payment, always in test mode. */
export async function payDemoVisits(client: pg.ClientBase): Promise<number> {
  const { rowCount } = await client.query(
    `with due as (
       select a.id, a.price_piasters, coalesce(a.confirmed_at, a.requested_at) as at from app.appointments a
       join app.provider_profiles p on p.user_id = a.provider_user_id and p.is_demo
       join auth."user" u on u.id = a.booked_by_user_id and u.email like '%@demo.ghayarly.test'
       where a.status in ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW') and a.payment_status = 'UNPAID' and a.pay_by is null and a.price_piasters > 0),
     cards as (
       insert into app.payments (appointment_id, provider, mode, status, amount_piasters, provider_order_id, transaction_id, last_verified_at, created_at)
       select id, 'DEMO', 'TEST', 'PAID', price_piasters, 'demo-' || replace(id::text, '-', ''), 'demo-' || replace(id::text, '-', ''), at, at from due returning appointment_id)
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
    await client.query('commit');
    console.log(`✓ demo day: ${done.visits} visits, ${done.readings} readings, ${done.paid} visits paid with the test card`);
    console.log(`✓ demo family: ${family.reminders} reminders, ${family.readings} readings`);
  } catch (e) {
    await client.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}
