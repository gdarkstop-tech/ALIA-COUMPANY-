import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type pg from 'pg';

/**
 * TetraSol in the demo store: the two real products under their real names, with the prices Egyptian pharmacies showed
 * on 2026-12-31 and the pictures and directions of the brand's own site (tetrasolusa.com). Rows stay `is_demo`: they
 * exist only in DEMO_MODE, nothing is delivered from them, and their text has not been through the approval workflow.
 * The real catalogue is filled in the console, where two people approve every statement.
 *
 * Trial: Int J Low Extrem Wounds 2026, doi 10.1177/15347346251413947 (PMID 41544072).
 */
type L = [ar: string, en: string];
type Info = { kind: 'RECOMMENDATION' | 'CLAIM' | 'FAQ' | 'EDUCATION'; audience: 'PATIENT' | 'DOCTOR' | 'NURSE' | null; title: L; body: L; evidence: string };
type Item = { slug: string; sku: string; file: string; alt: L; name: L; label: L; egp: number; summary: L; description: L; uses: L; usage: L; warnings: L; info: Info[] };

const TRIAL = 'Mahmoud AA et al., Int J Low Extrem Wounds 2026, doi 10.1177/15347346251413947';
const BRAND = 'tetrasolusa.com (2026-12-31)';

const RECOMMENDED: Info = {
  kind: 'RECOMMENDATION',
  audience: null,
  title: ['من استخدام الأطباء أنفسهم', 'From doctors who used it'],
  body: [
    'استخدم أطباء جراحة الأوعية الدموية في مستشفى جامعة عين شمس ومعهد ناصر سبراي وجل TetraSol مع مرضى القدم السكري، ونشروا النتائج في مجلة طبية دولية عام ٢٠٢٦.',
    'Vascular surgeons at Ain Shams University Hospital and Nasser Institute used TetraSol spray and gel for diabetic foot ulcers, and published the results in an international medical journal in 2026.',
  ],
  evidence: TRIAL,
};
const PATIENT_RESULT: Info = {
  kind: 'CLAIM',
  audience: 'PATIENT',
  title: ['ماذا وجدت الدراسة؟', 'What did the study find?'],
  body: [
    'عند ٥٩ مريضًا بالقدم السكري، التأمت الجروح مع السبراي والجل في ١٠ أسابيع تقريبًا، مقابل ١٩ أسبوعًا مع الغيار العادي. ولم تحدث عدوى بعد العلاج، مقابل مريض من كل خمسة مع الغيار العادي. جرحك قد يختلف، وطبيبك يعرف حالته.',
    'In 59 people with diabetic foot ulcers, wounds healed in about 10 weeks with the spray and gel, against 19 weeks with ordinary dressings. No infection followed the treatment, against one person in five with ordinary dressings. Your wound may differ; your doctor knows it.',
  ],
  evidence: TRIAL,
};
const DOCTOR_EVIDENCE: Info = {
  kind: 'CLAIM',
  audience: 'DOCTOR',
  title: ['الدليل العلمي', 'Clinical evidence'],
  body: [
    'تجربة عشوائية أحادية التعمية، جراحة الأوعية بمستشفى جامعة عين شمس ومعهد ناصر، ٥٩ مريضًا بقرح القدم السكري: سبراي وجل (٣٠) مقابل الغيار التقليدي (٢٩).\n• الالتئام الكامل: ١٠٠٪ مقابل ٨٢٫٧٦٪ (\u2066P = .024\u2069)\n• متوسط مدة الالتئام: ٩٫٧٧ مقابل ١٨٫٧٩ أسبوعًا (\u2066P < .001\u2069)\n• العدوى بعد العلاج: ٠٪ مقابل ٢٠٫٦٩٪ (\u2066P = .011\u2069)\n• وسيط أيام الغيار: ٦٢٫٥ مقابل ١٢٢٫٥ يومًا (\u2066P < .001\u2069)\n• إنقاذ الطرف، وهو المؤشر الأساسي: ١٠٠٪ مقابل ٨٦٫٢١٪، والفرق غير دال إحصائيًا (\u2066P = .052\u2069)\nحدود الدراسة: عدد صغير، وتعمية من طرف واحد، وقرح القدم السكري فقط.',
    'Randomised, single-blind trial, vascular surgery, Ain Shams University Hospital and Nasser Institute; 59 patients with diabetic foot ulcers: spray and gel (30) vs conventional dressings (29).\n• Complete healing: 100% vs 82.76% (P = .024)\n• Mean healing time: 9.77 vs 18.79 weeks (P < .001)\n• Post-treatment infection: 0% vs 20.69% (P = .011)\n• Median dressing days: 62.5 vs 122.5 (P < .001)\n• Limb salvage, the primary endpoint: 100% vs 86.21%, not statistically significant (P = .052)\nLimits: small sample, single-blind, diabetic foot ulcers only.',
  ],
  evidence: TRIAL,
};
const ORIGIN: Info = {
  kind: 'EDUCATION',
  audience: 'DOCTOR',
  title: ['من أين جاء TetraSol؟', 'Where does TetraSol come from?'],
  body: [
    'ابتكرته شركة My Doctor Suggests الأمريكية عام ٢٠١٥، وتوزعه Alia Group منذ ٢٠١٩. يُنتج محليًا في مصر منذ ٢٠٢٢، ومنذ ٢٠٢٣ تملك Alia Group شركتي My Doctor Suggests وTetraSol USA بالكامل.',
    'Invented in 2015 by the American company My Doctor Suggests and distributed by Alia Group since 2019. Made in Egypt since 2022; since 2023 Alia Group owns My Doctor Suggests and TetraSol USA outright.',
  ],
  evidence: BRAND,
};
const NURSE_ORDER: Info = {
  kind: 'EDUCATION',
  audience: 'NURSE',
  title: ['ترتيب الغيار', 'The order of the dressing'],
  body: [
    '١. اغسل يديك والبس قفازًا، وارفع الغيار القديم برفق.\n٢. رش السبراي من ٥ إلى ٦ بخات، وانتظر ٥ دقائق قبل التجفيف.\n٣. ضع طبقة رقيقة من الجل تغطي الجرح، وانتظر من ٥ إلى ١٠ دقائق حتى تمتصها.\n٤. غطِّ الجرح بالغيار الذي حدده الطبيب.\n٥. سجّل شكل الجرح وصورته في ملف المريض.',
    '1. Wash your hands, put on gloves and lift the old dressing gently.\n2. Spray 5 to 6 puffs and wait 5 minutes before drying.\n3. Apply a thin layer of gel over the wound and wait 5 to 10 minutes until it is absorbed.\n4. Cover with the dressing the doctor chose.\n5. Record how the wound looks, with its photo, in the patient’s file.',
  ],
  evidence: BRAND,
};
const NURSE_CALL: Info = {
  kind: 'EDUCATION',
  audience: 'NURSE',
  title: ['متى أتصل بالطبيب؟', 'When do I call the doctor?'],
  body: [
    'عند زيادة الألم أو الاحمرار أو الإفراز، أو ظهور رائحة أو سخونة أو حرارة، أو إذا كبر الجرح بين غيارين.',
    'When pain, redness or discharge increases, when there is a smell, warmth or fever, or when the wound is larger than at the last dressing.',
  ],
  evidence: 'General wound-care safety advice; to be confirmed by the medical reviewer',
};
const WARNINGS: L = [
  'للاستخدام الخارجي فقط. لا تستخدمه إذا كانت لديك حساسية من الفضة. إذا زاد الألم أو الاحمرار، أو ظهرت رائحة أو حرارة، فتواصل مع طبيبك فورًا.',
  'For external use only. Do not use it if you are allergic to silver. If pain or redness increases, or there is a smell or fever, contact your doctor at once.',
];

