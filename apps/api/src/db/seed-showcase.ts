import { randomBytes } from 'node:crypto';
import type pg from 'pg';

/**
 * Synthetic reviews and ads for the demo directory. Every row is flagged `is_demo`, so the app says "demo" on each of
 * them and none is ever visible outside DEMO_MODE. The people who "wrote" the reviews cannot sign in.
 *
 * Safe to run again, and on a demo database that was seeded before reviews and ads existed.
 */
const READERS = [
  { key: 'r1', name: 'هالة' }, { key: 'r2', name: 'شريف' }, { key: 'r3', name: 'نهى' }, { key: 'r4', name: 'طارق' },
  { key: 'r5', name: 'إيمان' }, { key: 'r6', name: 'وائل' }, { key: 'r7', name: 'سناء' },
];

type DemoReview = [reader: number, rating: number, daysAgo: number, comment: string | null];
const REVIEWS: Record<string, DemoReview[]> = {
  'doctor.demo': [
    [0, 5, 3, 'شرح لي كل خطوة بهدوء وأجاب عن كل أسئلتي.'],
    [1, 5, 9, 'المتابعة منظمة والموعد بدأ في وقته.'],
    [2, 2, 14, 'انتظرت أربعين دقيقة بعد موعدي ولم يعتذر أحد.'],
    [3, 4, 21, 'طبيب مهذب، لكن العيادة صعبة الوصول.'],
    [4, 5, 30, null],
    [5, 3, 42, 'الكشف جيد لكنه كان سريعًا.'],
    [6, 5, 55, 'تعامل راقٍ مع والدتي المسنة.'],
  ],
  'nurse.demo': [
    [6, 5, 2, 'وصلت في موعدها ومعها كل الأدوات.'],
    [5, 5, 6, 'يد خفيفة وتعامل هادئ مع والدي.'],
    [3, 4, 12, 'زيارة جيدة، تأخرت عشر دقائق وأبلغتني قبلها.'],
    [0, 5, 19, null],
    [2, 3, 33, 'كنت أتمنى شرحًا أكثر عن مواعيد الزيارات التالية.'],
  ],
  'provider-d1': [
    [1, 5, 5, 'استمعت لي جيدًا ولم تستعجل.'],
    [4, 4, 17, 'العيادة نظيفة والحجز سهل.'],
    [6, 5, 26, null],
  ],
  'provider-n1': [
    [2, 5, 8, 'التزام كامل بالموعد.'],
    [1, 4, 24, null],
  ],
};

type DemoAd = { placement: string; kind: 'PROVIDER' | 'PRODUCT' | 'PAGE'; target: string; title?: [ar: string, en: string]; body: [ar: string, en: string]; priority: number };
const ADS: DemoAd[] = [
  { placement: 'PATIENT_HOME', kind: 'PROVIDER', target: 'provider-d1', body: ['متابعة الجروح المزمنة، ومواعيد مسائية في العيادة.', 'Chronic wound follow-up, with evening appointments.'], priority: 30 },
  { placement: 'PATIENT_HOME', kind: 'PAGE', target: 'STORE', title: ['مستلزمات الغيار حتى بابك', 'Dressing supplies to your door'], body: ['تصفّح متجر TetraSol، من Alia Group.', 'Browse the TetraSol store, by Alia Group.'], priority: 20 },
  { placement: 'STORE', kind: 'PRODUCT', target: 'demo-tetrasol-placeholder-a', title: ['عنصر تجريبي في الواجهة', 'Demo item in the window'], body: ['مثال لمكان الإعلان في المتجر. ليس منتجًا حقيقيًا.', 'Shows where a store ad appears. Not a real product.'], priority: 20 },
  { placement: 'CARE', kind: 'PROVIDER', target: 'provider-n1', body: ['زيارات منزلية للغيار في مدينة نصر وما حولها.', 'Home dressing visits in and around Nasr City.'], priority: 20 },
  { placement: 'CARE', kind: 'PROVIDER', target: 'provider-d5', body: ['رعاية كبار السن في البيت.', 'Care for older people at home.'], priority: 10 },
];

