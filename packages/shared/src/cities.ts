/**
 * Names of common areas in both languages. City is free text typed by a provider or a patient, in whichever language
 * they use. A known name is shown in the reader's language and is the same place in both; an unknown one stays as typed.
 */
const AREAS: readonly (readonly [en: string, ar: string])[] = [
  ['Nasr City', 'مدينة نصر'], ['Heliopolis', 'مصر الجديدة'], ['Maadi', 'المعادي'], ['New Cairo', 'القاهرة الجديدة'], ['Shubra', 'شبرا'], ['Zamalek', 'الزمالك'],
  ['Downtown', 'وسط البلد'], ['Garden City', 'جاردن سيتي'], ['Ain Shams', 'عين شمس'], ['Helwan', 'حلوان'], ['Mokattam', 'المقطم'], ['Rehab', 'الرحاب'], ['Madinaty', 'مدينتي'],
  ['Dokki', 'الدقي'], ['Mohandessin', 'المهندسين'], ['Agouza', 'العجوزة'], ['Haram', 'الهرم'], ['Faisal', 'فيصل'], ['Sheikh Zayed', 'الشيخ زايد'], ['6th of October', 'السادس من أكتوبر'],
  ['Smouha', 'سموحة'], ['Sidi Gaber', 'سيدي جابر'], ['Miami', 'ميامي'], ['Mansoura', 'المنصورة'], ['Tanta', 'طنطا'], ['Zagazig', 'الزقازيق'], ['Banha', 'بنها'],
];
/** One spelling for the ways a name is usually typed: "الدقى", "الدُقي" and "دقي" are one place. */
const key = (s: string) => s.trim().toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/(^|\s)ال(?=\S)/g, '$1').replace(/\s+/g, ' ');
const BY_EN = new Map(AREAS.map((a) => [key(a[0]), a]));
const BY_AR = new Map(AREAS.map((a) => [key(a[1]), a]));

const find = (city: string) => BY_EN.get(key(city)) ?? BY_AR.get(key(city));

export function cityName(city: string, locale: 'ar' | 'en'): string {
  return find(city)?.[locale === 'ar' ? 1 : 0] ?? city;
}

/** The name as typed, then in both languages: a clinician may have written the same place in the other one. */
export function citySpellings(city: string): string[] {
  return [...new Set([city.trim(), ...(find(city) ?? [])])];
}
