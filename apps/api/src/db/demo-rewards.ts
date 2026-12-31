import { randomBytes } from 'node:crypto';
import type pg from 'pg';

/**
 * Two months of finished visits for the demo doctor and nurse, and what the made-up patients said about them, so that the
 * achievements, the nurse's bonus and the titles of the month open on something (ADR 0042). ENTIRELY SYNTHETIC. Run by
 * seed-demo-day: last month and this one are filled up to a number, so running it again adds only what a new month needs.
 * Its own visits are known by when they began: three minutes past the hour.
 */
const READERS = ['reader-r1', 'reader-r2', 'reader-r3', 'reader-r4', 'reader-r5', 'reader-r6', 'reader-r7'];
const PER_MONTH = { 'doctor.demo': 9, 'nurse.demo': 16 } as const;
/** One vote each: the average is a little under five, as it would be. */
const RATINGS = [5, 5, 4, 5, 5, 5, 5];
const WORDS: Record<keyof typeof PER_MONTH, (string | null)[]> = {
  'doctor.demo': ['شرح لي الخطوات بهدوء وأجاب عن كل أسئلتي.', null, 'الموعد تأخر قليلًا، لكن الكشف كان دقيقًا.', 'طمأنني على الجرح ومتى أعود.', null, 'يسمع قبل أن يتكلم.', null],
  'nurse.demo': ['جاءت في موعدها وكان الغيار هادئًا.', 'علّمتني كيف أعتني بالجرح بين الزيارات.', null, null, 'نظيفة ومرتبة في كل خطوة.', null, 'سألت عني في اليوم التالي.'],
};
/** The demo patient stays with the nurse: three visits, the last one yesterday and not rated yet. */
const PATIENT_DAYS_AGO = [22, 12, 1];

