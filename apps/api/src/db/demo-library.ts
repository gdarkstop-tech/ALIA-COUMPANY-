import type pg from 'pg';

/**
 * A few articles for the assistant of a demo installation, shortened from two public health services. Nobody on the
 * clinical team has reviewed them, so they carry no reviewer and the app says so on the article. A real installation gets
 * its articles only through the review in the console (an editor writes, a clinical reviewer approves).
 *
 * NHS text is used under the Open Government Licence v3.0; CDC text is in the public domain.
 */
const NHS = 'NHS (UK), Open Government Licence v3.0';
const CDC = 'CDC (USA)';
const NOTE = 'Private test link only: shortened from the source named here, not reviewed by the clinical team.';

type Text = { title: string; summary: string; body: string; topics: string[] };
const ARTICLES: { slug: string; publisher: string; source: string; url: string; date: string; en: Text; ar: Text }[] = [
  {
    slug: 'clean-and-cover-a-wound',
    publisher: NHS,
    source: 'Cuts and grazes',
    url: 'https://www.nhs.uk/conditions/cuts-and-grazes/',
    date: '2026-04-02',
    en: {
      title: 'Cleaning and covering a small wound',
      summary: 'How to clean and dress a small cut or graze at home.',
      topics: ['clean', 'dress', 'dressing', 'change', 'wound', 'cut', 'graze', 'shower', 'wash', 'gauze', 'plaster', 'cover'],
      body: `If the bleeding has stopped, you can clean and cover a small wound at home:
1. Wash your hands well and dry them. Wear disposable gloves if you have them.
2. Rinse the wound with bottled or tap water, or use sterile wipes.
3. Pat it dry with gauze or a clean towel, then cover it with sterile gauze while you work.
4. Clean the skin around it with soap and water, wiping away from the wound with a clean piece each time.
5. Put on a sterile dressing or a plaster. Keep it clean and dry, and change it as often as needed.

If your doctor or nurse gave you other instructions, follow theirs.

Get it seen quickly if it is still dirty after cleaning, larger than about 5 cm, from a bite, or if it is swollen, red and more painful, or has pus.`,
    },
    ar: {
      title: 'تنظيف جرح صغير وتغطيته',
      summary: 'كيف تنظف جرحاً صغيراً أو خدشاً وتغطيه في البيت.',
      topics: ['تنظيف', 'انظف', 'نظف', 'غيار', 'اغير', 'تغيير', 'ضمادة', 'شاش', 'جرح', 'خدش', 'استحمام', 'غسل', 'اغسل', 'تغطية', 'اغطي', 'لزق'],
      body: `إذا توقف النزيف، يمكنك تنظيف جرح صغير وتغطيته في البيت:
١. اغسل يديك جيداً وجففهما، والبس قفازاً نظيفاً إن وُجد.
٢. اشطف الجرح بماء معبأ أو ماء الصنبور، أو استخدم مناديل معقمة.
٣. جففه برفق بشاش أو منشفة نظيفة، ثم غطه بشاش معقم حتى تنتهي.
٤. نظف الجلد حوله بالماء والصابون، وامسح بعيداً عن الجرح بقطعة نظيفة كل مرة.
٥. ضع ضمادة معقمة أو لاصقاً طبياً. حافظ عليها نظيفة وجافة، وغيّرها كلما احتجت.

إذا أعطاك طبيبك أو ممرضك تعليمات أخرى فاتبعها.

اعرضه على طبيب بسرعة إذا بقي متسخاً بعد التنظيف، أو كان أكبر من ٥ سم تقريباً، أو كان من عضة، أو إذا تورم واحمر وزاد ألمه أو خرج منه صديد.`,
    },
  },
  {
    slug: 'signs-a-wound-needs-to-be-seen',
    publisher: NHS,
    source: 'Cuts and grazes; Pressure ulcers',
    url: 'https://www.nhs.uk/conditions/cuts-and-grazes/',
    date: '2026-04-02',
    en: {
      title: 'Signs that a wound may be infected',
      summary: 'When a wound should be seen by a doctor.',
      topics: ['infection', 'infected', 'signs', 'pus', 'red', 'swollen', 'smell', 'fever', 'wound'],
      body: `See a doctor quickly if the wound has any of these:
• It is swollen and red, and hurts more than before.
• Pus is coming out of it.
• The skin around it is hot. On dark skin the redness can look blue or purple.
• You feel unwell or have a high temperature.

Go to the emergency department if the bleeding does not stop, if you lose feeling near the wound or cannot move the part, if the wound is very large or deep, or if something is stuck in it. Do not pull it out yourself.`,
    },
    ar: {
      title: 'علامات قد تعني أن الجرح ملتهب',
      summary: 'متى يجب أن يرى الطبيب الجرح.',
      topics: ['التهاب', 'ملتهب', 'عدوى', 'علامات', 'صديد', 'احمرار', 'تورم', 'رائحة', 'حرارة', 'جرح'],
      body: `اذهب إلى طبيب بسرعة إذا ظهرت على الجرح أي علامة من هذه:
• تورم واحمر، وزاد ألمه عن قبل.
• يخرج منه صديد.
• الجلد حوله ساخن. على البشرة الداكنة قد يظهر الاحمرار أزرق أو بنفسجياً.
• تشعر بتعب عام أو ارتفعت حرارتك.

توجه إلى الطوارئ إذا كان النزيف لا يتوقف، أو فقدت الإحساس قرب الجرح أو لم تستطع تحريك المكان، أو كان الجرح كبيراً جداً أو عميقاً، أو دخل فيه شيء. لا تنزعه بنفسك.`,
    },
  },
  {
    slug: 'feet-and-diabetes',
    publisher: CDC,
    source: 'Your Feet and Diabetes',
    url: 'https://www.cdc.gov/diabetes/diabetes-complications/diabetes-and-your-feet.html',
    date: '2024-05-15',
    en: {
      title: 'Looking after your feet with diabetes',
      summary: 'What to do every day to avoid a foot wound.',
      topics: ['diabetes', 'diabetic', 'foot', 'feet', 'toes', 'nails', 'shoes', 'daily', 'care'],
      body: `Diabetes can take away feeling in the feet, so a small wound can go unnoticed. Every day:
• Look at both feet, also underneath, with a mirror or with someone’s help: cuts, redness, swelling, blisters or hard skin.
• Wash them in warm, not hot, water without soaking. Dry them well and put cream on the top and bottom, but not between the toes.
• Do not walk barefoot, even at home. Check that nothing is inside the shoe before you put it on, and wear socks.
• Cut the nails straight across. Do not remove hard skin yourself.
• Keep your blood sugar in the range your doctor set, and do not smoke.

Ask your doctor to look at your feet at every visit. Show any cut, blister or sore early: early treatment greatly lowers the risk of serious problems.`,
    },
    ar: {
      title: 'العناية بالقدمين مع السكري',
      summary: 'ما تفعله كل يوم لتتجنب جرحاً في القدم.',
      topics: ['سكري', 'السكر', 'سكر', 'قدم', 'القدم', 'قدمين', 'رجل', 'رجلي', 'اصابع', 'اظافر', 'حذاء', 'عناية', 'اعتني'],
      body: `قد يُضعف السكري الإحساس بالقدمين، فلا تنتبه لجرح صغير. كل يوم:
• انظر إلى قدميك من فوق ومن تحت، بمرآة أو بمساعدة شخص: جروح، احمرار، تورم، فقاعات، أو جلد سميك.
• اغسلهما بماء دافئ وليس ساخناً دون نقع. جففهما جيداً، وضع كريماً مرطباً من فوق ومن تحت، وليس بين الأصابع.
• لا تمشِ حافياً حتى في البيت. تأكد أنه لا يوجد شيء داخل الحذاء قبل لبسه، والبس جورباً.
• قص الأظافر بشكل مستقيم، ولا تُزل الجلد السميك بنفسك.
• حافظ على السكر في الحدود التي حددها طبيبك، ولا تدخن.

اطلب من طبيبك أن يفحص قدميك في كل زيارة. اعرض أي جرح أو فقاعة مبكراً، فالعلاج المبكر يقلل كثيراً من خطر المشاكل الكبيرة.`,
    },
  },
  {
    slug: 'pressure-ulcers-at-home',
    publisher: NHS,
    source: 'Pressure ulcers (pressure sores)',
    url: 'https://www.nhs.uk/conditions/pressure-sores/',
    date: '2023-07-06',
    en: {
      title: 'Preventing bed sores',
      summary: 'For someone who stays in bed or in a chair for long.',
      topics: ['bed', 'sore', 'sores', 'bedsore', 'pressure', 'ulcer', 'mattress', 'lying', 'position'],
      body: `Bed sores come from long pressure on one place, mostly the heels, hips, elbows and the bottom of the back. They matter most for someone who moves little.

What helps:
• Change position regularly.
• Use a mattress and cushions made for this.
• Look at the skin every day: a patch that does not change colour when pressed, or that feels warm, spongy or hard, is an early sign.
• Eat well, move as much as possible, and do not smoke.

Show it to a doctor or nurse when you see such a patch. Do it quickly if the skin is hot or swollen, there is pus, a high temperature, or strong pain.`,
    },
    ar: {
      title: 'الوقاية من قرح الفراش',
      summary: 'لمن يبقى في السرير أو على كرسي وقتاً طويلاً.',
      topics: ['قرح', 'قرحة', 'فراش', 'سرير', 'ضغط', 'مرتبة', 'نايم', 'تقليب', 'وضعية'],
      body: `قرح الفراش تأتي من ضغط طويل على مكان واحد، غالباً الكعبين والوركين والكوعين وأسفل الظهر، وتصيب أكثر من يتحرك قليلاً.

ما يساعد:
• تغيير الوضع بانتظام.
• مرتبة ووسائد مخصصة لذلك.
• النظر إلى الجلد كل يوم: بقعة لا يتغير لونها عند الضغط عليها، أو دافئة أو طرية أو صلبة، علامة مبكرة.
• الأكل الجيد والحركة قدر الإمكان، وعدم التدخين.

اعرض البقعة على طبيب أو ممرض عندما تراها. وبسرعة إذا كان الجلد ساخناً أو متورماً، أو ظهر صديد أو حرارة عالية أو ألم شديد.`,
    },
  },
  {
    slug: 'burns-and-scalds-first-steps',
    publisher: NHS,
    source: 'Burns and scalds',
    url: 'https://www.nhs.uk/conditions/burns-and-scalds/',
    date: '2026-03-31',
    en: {
      title: 'First steps for a small burn',
      summary: 'What to do straight after a burn or scald.',
      topics: ['burn', 'burns', 'burnt', 'scald', 'hot', 'fire', 'steam', 'blister'],
      body: `Straight away:
1. Hold the burn under cool running water for 20 minutes, as soon as possible and within 3 hours.
2. Take off clothes or jewellery near it, but nothing that is stuck to the skin.
3. When it has cooled, lay cling film over it without wrapping it around.

Do not put creams, oil or butter on it, do not cover it with a sticky plaster and do not burst blisters.

Go to the emergency department if the burn is very large or deep, on the face or genitals, or came from electricity, acid or a chemical. For a child under 5, or if you are not sure, ask a doctor.`,
    },
    ar: {
      title: 'الخطوات الأولى لحرق صغير',
      summary: 'ماذا تفعل بعد الحرق مباشرة.',
      topics: ['حرق', 'حروق', 'اتحرق', 'اتحرقت', 'سخن', 'نار', 'بخار', 'مياه', 'فقاعة'],
      body: `فوراً:
١. ضع الحرق تحت ماء جارٍ فاتر يميل إلى البرودة لمدة ٢٠ دقيقة، في أسرع وقت وخلال ٣ ساعات.
٢. اخلع الملابس أو الحلي القريبة منه، إلا ما التصق بالجلد.
٣. بعد أن يبرد، ضع فوقه غلافاً بلاستيكياً شفافاً نظيفاً دون لفّه.

لا تضع كريماً أو زيتاً أو زبدة، ولا تغطه بلاصق، ولا تفقع الفقاعات.

توجه إلى الطوارئ إذا كان الحرق كبيراً جداً أو عميقاً، أو في الوجه أو المنطقة الحساسة، أو من كهرباء أو حمض أو مادة كيميائية. ولطفل أقل من ٥ سنوات، أو إذا لم تكن متأكداً، اسأل طبيباً.`,
    },
  },
];

