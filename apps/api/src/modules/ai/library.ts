/**
 * The assistant without a model (ADR 0038). Fixed rules look for what the message asks about and answer from four places:
 * the person's own record (through the same row rules as the rest of the app), a guide to the app, approved product
 * information and approved articles. It never guesses: what it does not know, it says, and points to a doctor or a nurse.
 * Nothing leaves the server, and every answer is stored and shown as LIBRARY, never as AI.
 */
import type { AssistantAction, OrderStatus } from '@ghayarly/shared';
import { inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../db/client';
import { knowledgeVersions } from '../../db/schema';
import { plainArabic, retrieveKnowledge } from '../knowledge/routes';
import { discoverProducts } from '../products/routes';
import { needsClinicianSoon, normalise } from './safety';

type Locale = 'ar' | 'en';
export type LibraryAnswer = {
  text: string;
  actions: AssistantAction[];
  citations: { versionId: string; label: string }[];
  products: { productId: string; indicationVersionId: string | null; label: string }[];
};

const digits = (s: string | number, l: Locale) => (l === 'ar' ? String(s).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]!).replace(/(?<=[٠-٩])\.(?=[٠-٩])/g, '٫') : String(s));
const when = (d: string, l: Locale, time = true) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', ...(time ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}) }).format(new Date(d));

// ---------------------------------------------------------------- the person's own record
type Ask = { tx: Tx; userId: string; patientId: string | null; l: Locale; message: string };
type Part = { text: string; actions: AssistantAction[] };

async function nextVisit({ tx, patientId, l }: Ask): Promise<Part> {
  const [a] = (
    await tx.execute<{ kind: string; starts_at: string; status: string; payment_status: string; ar: string; en: string }>(
      sql`select kind, starts_at, status, payment_status, provider_name_ar as ar, provider_name_en as en from app.appointments
          where patient_id = ${patientId}::uuid and status in ('REQUESTED', 'CONFIRMED', 'IN_PROGRESS') and ends_at > now() order by starts_at limit 1`,
    )
  ).rows;
  if (!a) return { text: l === 'ar' ? 'لا يوجد لديك موعد قادم. يمكنك حجز طبيب، أو ممرض يأتي إلى البيت.' : 'You have no visit coming up. You can book a doctor, or a nurse who comes to your home.', actions: ['BOOK_DOCTOR', 'BOOK_NURSE'] };
  const home = a.kind !== 'DOCTOR_CLINIC' && a.kind !== 'DOCTOR_ONLINE';
  const nurse = a.kind === 'NURSE_HOME_VISIT';
  const waiting = a.status === 'REQUESTED';
  const unpaid = a.status === 'CONFIRMED' && a.payment_status === 'UNPAID';
  return {
    text:
      l === 'ar'
        ? `موعدك القادم مع ${a.ar}: ${when(a.starts_at, l)}${home ? `، و${nurse ? 'الزيارة' : 'الكشف'} في البيت` : ''}.${waiting ? ' الموعد في انتظار التأكيد.' : unpaid ? ' الموعد مؤكد ولم يُدفع بعد.' : ' الموعد مؤكد.'}`
        : `Your next visit is with ${a.en}: ${when(a.starts_at, l)}${home ? ', at home' : ''}.${waiting ? ' It is waiting to be confirmed.' : unpaid ? ' It is confirmed and not paid yet.' : ' It is confirmed.'}`,
    actions: ['APPOINTMENTS'],
  };
}

