import type pg from 'pg';

/**
 * The demo patient's family, so that the family's day, reminders and the week open on something. ENTIRELY SYNTHETIC, and only
 * for the demo patient's own profiles. Run by seed-demo-day; it adds each part once and ticks the days that have passed.
 */
type Reminder = [who: 'SELF' | 'MOTHER' | 'CHILD', kind: string, title: string, times: number[], everyDays: number];
const REMINDERS: Reminder[] = [
  ['SELF', 'MEDICATION', 'ميتفورمين', [9 * 60, 21 * 60], 1],
  ['SELF', 'DRESSING', 'تغيير ضمادة الجرح', [18 * 60], 2],
  ['MOTHER', 'MEDICATION', 'ميتفورمين', [8 * 60, 20 * 60], 1],
  ['MOTHER', 'READING', 'قياس الضغط', [10 * 60], 1],
  ['CHILD', 'MEDICATION', 'فيتامين د', [16 * 60], 1],
];
const READINGS: [who: 'SELF' | 'MOTHER' | 'CHILD', kind: string, unit: string, value: number, value2: number | null, daysAgo: number][] = [
  ['MOTHER', 'BLOOD_PRESSURE', 'mmHg', 134, 84, 1], ['MOTHER', 'BLOOD_PRESSURE', 'mmHg', 138, 86, 3], ['MOTHER', 'BLOOD_PRESSURE', 'mmHg', 136, 85, 9],
  ['MOTHER', 'BLOOD_GLUCOSE', 'mg/dL', 142, null, 2], ['MOTHER', 'BLOOD_GLUCOSE', 'mg/dL', 151, null, 10],
  ['CHILD', 'TEMPERATURE', '°C', 36.8, null, 2], ['CHILD', 'WEIGHT', 'kg', 24.5, null, 4],
];

export async function seedDemoFamily(client: pg.ClientBase): Promise<{ reminders: number; readings: number }> {
  const user = (await client.query<{ id: string }>(`select id from auth."user" where email = 'patient.demo@demo.ghayarly.test'`)).rows[0]?.id;
  const people = async () =>
    new Map((await client.query<{ relationship: string; id: string }>(
      `select a.relationship::text, p.id from app.patients p join app.patient_access a on a.patient_id = p.id and a.status = 'ACTIVE' where a.user_id = $1 and p.is_demo order by p.created_at desc`, [user])).rows.map((r) => [r.relationship, r.id]));
  if (!user) return { reminders: 0, readings: 0 };
  let who = await people();
  if (!who.has('CHILD')) {
    await client.query(
      `with p as (insert into app.patients (display_name, date_of_birth, sex, governorate, city, created_by_user_id, is_demo) values ('ياسين (الابن)', '2018-05-20', 'MALE', 'CAIRO', 'Nasr City', $1, true) returning id)
       insert into app.patient_access (patient_id, user_id, relationship, access_level, consent_basis, consent_statement_version, granted_by_user_id)
       select id, $1, 'CHILD', 'GUARDIAN', 'GUARDIAN_OF_MINOR', 'family-consent-v1', $1 from p`, [user]);
    who = await people();
  }
  let reminders = 0;
  for (const [person, kind, title, times, every] of REMINDERS) {
    const { rowCount } = await client.query(
      `insert into app.care_reminders (patient_id, kind, title, times, every_days, starts_on, created_by_user_id, created_at)
       select $1, $2, $3, $4, $5, app.cairo_today() - 14, $6, now() - interval '15 days'
       where not exists (select 1 from app.care_reminders where patient_id = $1 and kind = $2 and title = $3)`, [who.get(person), kind, title, times, every, user]);
    reminders += rowCount ?? 0;
  }
  // The days that have passed: most were ticked, a few were not, the way real weeks look.
  await client.query(
    `insert into app.care_reminder_checks (reminder_id, day, minute, done_at, done_by_user_id)
     select d.reminder_id, d.day, d.minute, d.at + interval '10 minutes', $1
     from app.care_reminders_due($2::uuid[], app.cairo_today() - 14, app.cairo_today() - 1) d
     where (extract(doy from d.day)::int * 7 + d.minute / 60) % 9 <> 0 on conflict do nothing`, [user, [...who.values()]]);
  let readings = 0;
  for (const person of ['MOTHER', 'CHILD'] as const) {
    if ((await client.query('select 1 from app.health_observations where patient_id = $1', [who.get(person)])).rowCount) continue;
    for (const [, kind, unit, value, value2, daysAgo] of READINGS.filter(([p]) => p === person)) {
      await client.query(
        `insert into app.health_observations (patient_id, kind, value, value2, unit, measured_at, provenance, recorded_by_user_id) values ($1, $2, $3, $4, $5, now() - make_interval(days => $6), 'CAREGIVER_REPORTED', $7)`,
        [who.get(person), kind, value, value2, unit, daysAgo, user]);
      readings++;
    }
  }
  return { reminders, readings };
}