/** Adds the articles that are not there yet; an article somebody edits or reviews in the console is never touched. */
export async function seedDemoLibrary(client: pg.ClientBase): Promise<number> {
  let n = 0;
  for (const a of ARTICLES) {
    for (const locale of ['ar', 'en'] as const) {
      const x = a[locale];
      const { rows } = await client.query<{ id: string }>(
        `insert into app.knowledge_articles (slug, locale, title, summary, body, topics, source_publisher, source_title, source_url, source_date, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'APPROVED') on conflict (slug, locale) do nothing returning id`,
        [a.slug, locale, x.title, x.summary, x.body, x.topics, a.publisher, a.source, a.url, a.date],
      );
      if (!rows[0]) continue;
      const v = await client.query<{ id: string }>(
        `insert into app.knowledge_versions (article_id, version, locale, title, summary, body, topics, source_publisher, source_title, source_url, source_date, approval_note)
         values ($1, 1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
        [rows[0].id, locale, x.title, x.summary, x.body, x.topics, a.publisher, a.source, a.url, a.date, NOTE],
      );
      // One passage per article: a part of it could leave out when to see somebody.
      await client.query(`insert into app.knowledge_chunks (version_id, ordinal, content, tsv) values ($1, 1, $2, to_tsvector('simple', app.search_normalize($3)))`, [v.rows[0]!.id, x.body, `${x.title} ${x.topics.join(' ')} ${x.body}`]);
      n++;
    }
  }
  return n;
}