const READINGS: { kind: string; ar: string; en: string; match: RegExp }[] = [
  { kind: 'BLOOD_PRESSURE', ar: 'ضغط الدم', en: 'Blood pressure', match: /ضغط|blood pressure/i },
  { kind: 'BLOOD_GLUCOSE', ar: 'سكر الدم', en: 'Blood sugar', match: /سكر|glucose|blood sugar/i },
  { kind: 'TEMPERATURE', ar: 'الحرارة', en: 'Temperature', match: /حرار|temperature/i },
  { kind: 'WEIGHT', ar: 'الوزن', en: 'Weight', match: /وزن|weight/i },
  { kind: 'HEART_RATE', ar: 'النبض', en: 'Heart rate', match: /نبض|heart rate|pulse/i },
  { kind: 'OXYGEN_SATURATION', ar: 'تشبّع الأكسجين', en: 'Oxygen', match: /[أا]كس[جي]|oxygen/i },
  { kind: 'PAIN_SCORE', ar: 'الألم', en: 'Pain', match: /درجة (ال)?[أا]لم|pain score/i },
];
async function lastReadings({ tx, patientId, l, message }: Ask): Promise<Part> {
  const asked = READINGS.filter((r) => r.match.test(message));
  const rows = (
    await tx.execute<{ kind: string; value: string; value2: string | null; unit: string; measured_at: string }>(
      sql`select distinct on (kind) kind, value, value2, unit, measured_at from app.health_observations where patient_id = ${patientId}::uuid and status = 'ACTIVE' order by kind, measured_at desc`,
    )
  ).rows.filter((r) => !asked.length || asked.some((a) => a.kind === r.kind));
  if (!rows.length) return { text: l === 'ar' ? 'لا توجد هذه القراءة في ملفك بعد. أضفها ليتابعها معك طبيبك.' : 'This reading is not in your record yet. Add it so that your doctor can follow it with you.', actions: ['READINGS'] };
  const name = (k: string) => READINGS.find((r) => r.kind === k)?.[l] ?? k;
  const lines = rows.sort((a, b) => b.measured_at.localeCompare(a.measured_at)).slice(0, 4).map((r) => `• ${name(r.kind)}: ${digits(`${Number(r.value)}${r.value2 ? `/${Number(r.value2)}` : ''}`, l)} ${r.unit}، ${when(r.measured_at, l, false)}`.replace('،', l === 'ar' ? '،' : ','));
  return {
    text: `${l === 'ar' ? 'آخر ما سُجّل في ملفك:' : 'The latest in your record:'}\n${lines.join('\n')}\n${l === 'ar' ? 'طبيبك هو من يقول لك ماذا تعني هذه الأرقام لحالتك.' : 'Your doctor is the one who can tell you what these numbers mean for you.'}`,
    actions: ['READINGS'],
  };
}

const ORDER: Record<OrderStatus, Record<Locale, string>> = {
  PENDING_PAYMENT: { ar: 'في انتظار الدفع', en: 'waiting for payment' },
  CONFIRMED: { ar: 'مدفوع، ونجهزه الآن', en: 'paid, and being prepared' },
  PROCESSING: { ar: 'يُجهَّز الآن', en: 'being prepared' },
  SHIPPED: { ar: 'في الطريق إليك', en: 'on its way to you' },
  DELIVERED: { ar: 'وصل', en: 'delivered' },
  CANCELLED: { ar: 'أُلغي', en: 'cancelled' },
  EXPIRED: { ar: 'انتهت مهلة الدفع', en: 'expired before payment' },
};
async function lastOrder({ tx, userId, l }: Ask): Promise<Part> {
  const [o] = (await tx.execute<{ reference: string; status: OrderStatus; created_at: string }>(sql`select reference, status, created_at from app.orders where user_id = ${userId} order by created_at desc limit 1`)).rows;
  if (!o) return { text: l === 'ar' ? 'لا توجد طلبات باسمك بعد.' : 'You have no orders yet.', actions: ['STORE'] };
  return { text: l === 'ar' ? `آخر طلب لك (${o.reference}) بتاريخ ${when(o.created_at, l, false)}: ${ORDER[o.status].ar}.` : `Your last order (${o.reference}), from ${when(o.created_at, l, false)}: ${ORDER[o.status].en}.`, actions: ['ORDERS'] };
}

async function medicines({ tx, patientId, l }: Ask): Promise<Part> {
  const rows = (await tx.execute<{ title: string; detail: string | null }>(sql`select title, detail from app.patient_health_entries where patient_id = ${patientId}::uuid and kind = 'MEDICATION' and status = 'ACTIVE' order by created_at desc limit 8`)).rows;
  if (!rows.length) return { text: l === 'ar' ? 'لا توجد أدوية مسجلة في ملفك.' : 'No medicines are listed in your record.', actions: ['RECORD'] };
  return {
    text: `${l === 'ar' ? 'الأدوية المسجلة في ملفك:' : 'The medicines in your record:'}\n${rows.map((r) => `• ${r.title}${r.detail ? ` (${r.detail})` : ''}`).join('\n')}\n${l === 'ar' ? 'لا تغيّر دواءً أو جرعة إلا مع طبيبك أو الصيدلي.' : 'Only change a medicine or a dose with your doctor or pharmacist.'}`,
    actions: ['RECORD'],
  };
}

