/**
 * Names of common areas in both languages. City is free text typed by a provider or a patient, in whichever language
 * they use; this only changes how a known name is shown. An unknown name is shown as it was typed.
 */
const AREAS: readonly (readonly [en: string, ar: string])[] = [
  ['Nasr City', 'مدينة نصر'], ['Heliopolis', 'مصر الجديدة'], ['Maadi', 'المعادي'], ['New Cairo', 'القاهرة الجديدة'], ['Shubra', 'شبرا'], ['Zamalek', 'الزمالك'],
  ['Downtown', 'وسط البلد'], ['Garden City', 'جاردن سيتي'], ['Ain Shams', 'عين شمس'], ['Helwan', 'حلوان'], ['Mokattam', 'المقطم'], ['Rehab', 'الرحاب'], ['Madinaty', 'مدينتي'],
  ['Dokki', 'الدقي'], ['Mohandessin', 'المهندسين'], ['Agouza', 'العجوزة'], ['Haram', 'الهرم'], ['Faisal', 'فيصل'], ['Sheikh Zayed', 'الشيخ زايد'], ['6th of October', 'السادس من أكتوبر'],
  ['Smouha', 'سموحة'], ['Sidi Gaber', 'سيدي جابر'], ['Miami', 'ميامي'], ['Mansoura', 'المنصورة'], ['Tanta', 'طنطا'], ['Zagazig', 'الزقازيق'], ['Banha', 'بنها'],
];
const key = (s: string) => s.trim().toLowerCase();
const BY_EN = new Map(AREAS.map((a) => [key(a[0]), a]));
const BY_AR = new Map(AREAS.map((a) => [key(a[1]), a]));

export function cityName(city: string, locale: 'ar' | 'en'): string {
  const known = BY_EN.get(key(city)) ?? BY_AR.get(key(city));
  return known ? known[locale === 'ar' ? 1 : 0] : city;
}
