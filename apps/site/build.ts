/**
 * Builds the public support site (static HTML, no JavaScript, no trackers) into ./dist:
 *   /                    support & contact
 *   /privacy, /terms, /health-consent, /medical-disclaimer   (EN + AR, same source as the app)
 *   /delete-account      web account-deletion instructions (Google Play requires a web URL)
 *   /.well-known/*       ONLY when real values are supplied (APPLE_TEAM_ID, ANDROID_CERT_SHA256)
 *
 *   SUPPORT_EMAIL=support@example.com APPLE_TEAM_ID=ABCDE12345 ANDROID_CERT_SHA256=AA:BB:… pnpm --filter @ghayarly/site build
 *
 * Without SUPPORT_EMAIL the pages show a clearly marked placeholder — they must not be published
 * as store URLs until the contact address is confirmed (docs/release/RELEASE_STATUS.md).
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGAL_DOCUMENTS, LEGAL_DOC_IDS, type LegalDocId } from '../../packages/shared/src/legal.ts';
import { BRAND_NAME_AR, BRAND_NAME_EN, CORPORATE_GROUP } from '../../packages/shared/src/brand.ts';
import { brandConfig } from '../../packages/tokens/src/brand.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist');
const support = process.env.SUPPORT_EMAIL ?? '[support email — to be confirmed]';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const asset = (path: string) => join(here, '../..', path);
const logo = readFileSync(asset('store/assets/official/mark/name-inverse.svg'), 'utf8');
const FONTS = { 400: '400Regular/Alyamama_400Regular.ttf', 600: '600SemiBold/Alyamama_600SemiBold.ttf' } as const;

const { navy, stone } = brandConfig.hues;
const css = `${Object.entries(FONTS).map(([w, f]) => `@font-face{font-family:Alyamama;font-weight:${w};font-display:swap;src:url(/fonts/${f.split('/')[1]})}`).join('')}
*{box-sizing:border-box}body{margin:0;background:${stone};color:${navy};font:17px/1.8 Alyamama,system-ui,"Noto Sans Arabic",sans-serif}
header{background:${navy};color:${stone};padding:28px 0}header a{display:flex;align-items:center;gap:20px;color:inherit;text-decoration:none}header svg{width:132px;height:auto}
.wrap{max-width:820px;margin:0 auto;padding:0 20px}
main{padding:28px 0 56px}h1{font-size:28px;font-weight:600;line-height:1.4}h2{font-size:20px;font-weight:600;line-height:1.5;margin-top:32px}p,li{color:#3A4A60}
.cols{display:grid;gap:48px}@media(min-width:900px){.cols{grid-template-columns:1fr 1fr}}
.note{background:#FBECC8;border-radius:12px;padding:12px 16px;color:#5C3D00}a{color:${navy}}nav{display:flex;flex-wrap:wrap;gap:4px 24px;padding-bottom:16px;border-bottom:1px solid #E4DBCB}nav a{padding:8px 0}
footer{border-top:1px solid #E4DBCB;padding-block:20px;color:#5A6779;font-size:14px}`;

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — ${BRAND_NAME_EN} | ${BRAND_NAME_AR}</title><meta name="robots" content="index,follow"><link rel="icon" href="/favicon.png"><style>${css}</style></head>
<body><header><div class="wrap"><a href="/">${logo}<span>by ${CORPORATE_GROUP}</span></a></div></header>
<main class="wrap"><nav><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/delete-account">Delete account</a><a href="/">Support</a></nav>${body}</main>
<footer class="wrap">© ${CORPORATE_GROUP}. ${BRAND_NAME_EN} is not an emergency service — in Egypt call 123 for an ambulance.</footer></body></html>`;
}

function section(doc: (typeof LEGAL_DOCUMENTS)[LegalDocId], lang: 'en' | 'ar'): string {
  const d = doc[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return `<section lang="${lang}" dir="${dir}"><h1>${esc(d.title)}</h1><p>${esc(d.summary)}</p>${d.sections
    .map((s) => `<h2>${esc(s.heading)}</h2>${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}`)
    .join('')}</section>`;
}

function write(path: string, html: string) {
  const file = join(out, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

mkdirSync(join(out, 'fonts'), { recursive: true });
for (const f of Object.values(FONTS)) copyFileSync(asset(`node_modules/@expo-google-fonts/alyamama/${f}`), join(out, 'fonts', f.split('/')[1]!));
copyFileSync(asset('apps/mobile/assets/favicon.png'), join(out, 'favicon.png'));

for (const id of LEGAL_DOC_IDS) {
  const doc = LEGAL_DOCUMENTS[id];
  const draft = doc.status === 'DRAFT_PENDING_LEGAL_REVIEW' ? `<p class="note">Draft ${esc(doc.version)} — pending legal review. · <span lang="ar" dir="rtl">مسودة بانتظار المراجعة القانونية.</span></p>` : '';
  write(id, page(doc.en.title, `${draft}<div class="cols">${section(doc, 'en')}${section(doc, 'ar')}</div>`));
}

write(
  'delete-account',
  page(
    'Delete your account',
    `<div class="cols"><section lang="en"><h1>Delete your Dress My Wound account</h1>
<p><strong>In the app (fastest):</strong> Me → Privacy &amp; consent → Delete account. Confirm with your password (or sign in again if you use a phone number) and type DELETE. Deletion is immediate.</p>
<p><strong>Without the app:</strong> email <a href="mailto:${esc(support)}">${esc(support)}</a> from the email address or include the phone number registered on the account, with the subject “Delete my account”. We verify that the request comes from the account holder before deleting, and confirm by email.</p>
<h2>What is deleted</h2><p>Sign-in details and sessions, your own health profile and records, family profiles only you manage, your cart, and clinician profile data.</p>
<h2>What is kept</h2><p>Profiles shared with another family member stay with them; notes a clinician signed stay in the patient’s record (unsigned drafts are deleted and record shares end); financial records of completed clinician payouts, the security audit log and consent history are retained as required by law, without your name or contact details.</p>
<p>An App Store or Google Play subscription is billed by Apple or Google — cancel it in your store account settings; deleting the account does not cancel it.</p></section>
<section lang="ar" dir="rtl"><h1>حذف حسابك في غير لي</h1>
<p><strong>من داخل التطبيق (الأسرع):</strong> أنا ← الخصوصية والموافقات ← حذف الحساب. أكّد بكلمة المرور (أو سجّل الدخول مجددًا إذا كنت تستخدم رقم الهاتف) واكتب DELETE. يتم الحذف فورًا.</p>
<p><strong>بدون التطبيق:</strong> راسلنا على <a href="mailto:${esc(support)}">${esc(support)}</a> من البريد المسجّل أو مع ذكر رقم الهاتف المسجّل، بعنوان "حذف حسابي". نتحقق من أن الطلب من صاحب الحساب قبل الحذف ونؤكد بالبريد.</p>
<h2>ما يُحذف</h2><p>بيانات الدخول والجلسات، وملفك الصحي وسجلاتك، وملفات العائلة التي تديرها وحدك، والسلة، وبيانات ملف مقدم الرعاية.</p>
<h2>ما يُحتفظ به</h2><p>تبقى الملفات المشتركة مع فرد آخر من العائلة معه؛ وتبقى الملاحظات التي وقّعها مقدّم الرعاية في سجل المريض (تُحذف المسودات غير الموقّعة وتنتهي مشاركات السجلات)؛ ويُحتفظ بالسجلات المالية لمستحقات مقدمي الرعاية المدفوعة وسجل التدقيق الأمني وسجل الموافقات وفق القانون، دون اسمك أو بيانات التواصل.</p>
<p>اشتراك App Store أو Google Play تديره Apple أو Google — ألغِه من إعدادات حسابك في المتجر؛ حذف الحساب لا يلغيه.</p></section></div>`,
  ),
);

write(
  '',
  page(
    'Support',
    `<div class="cols"><section lang="en"><h1>Support</h1><p>${BRAND_NAME_EN} helps families organise health information and reach verified doctors and nurses in Egypt. It is not an emergency service: in an emergency call <strong>123</strong>.</p>
<p>Contact: <a href="mailto:${esc(support)}">${esc(support)}</a></p></section>
<section lang="ar" dir="rtl"><h1>الدعم</h1><p>يساعد غير لي العائلات على تنظيم المعلومات الصحية والوصول إلى أطباء وتمريض موثَّقين في مصر. ليس خدمة طوارئ: في حالات الطوارئ اتصل بالرقم <strong>١٢٣</strong>.</p>
<p>للتواصل: <a href="mailto:${esc(support)}">${esc(support)}</a></p></section></div>`,
  ),
);

// Verified-link association files only with REAL values — never publish placeholders. The app ID
// must be the one the store build uses (APP_ID_BASE, same default as apps/mobile/app.config.ts).
// An empty variable (common in CI templates) means "not supplied", not an invalid value.
const team = process.env.APPLE_TEAM_ID?.trim() || undefined;
const certs = process.env.ANDROID_CERT_SHA256?.trim() || undefined;
const appId = process.env.APP_ID_BASE ?? 'com.aliagroup.dressmywound';
if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(appId)) throw new Error(`APP_ID_BASE "${appId}" is not a reverse-DNS identifier`);
if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error('APPLE_TEAM_ID must be the 10-character Team ID from the Apple Developer account');
const fingerprints = certs?.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
if (fingerprints?.some((c) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(c))) throw new Error('ANDROID_CERT_SHA256 must be SHA-256 fingerprints (AA:BB:…, 32 bytes) from Play Console → App integrity');
mkdirSync(join(out, '.well-known'), { recursive: true });
const template = (name: string) => JSON.parse(readFileSync(join(here, `well-known/${name}`), 'utf8').replaceAll('<APP_ID>', appId));
if (team) {
  const aasa = JSON.parse(JSON.stringify(template('apple-app-site-association.template.json')).replace('<APPLE_TEAM_ID>', team));
  writeFileSync(join(out, '.well-known/apple-app-site-association'), JSON.stringify(aasa, null, 2));
}
if (fingerprints) {
  const links = template('assetlinks.template.json');
  links[0].target.sha256_cert_fingerprints = fingerprints;
  writeFileSync(join(out, '.well-known/assetlinks.json'), JSON.stringify(links, null, 2));
}
console.log(`✓ site built in ${out}${team ? ' (+ apple-app-site-association)' : ''}${certs ? ' (+ assetlinks.json)' : ''}`);