async function woundSize({ tx, patientId, l }: Ask): Promise<Part> {
  const rows = (
    await tx.execute<{ case_id: string; label: string; area: string; length: string; width: string; captured_at: string }>(
      sql`select * from (select distinct on (s.image_id) s.case_id, c.label, s.area_mm2 as area, s.length_mm as length, s.width_mm as width, i.captured_at
          from app.wound_scans s join app.wound_images i on i.id = s.image_id join app.wound_cases c on c.id = s.case_id
          where s.patient_id = ${patientId}::uuid order by s.image_id, (s.provenance = 'PROFESSIONALLY_VERIFIED') desc, s.created_at desc) x order by captured_at desc limit 12`,
    )
  ).rows;
  const [last] = rows;
  if (!last) return { text: l === 'ar' ? 'لم يُقَس جرح في ملفك بعد. ضع جنيهاً معدناً بجانب الجرح، صوّره من أعلى، ثم حدد الحافة، فيظهر الطول والعرض والمساحة.' : 'No wound has been measured in your record yet. Put a one-pound coin next to the wound, photograph it from above, then confirm its edge: you get length, width and area.', actions: ['WOUNDS'] };
  const before = rows.find((r) => r.case_id === last.case_id && r.captured_at < last.captured_at);
  const size = (r: typeof last) => (l === 'ar' ? `${digits((Number(r.area) / 100).toFixed(1), l)} سم² (${digits(Math.round(Number(r.length)), l)} × ${digits(Math.round(Number(r.width)), l)} مم)` : `${(Number(r.area) / 100).toFixed(1)} cm² (${Math.round(Number(r.length))} × ${Math.round(Number(r.width))} mm)`);
  return {
    text:
      l === 'ar'
        ? `آخر مقاس لـ«\u2068${last.label}\u2069»: ${size(last)}، ${when(last.captured_at, l, false)}.${before ? `\nقبله: ${size(before)}، ${when(before.captured_at, l, false)}.` : ''}\nهذا قياس فقط. الطبيب أو الممرض هو من يحكم على التئام الجرح.`
        : `Latest size of “\u2068${last.label}\u2069”: ${size(last)}, ${when(last.captured_at, l, false)}.${before ? `\nBefore that: ${size(before)}, ${when(before.captured_at, l, false)}.` : ''}\nThis is only a measurement. A doctor or nurse judges how the wound is healing.`,
    actions: ['WOUNDS'],
  };
}

const OWN: { match: RegExp; answer: (a: Ask) => Promise<Part> }[] = [
  { match: /(مي?عاد|موعد|زيار|حجز|كشف)[^.؟?!]{0,20}(جاي|قادم|امت|إمت|مت[ىي]|الجاي)|([إا]مت[ىي]|مت[ىي])[^.؟?!]{0,20}(مي?عاد|موعد|زيار|كشف|الدكتور|الممرض)|next (visit|appointment|booking)|when (is|does|will)[^.?!]{0,30}(visit|appointment|nurse|doctor)/i, answer: nextVisit },
  { match: /([آا]خر|كام|كم|قراءات|قراءة|نتيجة)[^.؟?!]{0,20}(ضغط|سكر|حرار|وزن|نبض|قراء|[أا]كس)|(ضغط|سكر|وزن|نبض)[^.؟?!]{0,12}(كام|كم)|(last|latest|my)[^.?!]{0,20}(reading|blood pressure|blood sugar|glucose|weight|temperature|pulse)/i, answer: lastReadings },
  { match: /(فين|[أا]ين|وصل|امت|حال|متابعة|آخر|اخر)[^.؟?!]{0,20}(طلب|[أا]وردر|شحن|توصيل)|(طلبي|[أا]وردر)[^.؟?!]{0,14}(فين|وصل|[أا]ين)|(where|track|status)[^.?!]{0,20}(order|delivery|parcel)|my (last )?order/i, answer: lastOrder },
  { match: /([أا]دويت|[أا]دويه|[أا]دوية|دوا[ءي]?)[^.؟?!]{0,14}(المسجل|بتاعت|عندي|ايه|إيه|ما هي)|(ما|ايه|إيه)[^.؟?!]{0,10}([أا]دويت|[أا]دوية)|my medicines?|my medications?|which medicines?/i, answer: medicines },
  { match: /(مقاس|حجم|مساحة|قياس|صغر|كبر|[أا]صغر|[أا]كبر)[^.؟?!]{0,16}(ال)?جرح|(الجرح|جرحي)[^.؟?!]{0,16}(مقاس|حجم|صغر|كبر|[أا]صغر|[أا]كبر)|(size|smaller|bigger|area)[^.?!]{0,20}wound|wound[^.?!]{0,20}(size|smaller|bigger|area)/i, answer: woundSize },
];