const ITEMS: Item[] = [
  {
    slug: 'demo-tetrasol-gel', sku: 'DEMO-TETRASOL-GEL-50', file: 'tetrasol-gel.jpg', egp: 495,
    name: ['TetraSol جل', 'TetraSol Gel'], label: ['أنبوبة ٥٠ جم', '50 g tube'], alt: ['أنبوبتان من جل TetraSol', 'Two tubes of TetraSol gel'],
    summary: ['طبقة رقيقة على الجرح النظيف، وفوقها الغيار.', 'A thin layer on the clean wound, under the dressing.'],
    description: ['جل بالفضة النانوية يغطي الجرح، ويحاول منع العدوى، ويساعد على الالتئام.', 'A nano-silver gel that covers the wound, helps to fight infection and supports healing.'],
    uses: ['قرح القدم السكري، والقرح الوريدية، وقرح الفراش، وجروح العمليات الملتهبة، والتهابات الجلد البكتيرية.', 'Diabetic foot ulcers, venous ulcers, pressure ulcers, infected surgical wounds and bacterial skin infections.'],
    usage: ['١. نظّف الجرح وجفّفه.\n٢. ضع طبقة رقيقة تغطيه كله.\n٣. انتظر من ٥ إلى ١٠ دقائق حتى يمتصها.\n٤. غطِّه بالغيار الذي حدده طبيبك.\nمرة كل يوم، أو يومًا بعد يوم، كما يقول طبيبك.', '1. Clean the wound and dry it.\n2. Apply a thin layer that covers all of it.\n3. Wait 5 to 10 minutes until it is absorbed.\n4. Cover it with the dressing your doctor chose.\nOnce a day or every other day, as your doctor says.'],
    warnings: WARNINGS,
    info: [
      RECOMMENDED,
      { kind: 'CLAIM', audience: 'PATIENT', title: ['لماذا الجل؟', 'Why the gel?'], body: ['يوضع على الجرح نفسه، بلا أقراص ولا حقن. طبقة رقيقة تكفي، ولا تحتاج إليه أكثر من مرة في اليوم.', 'It goes on the wound itself: no tablets, no injections. A thin layer is enough, and once a day at most.'], evidence: BRAND },
      PATIENT_RESULT,
      { kind: 'EDUCATION', audience: 'DOCTOR', title: ['التركيبة', 'Composition'], body: ['Tetrasilver Tetroxide (Ag₄O₄) غير أيوني، بحجم من ٥ إلى ٧ نانومتر، بتركيز ٣٥ جزءًا في المليون، ودرجة حموضة ٧٫٤. مدة الصلاحية ٣ سنوات. حسب بيانات الشركة المنتجة.', 'Non-ionic tetrasilver tetroxide (Ag₄O₄), 5–7 nm, 35 ppm, pH 7.4. Shelf life 3 years. As stated by the manufacturer.'], evidence: BRAND },
      DOCTOR_EVIDENCE, ORIGIN, NURSE_ORDER, NURSE_CALL,
    ],
  },
  {
    slug: 'demo-tetrasol-spray', sku: 'DEMO-TETRASOL-SPRAY-60', file: 'tetrasol-spray.jpg', egp: 495,
    name: ['TetraSol سبراي', 'TetraSol Spray'], label: ['زجاجة ٦٠ مل', '60 ml bottle'], alt: ['زجاجتان من سبراي TetraSol', 'Two bottles of TetraSol spray'],
    summary: ['ينظف الجرح عند كل غيار، قبل الجل.', 'Cleans the wound at every dressing, before the gel.'],
    description: ['منظف للجروح بالفضة النانوية: يزيل البقايا ويقاوم الميكروبات.', 'A nano-silver wound cleanser: it removes debris and fights microbes.'],
    uses: ['الجروح الملتهبة بأنواعها، والجروح العميقة، وقرح القدم السكري، والقرح الوريدية والشريانية، وقرح الفراش.', 'Infected wounds, deep pocket wounds, diabetic foot ulcers, venous and arterial ulcers, and pressure ulcers.'],
    usage: ['١. ارفع الغيار القديم.\n٢. رش من ٥ إلى ٦ بخات على الجرح.\n٣. انتظر ٥ دقائق ثم جفّفه.\n٤. ضع الجل كما يقول طبيبك.', '1. Take off the old dressing.\n2. Spray 5 to 6 puffs on the wound.\n3. Wait 5 minutes, then dry it.\n4. Apply the gel as your doctor says.'],
    warnings: WARNINGS,
    info: [
      RECOMMENDED,
      { kind: 'CLAIM', audience: 'PATIENT', title: ['لماذا السبراي؟', 'Why the spray?'], body: ['تنظف الجرح دون أن تلمسه: بضع بخات عند كل غيار، ثم الجل. الاثنان معًا هما ما استُخدم في الدراسة.', 'You clean the wound without touching it: a few puffs at each dressing, then the gel. The study used the two together.'], evidence: BRAND },
      PATIENT_RESULT,
      { kind: 'EDUCATION', audience: 'DOCTOR', title: ['التركيبة', 'Composition'], body: ['محلول Tetrasilver Tetroxide (Ag₄O₄) غير أيوني، بحجم من ٥ إلى ٧ نانومتر، بتركيز ١٥ جزءًا في المليون، ودرجة حموضة ٧٫٤. مدة الصلاحية ٣ سنوات. حسب بيانات الشركة المنتجة.', 'Non-ionic tetrasilver tetroxide (Ag₄O₄) solution, 5–7 nm, 15 ppm, pH 7.4. Shelf life 3 years. As stated by the manufacturer.'], evidence: BRAND },
      DOCTOR_EVIDENCE, ORIGIN, NURSE_ORDER, NURSE_CALL,
    ],
  },
];

