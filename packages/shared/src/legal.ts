/**
 * Legal documents shown in the app AND published on the public support site (apps/site).
 * One source → the in-app text and the URL given to Apple / Google never diverge.
 *
 * STATUS: DRAFT — written to describe what this build actually does. NOT reviewed by counsel.
 * Items in [brackets] must be confirmed by Alia Group legal before submission. Bump
 * LEGAL_DOCUMENT_VERSION (and app.settings `consent.current_versions`) on every material change:
 * users are then asked to consent again.
 */
export const LEGAL_DOCUMENT_VERSION = '2026-10-draft';
export const LEGAL_DOCUMENT_STATUS = 'DRAFT_PENDING_LEGAL_REVIEW' as const;
export const LEGAL_DOC_IDS = ['privacy', 'terms', 'health-consent', 'medical-disclaimer', 'ai-assistant-consent', 'ai-voice-consent', 'ai-document-consent', 'ai-clinician-terms'] as const;
export type LegalDocId = (typeof LEGAL_DOC_IDS)[number];

type Section = { heading: string; paragraphs: string[] };
type LocalizedDoc = { title: string; summary: string; sections: Section[] };
export type LegalDocument = { id: LegalDocId; version: string; status: typeof LEGAL_DOCUMENT_STATUS; en: LocalizedDoc; ar: LocalizedDoc };

const CONTROLLER_EN = '[Legal entity name of Alia Group — to be confirmed], Arab Republic of Egypt';
const CONTROLLER_AR = '[الاسم القانوني لكيان Alia Group — يُؤكَّد لاحقاً]، جمهورية مصر العربية';
const CONTACT = '[privacy contact email — to be confirmed]';
const CONTACT_AR = '[البريد الإلكتروني لمسؤول الخصوصية — يُؤكَّد لاحقاً]';