export async function seedShowcase(client: pg.PoolClient): Promise<void> {
  const email = (key: string) => `${key}@demo.ghayarly.test`;
  const { rows: found } = await client.query<{ id: string; email: string }>(
    `select u.id, u.email from auth."user" u join app.provider_profiles p on p.user_id = u.id where p.is_demo and u.email = any($1)`,
    [[...new Set([...Object.keys(REVIEWS), ...ADS.filter((a) => a.kind === 'PROVIDER').map((a) => a.target)])].map(email)],
  );
  const provider = new Map(found.map((r) => [r.email, r.id]));

  if (!(await client.query('select 1 from app.provider_reviews where is_demo limit 1')).rowCount) {
    const patients: { user: string; patient: string; name: string }[] = [];
    for (const r of READERS) {
      const user = `demo-reader-${r.key}`;
      await client.query('insert into auth."user" (id, name, email, "emailVerified") values ($1, $2, $3, false) on conflict (id) do nothing', [user, r.name, email(`reader-${r.key}`)]);
      const { rows } = await client.query<{ id: string }>(
        `insert into app.patients (display_name, date_of_birth, sex, created_by_user_id, linked_user_id, is_demo) values ($1, '1980-01-01', $2, $3, $3, true) returning id`,
        [r.name, ['شريف', 'طارق', 'وائل'].includes(r.name) ? 'MALE' : 'FEMALE', user],
      );
      patients.push({ user, patient: rows[0]!.id, name: r.name });
    }
    for (const [key, reviews] of Object.entries(REVIEWS)) {
      const id = provider.get(email(key));
      if (!id) continue;
      for (const [reader, rating, daysAgo, comment] of reviews) {
        const who = patients[reader]!;
        const { rows } = await client.query<{ id: string }>(
          `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status, price_piasters, service_id, respond_by, requested_at, confirmed_at, completed_at)
           select $1, (case when p.provider_type = 'DOCTOR' then 'DOCTOR_CLINIC' else 'NURSE_HOME_VISIT' end)::app.appointment_kind, p.user_id, $3, $4, $5, p.display_name_ar, p.display_name_en, v.at, v.at + interval '30 minutes', 'COMPLETED', p.fee_piasters, case when p.provider_type = 'NURSE' then (select s.id from app.nursing_services s where s.code = 'WOUND_DRESSING') end, v.at - interval '1 day', v.at - interval '2 days', v.at - interval '1 day', v.at + interval '30 minutes'
           from app.provider_profiles p, lateral (select date_trunc('day', now()) - make_interval(days => $6 + 1) + make_interval(hours => 10 + $7) as at) v where p.user_id = $2 returning id`,
          [`BK-${randomBytes(4).toString('hex').toUpperCase()}`, id, who.patient, who.user, who.name, daysAgo, reader],
        );
        await client.query(
          `insert into app.provider_reviews (appointment_id, provider_user_id, author_user_id, author_label, rating, comment, is_demo, created_at) values ($1, $2, $3, $4, $5, $6, true, now() - make_interval(days => $7))`,
          [rows[0]!.id, id, who.user, who.name, rating, comment, daysAgo],
        );
      }
    }
  }

  // One finished visit of the demo patient without a review, so the "how was it?" card can be tried.
  await client.query(
    `insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, status, price_piasters, service_id, respond_by, requested_at, confirmed_at, completed_at)
     select $1, 'NURSE_HOME_VISIT', p.user_id, me.id, u.id, me.display_name, p.display_name_ar, p.display_name_en, v.at, v.at + interval '30 minutes', 'COMPLETED', p.fee_piasters,
            (select s.id from app.nursing_services s where s.code = 'WOUND_DRESSING'), v.at - interval '1 day', v.at - interval '2 days', v.at - interval '1 day', v.at + interval '30 minutes'
     from app.provider_profiles p, auth."user" u join app.patients me on me.linked_user_id = u.id and me.is_demo, lateral (select date_trunc('day', now()) - interval '4 days' + interval '14 hours' as at) v
     where p.user_id = $2 and u.email = $3 and not exists (select 1 from app.appointments a where a.booked_by_user_id = u.id and a.provider_user_id = p.user_id and a.status = 'COMPLETED')`,
    [`BK-${randomBytes(4).toString('hex').toUpperCase()}`, provider.get(email('nurse.demo')) ?? null, email('patient.demo')],
  );

  if (!(await client.query('select 1 from app.promotions where is_demo limit 1')).rowCount) {
    for (const ad of ADS) {
      const user = ad.kind === 'PROVIDER' ? provider.get(email(ad.target)) : null;
      const product = ad.kind === 'PRODUCT' ? (await client.query<{ id: string }>('select id from app.products where slug = $1 and is_demo', [ad.target])).rows[0]?.id : null;
      if ((ad.kind === 'PROVIDER' && !user) || (ad.kind === 'PRODUCT' && !product)) continue;
      await client.query(
        `insert into app.promotions (placement, kind, provider_user_id, product_id, page, title_ar, title_en, body_ar, body_en, priority, active, approved_at, is_demo) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, now(), true)`,
        [ad.placement, ad.kind, user, product, ad.kind === 'PAGE' ? ad.target : null, ad.title?.[0] ?? null, ad.title?.[1] ?? null, ad.body[0], ad.body[1], ad.priority],
      );
    }
  }
}