// ---------------------------------------------------------------- how the app works
const GUIDE: { match: RegExp; ar: string; en: string; actions: AssistantAction[] }[] = [
  { match: /([أا]قيس|قيس|سكان|[أا]صور|تصوير|صور[ةه])[^.؟?!]{0,16}(ال)?جرح|(measure|scan|photo|picture)[^.?!]{0,16}wound/i, actions: ['WOUNDS'], ar: 'لقياس الجرح: ضع جنيهاً معدناً بجانبه دون أن يلمسه، وصوّره من أعلى في إضاءة جيدة. بعدها ضع الدائرة حول الجرح، وراجع الخط الذي يقترحه التطبيق، ثم حدد العملة. تظهر لك المساحة والفرق عن الصورة السابقة.', en: 'To measure a wound: put a one-pound coin next to it without touching it, and photograph it from above in good light. Then put the circle around the wound, check the line the app proposes, and mark the coin. You see the area and the difference from the photo before.' },
  { match: /ممرض|تمريض|غيار في البيت|nurse/i, actions: ['BOOK_NURSE'], ar: 'لحجز ممرض يأتي إلى البيت: افتح «الرعاية» واختر الممرضين، ثم الخدمة واليوم والساعة، وأدخل العنوان. يوافق الممرض على الموعد أولاً، ثم تدفع بالبطاقة.', en: 'To book a nurse who comes to your home: open Care, choose Nurses, then the service, the day and the time, and enter the address. The nurse accepts first, then you pay by card.' },
  { match: /([أا]لغ|الغاء|إلغاء|استرد|استرجاع|رجوع الفلوس|cancel|refund|money back)/i, actions: ['APPOINTMENTS'], ar: 'لإلغاء موعد: افتح «مواعيدي»، ثم الموعد، ثم «إلغاء». إذا كنت قد دفعت، يعود المبلغ كاملاً إلى بطاقتك.', en: 'To cancel a visit: open My visits, then the visit, then Cancel. If you had paid, the full amount goes back to your card.' },
  { match: /([أا]حجز|حجز|دكتور|طبيب|عيادة|book|doctor|clinic)/i, actions: ['BOOK_DOCTOR'], ar: 'لحجز طبيب: افتح «الرعاية»، اختر الطبيب، ثم اليوم من التقويم والساعة. الأيام الحمراء محجوزة بالكامل. بعد موافقة الطبيب تدفع بالبطاقة لتثبيت الموعد.', en: 'To book a doctor: open Care, choose the doctor, then the day on the calendar and the time. Days in red are full. Once the doctor accepts, you pay by card to keep the visit.' },
  { match: /([أا]شارك|مشارك|يشوف ملف|يرى ملف|share)[^.؟?!]{0,30}/i, actions: ['SHARES'], ar: 'لمشاركة ملفك مع طبيب أو ممرض: افتح «مشاركة السجلات»، اختر الشخص، ثم اختر أياماً محددة أو كل السجل. يمكنك إيقاف المشاركة في أي وقت.', en: 'To share your record with a doctor or a nurse: open Shared records, choose the person, then choose certain days or everything. You can stop sharing at any time.' },
  { match: /([أا]دفع|دفع|فيزا|كاش|بطاقة|فلوس|pay|card|cash)/i, actions: ['APPOINTMENTS', 'ORDERS'], ar: 'الدفع في التطبيق بالبطاقة فقط، للمواعيد وللطلبات. لا يوجد دفع نقدي.', en: 'Payment in the app is by card only, for visits and for orders. There is no cash.' },
  { match: /(شحن|توصيل|[أا]طلب|[أا]شتري|شراء|المتجر|مستلزم|deliver|buy|order|store|supplies)/i, actions: ['STORE', 'ORDERS'], ar: 'اطلب من «المتجر»، ثم أدخل العنوان وادفع بالبطاقة. سعر التوصيل يختلف حسب المحافظة ويظهر قبل الدفع، وتتابع الطلب وهو في الطريق من «طلباتي».', en: 'Order from the Store, then enter the address and pay by card. Delivery costs differ by governorate and are shown before you pay. Follow the order on its way in My orders.' },
  { match: /(باق|اشتراك|الخطط|جولد|بلاتين|plan|subscri|gold|platinum)/i, actions: ['PLANS'], ar: 'تجد الباقات وما تعطيه كل واحدة في صفحة «الباقات».', en: 'You can see the plans and what each one gives on the Plans page.' },
  { match: /([أا]ضيف|إضافة|اضافة|[أا]سجل|add|record)[^.؟?!]{0,16}(قراء|ضغط|سكر|وزن|reading|pressure|sugar)/i, actions: ['READINGS'], ar: 'لإضافة قراءة: افتح «القراءات»، اضغط «إضافة قراءة»، واختر النوع ثم اكتب الرقم.', en: 'To add a reading: open Readings, press Add a reading, choose its kind and type the number.' },
  { match: /(عائل|عيلت|[أا]هل|والد|امي|أمي|ابويا|family|parent|mother|father)/i, actions: ['FAMILY'], ar: 'يمكنك إضافة أفراد أسرتك في «العائلة»، ولكل شخص ملف وحده.', en: 'You can add the people in your family under Family. Each person has a record of their own.' },
];