export async function seedDemoRewards(client: pg.ClientBase): Promise<{ visits: number; reviews: number }> {
  const email = (key: string) => `${key}@demo.ghayarly.test`;
  type Who = { id: string; user_id: string; display_name: string };
  const people = new Map((await client.query<Who & { email: string }>(
    `select u.email, p.id, u.id as user_id, p.display_name from app.patients p join auth."user" u on u.id = p.linked_user_id where u.email = any($1) and p.is_demo`, [[...READERS, 'patient.demo'].map(email)])).rows.map((r) => [r.email, r]));
  const readers = READERS.map((k) => people.get(email(k))).filter((r) => r !== undefined);
  if (readers.length < READERS.length) return { visits: 0, reviews: 0 };

  const add = async (provider: string, who: Who, at: string) =>
    (
      await client.query<{ id: string }>(
        `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status, price_piasters, service_id,
           visit_governorate, visit_city, visit_district, visit_address, contact_phone, respond_by, requested_at, confirmed_at, started_at, completed_at)
         select $1, (case when p.provider_type = 'DOCTOR' then 'DOCTOR_CLINIC' else 'NURSE_HOME_VISIT' end)::app.appointment_kind, p.user_id, $3, $4, $5, p.display_name_ar, p.display_name_en, v.at, v.at + interval '30 minutes', 'COMPLETED', p.fee_piasters,
           case when p.provider_type = 'NURSE' then (select s.id from app.nursing_services s where s.code = 'WOUND_DRESSING') end,
           case when n.nurse then 'GIZA'::app.governorate end, case when n.nurse then 'الدقي' end, case when n.nurse then 'شارع مصدق' end, case when n.nurse then 'عنوان تجريبي، شارع مصدق، الدور الأول' end, case when n.nurse then '+201900000000' end,
           v.at - interval '1 day', v.at - interval '2 days', v.at - interval '47 hours', v.at + interval '3 minutes', v.at + interval '30 minutes'
         from app.provider_profiles p, lateral (select p.provider_type = 'NURSE' as nurse) n, lateral (select $6::timestamptz as at) v where p.user_id = $2 returning id`,
        [`BK-${randomBytes(4).toString('hex').toUpperCase()}`, provider, who.id, who.user_id, who.display_name, at])
    ).rows[0]!.id;

  let visits = 0;
  let reviews = 0;
  for (const key of ['doctor.demo', 'nurse.demo'] as const) {
    const provider = (await client.query<{ id: string }>(`select p.user_id as id from app.provider_profiles p join auth."user" u on u.id = p.user_id where u.email = $1 and p.is_demo and p.verification_status = 'APPROVED'`, [email(key)])).rows[0]?.id;
    if (!provider) continue;
    const salma = people.get(email('patient.demo'));
    if (key === 'nurse.demo' && salma) {
      // Counted once: a later run finds the visits there and leaves them.
      const { rows } = await client.query<{ n: number }>(`select count(*)::int as n from app.appointments where provider_user_id = $1 and booked_by_user_id = $2 and status = 'COMPLETED' and started_at is not null`, [provider, salma.user_id]);
      if (!rows[0]!.n) {
        for (const days of PATIENT_DAYS_AGO) {
          const { rows: t } = await client.query<{ at: string }>(`select ((date_trunc('day', now() at time zone 'Africa/Cairo') - make_interval(days => $1) + interval '15 hours') at time zone 'Africa/Cairo')::text as at`, [days]);
          await add(provider, salma, t[0]!.at);
          visits++;
        }
      }
    }
    for (const back of [1, 0]) {
      // The hours of that month that are at least a day old, spread evenly over it, three a day at most.
      const { rows: free } = await client.query<{ at: string; have: number }>(
        `with m as (select date_trunc('month', now() at time zone 'Africa/Cairo') - make_interval(months => $2) as first),
           have as (select count(*)::int as n from app.appointments a, m where a.provider_user_id = $1 and a.status = 'COMPLETED' and a.started_at = a.starts_at + interval '3 minutes' and date_trunc('month', a.completed_at at time zone 'Africa/Cairo') = m.first)
         select ((d + make_interval(hours => h)) at time zone 'Africa/Cairo')::text as at, have.n as have
         from m, have, generate_series(m.first, m.first + interval '1 month - 1 day', interval '1 day') d, unnest(array[9, 12, 18]) h
         where (d + make_interval(hours => h)) at time zone 'Africa/Cairo' < now() - interval '27 hours' order by 1`, [provider, back]);
      const want = Math.min(free.length, PER_MONTH[key] - (free[0]?.have ?? 0));
      const made: { id: string; who: Who }[] = [];
      for (let i = 0; i < want; i++) {
        const who = readers[i % readers.length]!;
        made.push({ who, id: await add(provider, who, free[Math.floor((i * free.length) / want)]!.at) });
      }
      visits += made.length;
      // What the app got from each: the test fee of the first plan (open-demo), so that the owner's page has two sides to compare.
      await client.query(`update app.appointments set service_fee_piasters = round(price_piasters * 500 / 1000000.0)::int * 100 where id = any($1)`, [made.map((v) => v.id)]);
      for (const [i, who] of readers.entries()) {
        const seen = made.find((v) => v.who === who);
        if (!seen) continue;
        const r = await client.query(
          `insert into app.provider_reviews (appointment_id, provider_user_id, author_user_id, author_label, rating, comment, is_demo, created_at)
           select a.id, a.provider_user_id, $2, $3, $4, $5, true, a.ends_at + interval '3 hours' from app.appointments a where a.id = $1`,
          [seen.id, who.user_id, who.display_name, RATINGS[i], WORDS[key][i]]);
        reviews += r.rowCount ?? 0;
      }
    }
  }
  // Their pages count what they did here.
  await client.query(
    `update app.provider_profiles p set completed_visits = n.done from (select provider_user_id, count(*)::int as done from app.appointments where status = 'COMPLETED' group by 1) n, auth."user" u
     where n.provider_user_id = p.user_id and u.id = p.user_id and u.email = any($1) and p.is_demo and p.completed_visits < n.done`, [Object.keys(PER_MONTH).map(email)]);
  return { visits, reviews };
}