/** The ad says what it does; the price beside it comes from the product itself, so the two can never disagree. */
export const TETRASOL_ADS: Record<'gel' | 'spray', L> = {
  gel: ['طبقة رقيقة تحت الغيار، مرة في اليوم: تغطي الجرح وتقاوم العدوى.', 'A thin layer under the dressing, once a day: covers the wound and fights infection.'],
  spray: ['نظّف الجرح قبل الجل. معًا التأمت قرح القدم السكري في نصف المدة تقريبًا (دراسة، ٥٩ مريضًا).', 'Clean before the gel. Together, diabetic foot ulcers healed in about half the time (study, 59 people).'],
};

/** Adds the two products once, and takes the earlier invented placeholders off the shelf. */
export async function seedTetraSol(client: pg.ClientBase): Promise<void> {
  for (const [i, p] of ITEMS.entries()) {
    const { rows } = await client.query<{ id: string }>(
      `insert into app.products (slug, name_ar, name_en, summary_ar, summary_en, description_ar, description_en, approved_uses_ar, approved_uses_en, usage_ar, usage_en, warnings_ar, warnings_en,
         content_status, publication_status, published_at, sort_order, is_demo)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'PENDING_APPROVAL', 'PUBLISHED', now(), $14, true) on conflict (slug) do nothing returning id`,
      [p.slug, ...p.name, ...p.summary, ...p.description, ...p.uses, ...p.usage, ...p.warnings, i * 10],
    );
    const id = rows[0]?.id;
    if (!id) continue;
    await client.query(
      `insert into app.product_variants (product_id, sku, label_ar, label_en, price_piasters, stock_status, stock_quantity, sort_order) values ($1, $2, $3, $4, $5, 'IN_STOCK', 5000, 0)`,
      [id, p.sku, ...p.label, p.egp * 100],
    );
    const bytes = readFileSync(new URL(`./samples/${p.file}`, import.meta.url));
    await client.query(`insert into app.product_images (product_id, content_type, bytes, sha256, width, height, alt_ar, alt_en) values ($1, 'image/jpeg', $2, $3, 720, 720, $4, $5)`, [id, bytes, createHash('sha256').update(bytes).digest('hex'), ...p.alt]);
    for (const k of p.info) {
      const entry = await client.query<{ id: string }>(
        `insert into app.product_knowledge (product_id, kind, audience, title_ar, title_en, body_ar, body_en, evidence_reference, status) values ($1, $2, $3, $4, $5, $6, $7, $8, 'APPROVED') returning id`,
        [id, k.kind, k.audience, ...k.title, ...k.body, k.evidence],
      );
      await client.query(
        `insert into app.product_knowledge_versions (entry_id, product_id, version, kind, audience, title_ar, title_en, body_ar, body_en, evidence_reference, approved_at, approval_note)
         values ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9, clock_timestamp(), 'Demo text only: not reviewed')`,
        [entry.rows[0]!.id, id, k.kind, k.audience, ...k.title, ...k.body, k.evidence],
      );
    }
  }
  await client.query(`delete from app.cart_items c using app.product_variants v, app.products p where v.id = c.variant_id and p.id = v.product_id and p.is_demo and p.slug like 'demo-tetrasol-placeholder-%'`);
  // The demo ads of an earlier version, while nobody changed them in the console.
  for (const [was, slug, text] of [['مستلزمات الغيار حتى بابك', 'demo-tetrasol-gel', TETRASOL_ADS.gel], ['عنصر تجريبي في الواجهة', 'demo-tetrasol-spray', TETRASOL_ADS.spray]] as const)
    await client.query(
      `update app.promotions set kind = 'PRODUCT', page = null, product_id = (select id from app.products where slug = $2), title_ar = null, title_en = null, body_ar = $3, body_en = $4 where is_demo and title_ar = $1`,
      [was, slug, ...text],
    );
  await client.query(`update app.promotions set product_id = (select id from app.products where slug = 'demo-tetrasol-gel') where is_demo and product_id in (select id from app.products where is_demo and slug like 'demo-tetrasol-placeholder-%')`);
  await client.query(`update app.products set publication_status = 'ARCHIVED', archived_at = now() where is_demo and slug like 'demo-tetrasol-placeholder-%' and publication_status <> 'ARCHIVED'`);
}