const HELLO = /^(ا?هلا( و?سهلا)?|ا?هلين|مرحبا|السلام عليكم|سلام( عليكم)?|صباح (الخير|النور|الفل)|مساء (الخير|النور)|ازيك|ا?زيكم?|عامل ا?يه|شكرا|متشكر[هة]?|تسلم|hi|hello|hey|good (morning|evening)|thanks?( you)?)([^ء-يa-z]|$)/i;
const WELCOME = {
  ar: 'أهلاً بك. أستطيع أن أخبرك بموعدك القادم، وآخر قراءاتك، ومكان طلبك، ومقاس الجرح، وكيف تنظف جرحاً وتغطيه، وكيف تستخدم التطبيق.',
  en: 'Hello. I can tell you your next visit, your latest readings, where your order is and the size of your wound, how to clean and cover a wound, and how to use the app.',
};
const SEE_SOMEONE = {
  ar: 'ما تصفه يحتاج أن يراه طبيب أو ممرض قريباً، والأفضل اليوم. إذا كان هناك نزيف لا يتوقف أو ارتفاع شديد في الحرارة أو تدهور سريع، اتصل بالإسعاف على ١٢٣.',
  en: 'What you describe should be seen by a doctor or a nurse soon, today if possible. If there is bleeding that does not stop, a very high temperature or it is getting worse quickly, call the ambulance on 123.',
};
const UNKNOWN = {
  ar: 'لا أجد إجابة مؤكدة عن هذا في مكتبة التطبيق، ولا أخمّن. اسأل طبيباً أو ممرضاً.\nأستطيع أن أخبرك بموعدك القادم، وآخر قراءاتك، ومكان طلبك، ومقاس الجرح، وكيف تنظف جرحاً وتغطيه، وكيف تعتني بالقدم مع السكري.',
  en: 'I find no reliable answer to this in the app’s library, and I do not guess. Ask a doctor or a nurse.\nI can tell you your next visit, your latest readings, where your order is and the size of your wound, how to clean and cover a wound, and how to look after your feet with diabetes.',
};

/** Questions about the person's own record: the library reads the real answer, so no model is asked. */
export const asksOwnRecord = (message: string) => OWN.some((o) => o.match.test(normalise(message)));
/** How the app works, for a model that helps people use it. */
export const appGuide = (l: Locale) => GUIDE.map((g) => `- ${g[l]}`).join('\n');
export const seeSomeone = (l: Locale) => SEE_SOMEONE[l];