export const LEGAL_DOCUMENTS: Record<LegalDocId, LegalDocument> = {
  privacy: {
    id: 'privacy',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'Privacy Policy',
      summary: 'What Dress My Wound collects, why, who can see it, how long we keep it, and how to delete it.',
      sections: [
        { heading: 'Who we are', paragraphs: [`Dress My Wound (غير لي) is operated by ${CONTROLLER_EN} ("we"). Contact: ${CONTACT}.`] },
        {
          heading: 'What we collect',
          paragraphs: [
            'Account: your name, email address and/or Egyptian mobile number, password (stored only as a secure hash) and optional two-step verification settings.',
            'Health information you choose to record: date of birth, sex, blood type, allergies, conditions, medications, past surgeries, governorate and city, and an emergency contact — for yourself and for family members you are authorised to manage.',
            'Clinicians (doctors and nurses): professional profile, availability and services. To check who they are: licence and qualification details, pictures of the ID card, licence and certificates, and a picture of the person holding the card. Only they and our reviewers can open these pictures.',
            'Store: items in your TetraSol cart. Product payments are not processed in this version.',
            'Subscriptions (where offered): paid plans are bought and paid through the Apple App Store or Google Play — we never receive your card details. We receive the store’s transaction identifiers, the plan and its status (active, renewed, cancelled, refunded) to unlock your plan.',
            'AI health assistant (only if you turn it on, with separate consent): what you type, and a profile summary only when you choose to share it, is sent to an AI provider acting on our behalf to produce the answer. Conversations are visible only to you and are deleted with your account; usage counts and costs are kept without their content. [Provider names and processing locations — to be confirmed by legal.]',
            'Profile photo and reviews (both optional): a photo you add, and the stars and words you write after a finished visit. Other signed-in people see your review with your first name only, and a verified clinician’s photo. You can remove both at any time.',
            'Technical: sign-in sessions (device type and IP address, to protect your account) and anonymous app error reports that contain no account identifier.',
          ],
        },
        {
          heading: 'Why we use it',
          paragraphs: [
            'To provide the service you ask for: your medical timeline, family profiles, finding verified clinicians and the TetraSol store.',
            'Health information is processed only with your explicit consent, which you can withdraw at any time in Privacy & consent. Withdrawing stops new health records from being added.',
            'To keep the platform safe: verifying clinicians, preventing fraud and abuse, and keeping an audit log of access to sensitive data.',
            'We do not sell your data, and we do not track you across other companies’ apps or websites. The app shows labelled ads for clinicians, products and its own screens. They are the same for everyone: we do not use your data to choose them.',
          ],
        },
        {
          heading: 'Who can see it',
          paragraphs: [
            'Only you and the people you explicitly authorise (for example a family member who manages your profile). Clinicians see a patient’s record only within an active care relationship you start.',
            'Patients see that a clinician’s credentials were verified — never licence numbers.',
            'Infrastructure providers that host and operate the service for us, under contract and only on our instructions: [hosting provider and region — to be confirmed]; SMS/email delivery providers [to be confirmed].',
          ],
        },
        {
          heading: 'How long we keep it',
          paragraphs: [
            'Until you delete it or delete your account. When you delete your account we immediately delete your sign-in credentials and sessions and your own health records, and anonymise your account.',
            'Doctors and nurses: pictures of the ID card and the picture with it are deleted 30 days after approval, and all pictures of an application left unfinished after 90 days. [Periods — to be confirmed by legal.]',
            'We keep only what the law requires: financial records of completed clinician payouts, the records of store subscription transactions we received from Apple or Google (transaction identifiers, plan, status and dates — never card details), the security audit log and the history of consents you gave. These are retained for [retention period — to be confirmed by legal], are no longer linked to your name or contact details, and are not used for any other purpose.',
          ],
        },
        {
          heading: 'Your rights',
          paragraphs: [
            'You can view and correct your information in the app, withdraw consent, and delete your account in the app (Me → Privacy & consent → Delete account) or by contacting us.',
            'Under Egypt’s Personal Data Protection Law No. 151 of 2020 you may also contact us to exercise your rights, and complain to the competent authority.',
          ],
        },
        { heading: 'Children', paragraphs: ['Accounts are for adults (18+). A parent or legal guardian may create and manage a profile for a child; the guardian is responsible for that profile.'] },
        { heading: 'Security', paragraphs: ['Data is encrypted in transit, access is enforced by the database itself (row-level security), sensitive actions are logged, and staff with elevated access must use two-step verification.'] },
        { heading: 'Changes', paragraphs: ['If we change this policy materially, the app will ask you to review and accept the new version.'] },
      ],
    },
    ar: {
      title: 'سياسة الخصوصية',
      summary: 'ما الذي يجمعه غير لي، ولماذا، ومن يمكنه رؤيته، ومدة الاحتفاظ به، وكيف تحذفه.',
      sections: [
        { heading: 'من نحن', paragraphs: [`يُشغِّل تطبيق غير لي (Dress My Wound) ${CONTROLLER_AR} ("نحن"). للتواصل: ${CONTACT_AR}.`] },
        {
          heading: 'ما الذي نجمعه',
          paragraphs: [
            'الحساب: اسمك، بريدك الإلكتروني و/أو رقم هاتفك المصري، وكلمة المرور (تُحفَظ بصيغة مُشفّرة غير قابلة للاسترجاع فقط)، وإعدادات التحقق بخطوتين الاختيارية.',
            'المعلومات الصحية التي تختار تسجيلها: تاريخ الميلاد، الجنس، فصيلة الدم، الحساسية، الأمراض، الأدوية، العمليات السابقة، المحافظة والمدينة، وجهة اتصال للطوارئ — لك ولأفراد العائلة المُصرَّح لك بإدارة ملفاتهم.',
            'مقدمو الرعاية (الأطباء والتمريض): الملف المهني والمواعيد والخدمات. وللتأكد من الشخصية: بيانات الترخيص والمؤهلات، وصور البطاقة والترخيص والشهادات، وصورة شخصية مع البطاقة. لا يفتح هذه الصور إلا صاحبها ومن يراجع الطلبات لدينا.',
            'المتجر: المنتجات في سلة TetraSol. لا تتم معالجة أي مدفوعات للمنتجات في هذا الإصدار.',
            'الاشتراكات (عند توفرها): تُشترى الباقات المدفوعة وتُدفع عبر App Store من Apple أو Google Play، ولا نتلقى بيانات بطاقتك أبداً. نتلقى معرّفات المعاملة من المتجر والباقة وحالتها (نشطة، مُجدَّدة، مُلغاة، مُستردَّة) لتفعيل باقتك.',
            'المساعد الصحي الذكي (فقط إذا فعّلته وبموافقة منفصلة): يُرسَل ما تكتبه، وملخص الملف فقط عندما تختار مشاركته، إلى مزوّد ذكاء اصطناعي يعمل نيابةً عنا لإنتاج الإجابة. المحادثات مرئية لك وحدك وتُحذف مع حسابك، وتُحفظ أعداد الاستخدام والتكاليف دون محتواها. [أسماء المزوّدين ومواقع المعالجة — يحددها الفريق القانوني.]',
            'صورة الحساب والآراء (اختيارية): صورة تضيفها، والنجوم والكلام الذي تكتبه بعد زيارة مكتملة. يرى المستخدمون المسجّلون رأيك باسمك الأول فقط، ويرون صورة مقدّم الرعاية الموثَّق. ويمكنك حذفهما في أي وقت.',
            'بيانات تقنية: جلسات تسجيل الدخول (نوع الجهاز وعنوان IP لحماية حسابك) وتقارير أعطال مجهولة لا تحتوي على أي معرّف للحساب.',
          ],
        },
        {
          heading: 'لماذا نستخدمها',
          paragraphs: [
            'لتقديم الخدمة التي تطلبها: سجلك الطبي، ملفات العائلة، الوصول إلى مقدمي رعاية موثَّقين، ومتجر TetraSol.',
            'لا تتم معالجة المعلومات الصحية إلا بموافقتك الصريحة، ويمكنك سحبها في أي وقت من "الخصوصية والموافقات". سحب الموافقة يوقف إضافة سجلات صحية جديدة.',
            'للحفاظ على أمان المنصة: التحقق من مقدمي الرعاية، ومنع الاحتيال وإساءة الاستخدام، والاحتفاظ بسجل تدقيق للوصول إلى البيانات الحساسة.',
            'لا نبيع بياناتك، ولا نتتبعك عبر تطبيقات أو مواقع الشركات الأخرى. تظهر في التطبيق إعلانات عن مقدمي رعاية ومنتجات وشاشات في التطبيق نفسه، ومكتوب عليها «إعلان». وهي واحدة للجميع: لا نستخدم بياناتك لاختيارها.',
          ],
        },
        {
          heading: 'من يمكنه رؤيتها',
          paragraphs: [
            'أنت فقط ومن تُصرِّح لهم صراحةً (مثل فرد من العائلة يدير ملفك). لا يرى مقدم الرعاية سجل المريض إلا ضمن علاقة رعاية فعّالة تبدأها أنت.',
            'يرى المرضى أن بيانات اعتماد مقدم الرعاية تم التحقق منها — ولا يرون أرقام التراخيص أبداً.',
            'مزودو البنية التحتية الذين يستضيفون الخدمة ويشغّلونها لصالحنا بموجب عقود وبناءً على تعليماتنا فقط: [مزود الاستضافة والمنطقة — يُؤكَّد لاحقاً]؛ مزودو الرسائل النصية والبريد [يُؤكَّد لاحقاً].',
          ],
        },
        {
          heading: 'مدة الاحتفاظ',
          paragraphs: [
            'حتى تحذفها أو تحذف حسابك. عند حذف الحساب نحذف فوراً بيانات الدخول والجلسات وسجلاتك الصحية الخاصة، ونجعل الحساب مجهول الهوية.',
            'الأطباء والتمريض: تُحذف صور البطاقة والصورة الشخصية معها بعد ٣٠ يوماً من الموافقة، وتُحذف كل صور الطلب الذي لم يكتمل بعد ٩٠ يوماً. [المدد — يؤكدها الفريق القانوني.]',
            'نحتفظ فقط بما يُلزِمنا به القانون: السجلات المالية لمستحقات مقدمي الرعاية المدفوعة، وسجلات معاملات الاشتراك التي تلقيناها من Apple أو Google (معرّفات المعاملة والباقة والحالة والتواريخ — دون بيانات البطاقة أبداً)، وسجل التدقيق الأمني، وسجل الموافقات التي منحتها، وذلك لمدة [مدة الاحتفاظ — يحددها الفريق القانوني]، دون ربطها باسمك أو بيانات التواصل، ولا تُستخدم لأي غرض آخر.',
          ],
        },
        {
          heading: 'حقوقك',
          paragraphs: [
            'يمكنك عرض بياناتك وتصحيحها داخل التطبيق، وسحب موافقتك، وحذف حسابك من داخل التطبيق (أنا ← الخصوصية والموافقات ← حذف الحساب) أو بالتواصل معنا.',
            'وفقاً لقانون حماية البيانات الشخصية المصري رقم ١٥١ لسنة ٢٠٢٠ يمكنك أيضاً التواصل معنا لممارسة حقوقك، والتقدم بشكوى إلى الجهة المختصة.',
          ],
        },
        { heading: 'الأطفال', paragraphs: ['الحسابات مخصصة للبالغين (١٨ عاماً فأكثر). يمكن للوالد أو الولي القانوني إنشاء ملف لطفل وإدارته، ويكون مسؤولاً عن هذا الملف.'] },
        { heading: 'الأمان', paragraphs: ['البيانات مُشفّرة أثناء النقل، والوصول إليها تفرضه قاعدة البيانات نفسها (أمان على مستوى الصفوف)، وتُسجَّل الإجراءات الحساسة، ويجب على الموظفين ذوي الصلاحيات العليا استخدام التحقق بخطوتين.'] },
        { heading: 'التعديلات', paragraphs: ['إذا عدّلنا هذه السياسة تعديلاً جوهرياً سيطلب منك التطبيق مراجعة النسخة الجديدة والموافقة عليها.'] },
      ],
    },
  },
  terms: {
    id: 'terms',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'Terms of Use',
      summary: 'The rules for using Dress My Wound.',
      sections: [
        { heading: 'The service', paragraphs: [`Dress My Wound helps you organise health information for yourself and your family, find verified doctors and nurses, and browse TetraSol products. It is operated by ${CONTROLLER_EN}.`] },
        { heading: 'Not an emergency or diagnostic service', paragraphs: ['The app does not provide emergency care, diagnosis or treatment decisions. In an emergency in Egypt call 123 (ambulance). Always follow the advice of a qualified clinician.'] },
        { heading: 'Your account', paragraphs: ['You must be 18 or older, give accurate information, keep your password private, and only manage another person’s profile when you have their consent or legal authority.'] },
        { heading: 'Clinicians', paragraphs: ['Doctors and nurses must hold valid Egyptian licences, submit truthful credentials and keep them current. Verification by us is not a guarantee of clinical outcomes; each clinician remains professionally responsible for their care.'] },
        { heading: 'Store', paragraphs: ['The store lists TetraSol products only. Prices are shown in Egyptian pounds. Ordering and payment are not available in this version; any future purchase terms will be shown before you pay.'] },
        {
          heading: 'Paid plans',
          paragraphs: [
            'Where paid plans are offered in the app, they are auto-renewing subscriptions sold and billed by the Apple App Store or Google Play at the price the store shows before you confirm. Payment is charged to your store account.',
            'A subscription renews automatically for the same period unless you cancel it in your App Store or Google Play account settings at least 24 hours before the current period ends. Deleting your Dress My Wound account does not cancel a store subscription.',
            'Refunds are handled by Apple or Google under their policies. A plan includes the app features it lists and, where a benefit is marked as a real-world benefit, that benefit on eligible services (for example reduced platform fees or priority matching). The clinical services and TetraSol products themselves are paid separately when they become available. A plan never changes clinical advice or the order in which urgent needs are handled.',
          ],
        },
        { heading: 'Acceptable use', paragraphs: ['Do not misuse the service, attempt to access data that is not yours, or upload unlawful content. We may suspend accounts that put others at risk.'] },
        { heading: 'Ending your account', paragraphs: ['You can delete your account at any time in the app. See the Privacy Policy for what is deleted and what the law requires us to keep.'] },
        { heading: 'Governing law', paragraphs: ['These terms are governed by the laws of the Arab Republic of Egypt. [Dispute resolution clause — to be confirmed by legal.]'] },
      ],
    },
    ar: {
      title: 'شروط الاستخدام',
      summary: 'قواعد استخدام غير لي.',
      sections: [
        { heading: 'الخدمة', paragraphs: [`يساعدك غير لي على تنظيم المعلومات الصحية لك ولعائلتك، والوصول إلى أطباء وتمريض موثَّقين، وتصفح منتجات TetraSol. يُشغِّله ${CONTROLLER_AR}.`] },
        { heading: 'ليس خدمة طوارئ أو تشخيص', paragraphs: ['لا يقدم التطبيق رعاية طارئة أو تشخيصاً أو قرارات علاجية. في حالات الطوارئ داخل مصر اتصل بالرقم ١٢٣ (الإسعاف). اتبع دائماً إرشادات مقدم رعاية مؤهل.'] },
        { heading: 'حسابك', paragraphs: ['يجب أن يكون عمرك ١٨ عاماً أو أكثر، وأن تقدم معلومات صحيحة، وأن تحافظ على سرية كلمة المرور، وألا تدير ملف شخص آخر إلا بموافقته أو بسلطة قانونية.'] },
        { heading: 'مقدمو الرعاية', paragraphs: ['يجب أن يحمل الأطباء والتمريض تراخيص مصرية سارية، وأن يقدموا بيانات اعتماد صحيحة ومحدَّثة. التحقق الذي نجريه لا يضمن النتائج العلاجية، ويظل كل مقدم رعاية مسؤولاً مهنياً عن رعايته.'] },
        { heading: 'المتجر', paragraphs: ['يعرض المتجر منتجات TetraSol فقط، والأسعار بالجنيه المصري. الطلب والدفع غير متاحين في هذا الإصدار، وستُعرض أي شروط شراء مستقبلية قبل الدفع.'] },
        {
          heading: 'الباقات المدفوعة',
          paragraphs: [
            'عند توفر الباقات المدفوعة في التطبيق، تكون اشتراكات تتجدد تلقائياً يبيعها ويحصّل قيمتها App Store من Apple أو Google Play بالسعر الذي يعرضه المتجر قبل تأكيدك، ويُخصم المبلغ من حسابك في المتجر.',
            'يتجدد الاشتراك تلقائياً للمدة نفسها ما لم تُلغِه من إعدادات حسابك في App Store أو Google Play قبل انتهاء المدة الحالية بـ ٢٤ ساعة على الأقل. حذف حسابك في غير لي لا يُلغي الاشتراك في المتجر.',
            'تتولى Apple أو Google طلبات الاسترداد وفق سياساتهما. تشمل الباقة ميزات التطبيق المذكورة فيها، وعندما تُوصف ميزة بأنها ميزة على خدمات فعلية فهي تنطبق على الخدمات المؤهلة (مثل رسوم منصة مخفّضة أو أولوية في المطابقة). تُدفع الخدمات العلاجية ومنتجات TetraSol نفسها بشكل منفصل عند توفرها. لا تغيّر الباقة أي نصيحة طبية ولا ترتيب التعامل مع الحالات العاجلة.',
          ],
        },
        { heading: 'الاستخدام المقبول', paragraphs: ['لا تُسئ استخدام الخدمة، ولا تحاول الوصول إلى بيانات لا تخصك، ولا ترفع محتوى غير قانوني. يجوز لنا إيقاف الحسابات التي تعرّض الآخرين للخطر.'] },
        { heading: 'إنهاء الحساب', paragraphs: ['يمكنك حذف حسابك في أي وقت من داخل التطبيق. راجع سياسة الخصوصية لمعرفة ما يُحذف وما يُلزمنا القانون بالاحتفاظ به.'] },
        { heading: 'القانون الحاكم', paragraphs: ['تخضع هذه الشروط لقوانين جمهورية مصر العربية. [بند تسوية النزاعات — يحدده الفريق القانوني.]'] },
      ],
    },
  },
  'health-consent': {
    id: 'health-consent',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'Consent to process health information',
      summary: 'Health information is sensitive personal data. We store it only with your explicit permission.',
      sections: [
        {
          heading: 'What you agree to',
          paragraphs: [
            'I allow Dress My Wound to store and use the health information I enter (and that I enter for family members I am authorised to manage) to show my medical timeline and to share it only with people and clinicians I choose.',
            'I understand this is optional, that I can withdraw this consent at any time in Privacy & consent, and that withdrawing stops new health records from being stored. I can delete existing records by deleting my account.',
          ],
        },
      ],
    },
    ar: {
      title: 'الموافقة على معالجة المعلومات الصحية',
      summary: 'المعلومات الصحية بيانات شخصية حساسة، ولا نحفظها إلا بإذنك الصريح.',
      sections: [
        {
          heading: 'ما الذي توافق عليه',
          paragraphs: [
            'أسمح لتطبيق غير لي بحفظ واستخدام المعلومات الصحية التي أُدخلها (والتي أُدخلها لأفراد العائلة المُصرَّح لي بإدارة ملفاتهم) لعرض سجلي الطبي، ومشاركتها فقط مع من أختارهم من أشخاص ومقدمي رعاية.',
            'أفهم أن هذه الموافقة اختيارية، وأنه يمكنني سحبها في أي وقت من "الخصوصية والموافقات"، وأن سحبها يوقف حفظ سجلات صحية جديدة، وأنه يمكنني حذف السجلات الحالية بحذف حسابي.',
          ],
        },
      ],
    },
  },
  'ai-assistant-consent': {
    id: 'ai-assistant-consent',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'Using the AI health assistant',
      summary: 'What happens to what you type when you use the assistant.',
      sections: [
        {
          heading: 'What the assistant is — and is not',
          paragraphs: [
            'The assistant gives general health information in plain language. It does not diagnose, prescribe or replace a doctor, nurse or pharmacist, and it cannot handle emergencies. In an emergency in Egypt call 123 (ambulance).',
            'Answers are generated by an AI model and can be wrong or incomplete. Check anything important with a qualified clinician.',
          ],
        },
        {
          heading: 'What you agree to',
          paragraphs: [
            'I allow Dress My Wound to send what I type to the assistant — and, only if I choose it for a conversation, a summary of a profile I manage (age, sex, recorded allergies, conditions and medications) — to an AI provider that processes it on Dress My Wound’s behalf to produce the answer. [Provider names, processing locations and the providers’ retention terms — to be confirmed by legal before launch.]',
            'When I ask for a summary of my readings, Dress My Wound sends the provider only figures the app calculated from readings and lab results I confirmed (for example the latest value, an average, or whether a value is within the range printed on the report) — not my notes, my name or my contact details. The summary is checked against those figures before it is shown, is labelled as AI-generated and is not a medical assessment.',
            'My conversations are visible only to me; staff cannot read them. Usage counts and costs are recorded without their content. Deleting my account deletes my conversations.',
            'This consent is optional and separate from storing my health records. I can withdraw it at any time in Privacy & consent; the assistant then stops sending anything.',
          ],
        },
      ],
    },
    ar: {
      title: 'استخدام المساعد الصحي الذكي',
      summary: 'ماذا يحدث لما تكتبه عند استخدام المساعد.',
      sections: [
        {
          heading: 'ما هو المساعد وما ليس هو',
          paragraphs: [
            'يقدّم المساعد معلومات صحية عامة بلغة بسيطة. لا يشخّص ولا يصف علاجاً ولا يحل محل الطبيب أو التمريض أو الصيدلي، ولا يتعامل مع الطوارئ. في حالات الطوارئ داخل مصر اتصل بالرقم ١٢٣ (الإسعاف).',
            'تُولَّد الإجابات بنموذج ذكاء اصطناعي وقد تكون خاطئة أو ناقصة. راجع أي أمر مهم مع مقدم رعاية مؤهل.',
          ],
        },
        {
          heading: 'ما الذي توافق عليه',
          paragraphs: [
            'أسمح لتطبيق غير لي بإرسال ما أكتبه للمساعد — وإذا اخترت ذلك في محادثة ما، ملخص ملف أديره (العمر والجنس والحساسية والأمراض والأدوية المسجلة) — إلى مزوّد ذكاء اصطناعي يعالجه نيابةً عن غير لي لإنتاج الإجابة. [أسماء المزوّدين ومواقع المعالجة وشروط احتفاظهم بالبيانات — يحددها الفريق القانوني قبل الإطلاق.]',
            'عندما أطلب ملخصًا لقراءاتي، يرسل غير لي إلى المزوّد فقط أرقامًا حسبها التطبيق من القراءات ونتائج التحاليل التي أكّدتها (مثل آخر قيمة، أو المتوسط، أو هل القيمة ضمن المعدل المطبوع في التقرير) — وليس ملاحظاتي أو اسمي أو بيانات التواصل. يُراجَع الملخص مقابل تلك الأرقام قبل عرضه، ويُوسَم بأنه من الذكاء الاصطناعي، وليس تقييمًا طبيًا.',
            'محادثاتي مرئية لي وحدي ولا يستطيع الموظفون قراءتها. تُسجَّل أعداد الاستخدام والتكاليف دون محتواها. حذف حسابي يحذف محادثاتي.',
            'هذه الموافقة اختيارية ومنفصلة عن حفظ سجلاتي الصحية، ويمكنني سحبها في أي وقت من "الخصوصية والموافقات"، فيتوقف المساعد عن إرسال أي شيء.',
          ],
        },
      ],
    },
  },
  'ai-voice-consent': {
    id: 'ai-voice-consent',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'Talking to the assistant by voice',
      summary: 'What happens to your voice when you speak with the assistant.',
      sections: [
        {
          heading: 'How voice works',
          paragraphs: [
            'While a voice conversation is open, your microphone audio is streamed to Dress My Wound’s server, which passes it to an AI provider that turns it into text and speaks the answer back. The app never sends your voice directly to the provider.',
            'Dress My Wound keeps only the written transcript of the conversation (in your conversation history, visible only to you). The audio itself is not recorded or stored by Dress My Wound. [The providers’ own retention of audio — to be confirmed by legal before launch.]',
            'Each sentence you say is checked for signs of an emergency before the assistant may answer. If one is found, the conversation stops and you are shown how to call 123. Speech recognition can make mistakes, especially with background noise: in an emergency, call 123 yourself.',
          ],
        },
        {
          heading: 'What you agree to',
          paragraphs: [
            'I allow Dress My Wound to stream my voice to an AI provider that processes it on Dress My Wound’s behalf, only while I have a voice conversation open. [Provider names and processing locations — to be confirmed by legal before launch.]',
            'Voice time counts against my plan’s weekly voice minutes; the remaining time is shown during the conversation.',
            'This consent is optional, separate from typing to the assistant and from storing my health records. I can withdraw it at any time in Privacy & consent; voice then stops immediately.',
          ],
        },
      ],
    },
    ar: {
      title: 'التحدث مع المساعد بالصوت',
      summary: 'ماذا يحدث لصوتك عند التحدث مع المساعد.',
      sections: [
        {
          heading: 'كيف تعمل المحادثة الصوتية',
          paragraphs: [
            'أثناء فتح محادثة صوتية، يُرسَل صوت الميكروفون إلى خادم غير لي، الذي يمرّره إلى مزوّد ذكاء اصطناعي يحوّله إلى نص ثم ينطق الإجابة. لا يرسل التطبيق صوتك مباشرةً إلى المزوّد.',
            'يحتفظ غير لي بالنص المكتوب للمحادثة فقط (في سجل محادثاتك، مرئي لك وحدك). لا يسجّل غير لي الصوت نفسه ولا يحفظه. [مدة احتفاظ المزوّدين بالصوت — يحددها الفريق القانوني قبل الإطلاق.]',
            'تُفحَص كل جملة تقولها بحثاً عن علامات طوارئ قبل أن يُسمح للمساعد بالرد. إذا وُجدت، تتوقف المحادثة ويظهر لك كيف تتصل بالرقم ١٢٣. قد يخطئ التعرف على الكلام، خاصةً مع الضوضاء: في حالات الطوارئ اتصل بالرقم ١٢٣ بنفسك.',
          ],
        },
        {
          heading: 'ما الذي توافق عليه',
          paragraphs: [
            'أسمح لتطبيق غير لي بإرسال صوتي إلى مزوّد ذكاء اصطناعي يعالجه نيابةً عن غير لي، فقط أثناء فتح محادثة صوتية. [أسماء المزوّدين ومواقع المعالجة — يحددها الفريق القانوني قبل الإطلاق.]',
            'يُحتسب وقت المحادثة الصوتية من دقائق الصوت الأسبوعية في باقتي، ويظهر الوقت المتبقي أثناء المحادثة.',
            'هذه الموافقة اختيارية ومنفصلة عن الكتابة للمساعد وعن حفظ سجلاتي الصحية، ويمكنني سحبها في أي وقت من "الخصوصية والموافقات"، فتتوقف المحادثة الصوتية فوراً.',
          ],
        },
      ],
    },
  },
  'ai-document-consent': {
    id: 'ai-document-consent',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'Reading lab reports with AI',
      summary: 'What happens when you ask the app to read the results of a report you uploaded.',
      sections: [
        {
          heading: 'What it does — and does not do',
          paragraphs: [
            'When you choose “Read the results”, the report you uploaded is sent to an AI provider that copies the results table (test, value, unit, normal range) into the app. It does not interpret your results, diagnose or suggest treatment.',
            'Whether a value is outside the range is worked out by the app from the normal range printed on your own report — not by the AI.',
            'AI can misread a report. Nothing is added to your health record until you check each result against the report and confirm or correct it. Always discuss results with your doctor.',
          ],
        },
        {
          heading: 'What you agree to',
          paragraphs: [
            'I allow Dress My Wound to send a document I choose to an AI provider that processes it on Dress My Wound’s behalf, only to read its results. [Provider names, processing locations and the providers’ retention terms — to be confirmed by legal before launch.]',
            'The document stays in my records (visible to me and the people I authorise) until I delete it. Each reading counts against my plan’s weekly analyses.',
            'This consent is optional and separate from storing my health records and from the assistant. I can withdraw it at any time in Privacy & consent.',
          ],
        },
      ],
    },
    ar: {
      title: 'قراءة التحاليل بالذكاء الاصطناعي',
      summary: 'ماذا يحدث عندما تطلب من التطبيق قراءة نتائج تقرير رفعته.',
      sections: [
        {
          heading: 'ما الذي يفعله وما لا يفعله',
          paragraphs: [
            'عند اختيار «قراءة النتائج»، يُرسَل التقرير الذي رفعته إلى مزوّد ذكاء اصطناعي ينسخ جدول النتائج (اسم التحليل والقيمة والوحدة والمعدل الطبيعي) إلى التطبيق. لا يفسّر نتائجك ولا يشخّص ولا يقترح علاجاً.',
            'يحدد التطبيق ما إذا كانت القيمة خارج المعدل بناءً على المعدل الطبيعي المطبوع في تقريرك نفسه — وليس الذكاء الاصطناعي.',
            'قد يخطئ الذكاء الاصطناعي في قراءة التقرير. لا يُضاف أي شيء إلى سجلك الصحي حتى تراجع كل نتيجة مع التقرير وتؤكدها أو تصححها. ناقش نتائجك دائماً مع طبيبك.',
          ],
        },
        {
          heading: 'ما الذي توافق عليه',
          paragraphs: [
            'أسمح لتطبيق غير لي بإرسال مستند أختاره إلى مزوّد ذكاء اصطناعي يعالجه نيابةً عن غير لي، فقط لقراءة نتائجه. [أسماء المزوّدين ومواقع المعالجة وشروط احتفاظهم بالبيانات — يحددها الفريق القانوني قبل الإطلاق.]',
            'يبقى المستند في سجلاتي (مرئياً لي ولمن أفوّضهم) حتى أحذفه. تُحتسب كل قراءة من التحليلات الأسبوعية في باقتي.',
            'هذه الموافقة اختيارية ومنفصلة عن حفظ سجلاتي الصحية وعن المساعد، ويمكنني سحبها في أي وقت من "الخصوصية والموافقات".',
          ],
        },
      ],
    },
  },
  'medical-disclaimer': {
    id: 'medical-disclaimer',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'Medical disclaimer',
      summary: 'Dress My Wound organises information and connects you with clinicians. It does not diagnose or treat.',
      sections: [
        {
          heading: 'Please read',
          paragraphs: [
            'Information in the app is entered by you or your family and is marked as self-reported. It is not a diagnosis.',
            'The app does not provide automated diagnosis or treatment advice. Any such feature will only be offered after the required clinical validation and regulatory approval.',
            'In an emergency, call 123 (ambulance, Egypt) or go to the nearest emergency department.',
          ],
        },
      ],
    },
    ar: {
      title: 'إخلاء المسؤولية الطبية',
      summary: 'ينظّم غير لي المعلومات ويوصلك بمقدمي الرعاية، ولا يقدم تشخيصاً أو علاجاً.',
      sections: [
        {
          heading: 'يُرجى القراءة',
          paragraphs: [
            'المعلومات في التطبيق يُدخلها المستخدم أو عائلته، وتُعلَّم بأنها مُبلَّغ عنها ذاتياً، وليست تشخيصاً.',
            'لا يقدم التطبيق تشخيصاً آلياً أو نصائح علاجية. لن تُتاح أي ميزة من هذا النوع إلا بعد التحقق السريري اللازم والحصول على الموافقات التنظيمية المطلوبة.',
            'في حالات الطوارئ اتصل بالرقم ١٢٣ (الإسعاف في مصر) أو توجّه إلى أقرب قسم طوارئ.',
          ],
        },
      ],
    },
  },
  'ai-clinician-terms': {
    id: 'ai-clinician-terms',
    version: LEGAL_DOCUMENT_VERSION,
    status: LEGAL_DOCUMENT_STATUS,
    en: {
      title: 'AI documentation assistant — terms for clinicians',
      summary: 'Your responsibilities when you use AI to draft clinical notes.',
      sections: [
        {
          heading: 'What the assistant does',
          paragraphs: [
            'It organises the notes you write into a draft for your role (visit note; nursing or wound-care note; patient instructions). It is told not to add findings, diagnoses, medicines, doses, tests or orders, and the app rejects drafts that contain a dose or an order you did not write.',
            'It only works on a record the patient shared with you and allowed AI for, while that share lasts.',
          ],
        },
        {
          heading: 'What you agree to',
          paragraphs: [
            'Every draft is a draft. I will read, correct and complete it before signing; once I sign it, the note is mine and the patient can see it. I remain responsible for its content and for all clinical decisions.',
            'Nursing notes stay within nursing scope; orders and prescriptions come from the treating physician.',
            'My notes and the shared context are sent to an AI provider that processes them on Dress My Wound’s behalf. [Provider names, processing locations and retention terms — to be confirmed by legal before launch.]',
          ],
        },
      ],
    },
    ar: {
      title: 'مساعد التوثيق بالذكاء الاصطناعي — شروط مقدّمي الرعاية',
      summary: 'مسؤولياتك عند استخدام الذكاء الاصطناعي لصياغة الملاحظات السريرية.',
      sections: [
        {
          heading: 'ما الذي يفعله المساعد',
          paragraphs: [
            'ينظّم الملاحظات التي تكتبها في مسودة تناسب دورك (ملاحظة زيارة؛ ملاحظة تمريض أو عناية بالجرح؛ تعليمات للمريض). وهو مُوجَّه بألا يضيف نتائج أو تشخيصات أو أدوية أو جرعات أو فحوصات أو أوامر، ويرفض التطبيق أي مسودة تحتوي على جرعة أو أمر لم تكتبه.',
            'يعمل فقط على سجل شاركه المريض معك وسمح فيه باستخدام الذكاء الاصطناعي، وطوال مدة المشاركة فقط.',
          ],
        },
        {
          heading: 'ما الذي توافق عليه',
          paragraphs: [
            'كل مسودة هي مسودة. سأقرؤها وأصححها وأكملها قبل التوقيع؛ وبعد توقيعي تصبح الملاحظة ملاحظتي ويستطيع المريض رؤيتها. أتحمل مسؤولية محتواها وكل القرارات السريرية.',
            'تبقى ملاحظات التمريض ضمن نطاق التمريض؛ أما الأوامر والوصفات فمن الطبيب المعالج.',
            'تُرسَل ملاحظاتي والسياق المُشارَك إلى مزوّد ذكاء اصطناعي يعالجها نيابةً عن غير لي. [أسماء المزوّدين ومواقع المعالجة وشروط الاحتفاظ — يحددها الفريق القانوني قبل الإطلاق.]',
          ],
        },
      ],
    },
  },
};
