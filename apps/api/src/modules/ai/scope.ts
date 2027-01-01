/**
 * What may leave the server for a provider that is not meant for health (GENERAL_ONLY, ADR 0045). Plain word rules, no model:
 * a message that touches health, a treatment or somebody's own details stays here and is answered from the app's library.
 * They lean to one side on purpose: a harmless message kept here costs a plainer answer, the other mistake cannot be taken back.
 */
import { normalise } from './safety';

/** One spelling for the letters people write in several ways, so that one form of a word is enough below. */
const plain = (text: string) => normalise(text).toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/** Arabic words that begin like this, whatever is joined to their end. */
const BEGINS = [
  'جرح', 'جروح', 'مجروح', 'اتجرح', 'انجرح', 'حرق', 'حروق', 'محروق', 'محترق', 'اتحرق', 'احترق', 'بيحرق', 'قرح', 'متقرح', 'ضماد', 'غرز', 'خياط', 'ندب', 'ندوب', 'التيام', 'التام', 'يلتيم', 'بيلم', 'يخف', 'بيخف', 'خفيت', 'شفاء', 'يشفي', 'التهاب', 'ملتهب', 'ملتهبه', 'عدوي', 'صديد', 'قيح', 'افراز', 'تورم', 'متورم', 'وارم', 'ورم', 'اورام', 'نزيف', 'نزف', 'بينزف', 'ينزف', 'بتنزف', 'كدم', 'خراج', 'دمل', 'حبوب', 'بثور', 'فطر',
  'وجع', 'بيوجع', 'بتوجع', 'يوجع', 'توجع', 'موجوع', 'الام', 'مولم', 'يولم', 'تنميل', 'منمل', 'صداع', 'دوخ', 'دايخ', 'غثيان', 'مغص', 'كسر', 'مكسور', 'لدغ', 'عقرب', 'عضه', 'ترجيع', 'بيرجع', 'استفراغ', 'اسهال', 'امساك', 'سخوني', 'سخن', 'حراره', 'حرارت', 'حمي', 'كحه', 'بكح', 'سعال', 'زكام', 'رشح', 'برد', 'انفلونزا', 'كورونا', 'حساسي', 'هرش', 'بهرش', 'حكه', 'طفح', 'ارهاق', 'تعبان', 'تعبت', 'عيان', 'مريض', 'مرض', 'امراض', 'اعراض', 'تشخيص',
  'علاج', 'عالج', 'اعالج', 'تعالج', 'يعالج', 'بتعالج', 'دوا', 'دواء', 'ادوي', 'جرعه', 'جرعات', 'مضاد', 'مسكن', 'برشام', 'اقراص', 'حقن', 'مرهم', 'مراهم', 'كريمات', 'بخاخ', 'سبراي', 'بيتادين', 'يود', 'مطهر', 'تطهير', 'اطهر', 'تعقيم', 'معقم', 'كحول', 'عسل', 'فضه', 'نانو', 'تتراسول', 'تيتراسول', 'تتراسل', 'فيتامين', 'انسولين', 'سكري', 'تطعيم', 'لقاح', 'تخدير', 'بنج',
  'ضغط', 'نبض', 'سكر', 'كوليسترول', 'سرطان', 'ربو', 'صرع', 'جلط', 'فيروس', 'بكتيريا', 'ميكروب', 'اكتياب', 'اكتءاب', 'انتحار', 'ادمان', 'حامل', 'حوامل', 'حملي', 'رضاع', 'ولاده', 'جراح', 'اشعه', 'تحليل', 'تحاليل', 'غيار', 'بلاستر', 'لزق', 'لاصق',
  'معده', 'معدت', 'بطن', 'قلب', 'كبد', 'كلي', 'كليت', 'رءه', 'رئه', 'دماغ', 'عظم', 'عضم', 'مفصل', 'مفاصل', 'ركب', 'ضهر', 'ظهر', 'رقب', 'كتف', 'دراع', 'ذراع', 'ايدي', 'صباع', 'اصبع', 'اصابع', 'صوابع', 'رجل', 'رجلي', 'قدم', 'كعب', 'جلد', 'بشر', 'عين', 'ودن', 'ودان', 'سنان', 'اسنان', 'ضرس', 'حلق', 'زور', 'لوز', 'شعر', 'ضفر', 'اظافر',
];
/** Arabic words that mean this only on their own. */
const ALONE = new Set(['الم', 'المي', 'المه', 'دم', 'دمي', 'دمه', 'شاش', 'جل', 'جيل', 'يد', 'يدي', 'ايد', 'سن', 'راس', 'راسي', 'راسه', 'عرق', 'موت', 'اموت', 'مات', 'صحه', 'صحتي', 'رجيم', 'دايت', 'عمليه', 'عمليات', 'حمل', 'دوره', 'حيض', 'نوم', 'ارق', 'قلق', 'نفسيه']);
const ENGLISH =
  /\b(wound|injur|burn|bruis|ulcer|bandag|dressing|gauze|stitch|sutur|scar|scab|infect|pus\b|swell|swollen|bleed|blood|pain|hurt|ache|aching|sore|itch|rash|skin|numb|fever|temperature|cough|cold\b|flu\b|headache|dizz|nausea|vomit|diarr|constipat|stomach|chest|heart|kidney|liver|lung|breath|brain|bone|fractur|joint|knee|ankle|heel|toe|foot|feet\b|leg|arms?\b|hands?\b|finger|neck|back pain|eyes?\b|ears?\b|throat|tooth|teeth|pregnan|breastfe|diabet|insulin|sugar|glucose|pressure|pulse|cholesterol|cancer|tumou?r|asthma|allerg|diseas|illness|ill\b|sick|unwell|symptom|diagnos|treat|cure|medic|drug|dose|dosage|pills?\b|tablet|antibiot|painkill|paracetamol|ibuprofen|aspirin|cream|ointment|gels?\b|spray|silver|nano|tetrasol|honey|iodine|antisept|disinfect|steril|alcohol|vaccin|inject|surg|operation|x-?ray|test results?|lab\b|labs\b|heal|hygien|vitamin|diet|calorie|weight|sleep|depress|anxi|mental|suicid|addict|die\b|dying|death)/i;