export async function answerFromLibrary(tx: Tx, a: { userId: string; patientId: string | null; message: string; locale: Locale }): Promise<LibraryAnswer> {
  const l = a.locale;
  const message = normalise(a.message);
  const none = { actions: [] as AssistantAction[], citations: [], products: [] };

  // An article, told in full with its source: a part of it could leave out when to see somebody. The search also finds a
  // word somewhere in the text; here the question must be about the article, so it has to touch its title or topics.
  const article = async (question = a.message) => {
    const found = (await retrieveKnowledge(tx, question, l, 3)).filter((k) => k.locale === l);
    if (!found.length) return null;
    const [q] = (await tx.execute<{ words: string }>(sql`select app.search_normalize(${plainArabic(question)}) as words`)).rows;
    const words = q!.words.split(' ').filter((w) => w.length >= 3).flatMap((w) => (/^[اتين][ء-ي]{3,}$/.test(w) ? [w, w.slice(1)] : [w]));
    const about = await tx
      .select({ id: knowledgeVersions.id, body: knowledgeVersions.body, about: sql<string>`app.search_normalize(${knowledgeVersions.title} || ' ' || array_to_string(${knowledgeVersions.topics}, ' '))` })
      .from(knowledgeVersions)
      .where(inArray(knowledgeVersions.id, found.map((k) => k.versionId)));
    const [best] = about
      .map((v) => ({ ...v, hits: words.filter((w) => v.about.split(' ').some((x) => x.length >= 3 && (x.startsWith(w) || w.startsWith(x)))).length }))
      .filter((v) => v.hits > 0)
      .sort((x, y) => y.hits - x.hits || found.findIndex((k) => k.versionId === x.id) - found.findIndex((k) => k.versionId === y.id));
    return best ? { text: best.body.trim(), citations: [{ versionId: best.id, label: 'K1' }] } : null;
  };

  if (needsClinicianSoon(a.message)) {
    const k = await article(l === 'ar' ? 'علامات عدوى الجرح' : 'signs of wound infection');
    return { ...none, text: k ? `${SEE_SOMEONE[l]}\n\n${k.text}` : SEE_SOMEONE[l], citations: k?.citations ?? [], actions: ['BOOK_DOCTOR', 'BOOK_NURSE'] };
  }

  if (HELLO.test(message.replace(/[أإآ]/g, 'ا').trim()) && message.trim().length <= 40) return { ...none, text: WELCOME[l] };

  const own = OWN.filter((o) => o.match.test(message)).slice(0, 2);
  if (own.length) {
    const patientId = a.patientId ?? (await tx.execute<{ id: string }>(sql`select patient_id as id from app.patient_access where user_id = ${a.userId} and relationship = 'SELF' and status = 'ACTIVE' limit 1`)).rows[0]?.id ?? null;
    const parts = await Promise.all(own.map((o) => o.answer({ tx, userId: a.userId, patientId, l, message })));
    return { ...none, text: parts.map((p) => p.text).join('\n\n'), actions: [...new Set(parts.flatMap((p) => p.actions))].slice(0, 3) };
  }

  const [offer] = await discoverProducts(tx, a.message, l);
  if (offer) {
    const use = l === 'ar' ? 'طريقة الاستخدام' : 'How to use it';
    const care = l === 'ar' ? 'انتبه' : 'Take care';
    return { ...none, text: [offer.name, offer.statements[0]?.body, offer.usage && `${use}: ${offer.usage}`, offer.warnings && `${care}: ${offer.warnings}`].filter(Boolean).join('\n\n'), products: [{ productId: offer.productId, indicationVersionId: offer.indicationVersionId, label: offer.label }], actions: [] };
  }

  const k = await article();
  if (k) return { ...none, ...k, actions: ['BOOK_NURSE'] };
  const guide = GUIDE.find((g) => g.match.test(message));
  if (guide) return { ...none, text: guide[l], actions: guide.actions };
  return { ...none, text: UNKNOWN[l], actions: ['BOOK_DOCTOR', 'BOOK_NURSE'] };
}