/** Health in any form: a body part, a complaint, a treatment, a product for wounds. */
export function soundsHealth(text: string): boolean {
  const t = plain(text);
  if (ENGLISH.test(t)) return true;
  return t.split(/[^ء-يa-z0-9]+/).some((w) => {
    // "و", "ف", "ب", "ل", "ك" and "the" can be joined to the front of any word.
    const forms = [w, w.replace(/^[وفبلك](?=..)/, ''), w.replace(/^[وفبك]?ال(?=..)/, ''), w.replace(/^[وف]?لل(?=..)/, '')];
    return forms.some((f) => ALONE.has(f) || BEGINS.some((b) => f.startsWith(b)));
  });
}

/** A phone, card or national number, or an e-mail address: nobody outside needs it. */
export const hasPrivateDetails = (text: string): boolean => /\d{7,}/.test(plain(text).replace(/(?<=\d)[ \-.]+(?=\d)/g, '')) || /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text);

const TREATMENT =
  /\b\d+ ?(mg|mcg|ml|iu|units?)\b|\b(dose|dosage|antibiotic|antiseptic|painkiller|paracetamol|ibuprofen|aspirin|ointment|insulin|cortisone|betadine|iodine|hydrogen peroxide|diagnos\w*)\b|\b(take|apply|stop taking|start taking) (your |the |a |an )?\w* ?(medicine|medication|tablets?|pills?|cream|gel|spray)\b/i;
const TREATMENT_AR = /(^|\s)[وفبلك]?(ال|لل)?(جرعه|جرعات|مضاد حيوي|مسكن|باراسيتامول|بروفين|ايبوبروفين|اسبرين|مرهم|كورتيزون|بيتادين|انسولين|ماء اكسجين|ميه اكسجين|تشخيص|ملجم|مليجرام|علاجك|دواءك|دواك)|\d+ ?(مجم|ملجم|مل)(\s|$)|(حط|حطي|ضع|ضعي|ادهن|ادهني|استخدم|استخدمي|خد|خدي|تناول) [^.؟?!]{0,24}(الجرح|الحرق|دوا|دواء|قرص|حبايه|كريم|جل|سبراي|بخاخ|عسل)/;
/** Words that tell somebody how to treat something: a clinician reads them first when the team writes them, and a general model may not say them at all. */
export const soundsTreatment = (text: string): boolean => TREATMENT.test(plain(text)) || TREATMENT_AR.test(plain(text));
