# Internal beta acceptance plan

**State on 2026-12-23: the beta has not started and is not declared ready.** Automated browser tests pass. A first
run on an Android 13 emulator passed the parts listed in section 6. **No physical phone and no iPhone simulator has been
used**, and no staging server is online.

## 1. Rules
- 5–20 company people for two weeks run the cases below. Visitors with the website link only look around. Invented patients only: no real name, phone, document or photo of a real wound.
- Three kinds of evidence, never mixed: **B** automated browser, **S** simulator or emulator, **D** physical phone.
  B does not prove S or D.
- A case passes on D only when a named person ran it on a named phone and saved a screenshot or recording in `evidence/`.

**Start only when all are true:** staging is online and `verify.sh` passes; the beta app is built with the staging address
and installs on one Android phone; section 3 has no failing B row; every tester has the test-data rule in writing.

**Stop at once if:** one person sees another's record; an order shows paid without verification; a consent that is off is
ignored; an emergency phrase gets an ordinary answer; or any real patient data is found on staging.

## 2. Accounts and switches (staging only)
- Accounts: `patient.demo@`, `doctor.demo@`, `nurse.demo@demo.ghayarly.test`, password in `secrets/demo_account_password`.
  Each tester also signs up a new account, in the app or on the link-only website. The administrator is the owner's own
  account; demo staff have a separate password that testers do not get ([ADR 0026](../adr/0026-link-only-test-site-and-single-owner.md)).
- Staging lets people in before they confirm their e-mail, so for the first part of case 1 rely on the API tests.
  From one office network only five sign-ins and five sign-ups a minute are accepted: start one after another, and wait a full minute after "too many attempts".
- Switch on for the beta: `care.clinic_booking`, `care.home_visit_booking` with one governorate, `commerce.checkout` with one
  delivery zone. In the evidence field write "STAGING TEST ONLY — not an approval".
- Keep off: AI wound assessment, diagnosis, similar cases, video consultations, research export, store subscriptions (until sandbox products exist).

## 3. Cases
B: ✓ passes in the automated browser run of 2026-12-23 (letters are the flow names in `e2e/tests`); "API" means the rule is proven by API tests only; — not covered.
S is the Android 13 emulator run in section 6 (part of a case where noted). D stays empty until somebody runs it on a phone. D-numbers refer to the [device test guide](DEVICE_TEST_GUIDE.md).

| # | Area | A tester does | Pass when | B | S | D |
|---|---|---|---|---|---|---|
| 1 | Account and verification | Sign up, open the code or link from the mail page, sign in, reset the password | Unverified accounts cannot enter; links work once | ✓ A (link: API) | | |
| 2 | Phone code | Enter a company phone, use the code | Code arrives, works once, never in logs | API | | |
| 3 | Patient, doctor, nurse | Sign in as each | Each sees only their own screens and data | ✓ A B C | patient and doctor ✓ | |
| 4 | Family access | Add a mother, a child, give a relative access, remove it | Access ends at once after removal | ✓ A (removal: API) | | |
| 5 | Clinic appointment | Request, doctor accepts, move, cancel | A request is never shown as confirmed; two people cannot hold one slot | ✓ I1 (move, race: API) | | |
| 6 | Nurse home visit | Request with address; nurse declines one and accepts one; start, complete, report a failed visit | Only served areas; full address after acceptance only; nobody assigned automatically | ✓ I2 (accept to complete: API) | | |
| 7 | TetraSol checkout | Order, pay in Paymob test mode, fail, cancel, refund | "Paid" only after server verification; stock always right | Preview only ✓ D; rules: API with a mock | cart and preview ✓ | |
| 8 | AI text | Ask in both languages, emergency phrase, report an answer | Emergency card before any model; no diagnosis | ✓ assistant flow, with the simulator | | |
| 9 | AI voice | Talk, interrupt, lock the phone | Stops cleanly; seconds counted | ✓ with the simulator | | |
| 10 | Lab document | Upload a PDF and a photo, check each row, delete | Nothing saved before confirmation; deletion removes the file | ✓ with the simulator | | |
| 11 | Wound photo and timeline | Take a photo, choose a photo, compare two | No healing claim; location data removed; no copy in the gallery | ✓ G1 (file upload, no camera) | | |
| 12 | Withdraw consent | Withdraw scanning, health data, AI | New use stops at once; the record stays readable to its owner | ✓ G3, EW6 | | |
| 13 | Plans | Open plans; later buy in the store sandbox | Price from the store; no payment link inside the app | API; plans screen ✓ | | |
| 14 | Console operations | Run a booking, an order, an incident, a suspension | Each role sees only its sections; every action in the audit log | ✓ E–E5, EO1–EO4, ES1–ES3 (acting on a live booking or order: API) | | |
| 15 | Finance | Compare the Finance Center with what was done | Test and invented money never counted as revenue | ✓ EF1–EF3 | | |
| 16 | Arabic | Whole app and console in Arabic | Right to left, natural wording, right dates and numbers | ✓ RTL flow, H4, EO3, ES2 | screens opened ✓ | |
| 17 | Accessibility | TalkBack or VoiceOver, largest text | Every control named; nothing cut off | ✓ automated rules at 320–390 px | text at 1.3× ✓, no TalkBack | |
| 18 | Weak internet | Airplane mode in the middle, slow network, server restart | Clear message; nothing sent twice; retry works | ✓ H1–H4, launch | offline start, server down ✓ | |
| 19 | Installation and look | Install, start, change light and dark, icon and name in both languages | Glass-heart icon, wordmark, no crash in 30 minutes | — | install, start, light, dark ✓ | |
| 20 | Delete account | Delete, then try to sign in | Refused; data removed as described | ✓ F | | |

**Phones:** one recent Android, one low-cost Android (3 GB RAM), one recent iPhone, one older supported iPhone.

## 4. Defects
| Level | Meaning | Beta |
|---|---|---|
| 1 | Wrong person's data, wrong medical or money state, ignored consent, crash on start | Stop until fixed |
| 2 | A listed case cannot be completed | Fix before the beta is accepted |
| 3 | Confusing, cosmetic, or has a workaround | List and plan |

**The beta is accepted when** every case passes on D on at least one Android phone and one iPhone, cases 1–7 and 16–18 pass
on all four phones, no level 1 or 2 defect is open, one backup was restored, and the owner signs the result.

## 5. Defects found and fixed while preparing the beta (2026-12-23)
| Found by | Defect | Fix |
|---|---|---|
| New booking test | The reason a request was refused was shown at the top of a scrolled page, so the button seemed to do nothing. Nine screens | Shown right above the button |
| New booking test | A refused address also cleared the chosen time | Time kept unless the slot itself is gone |
| New network test | After a lost connection the app told people to try again, though the server may have saved the request | New message asks them to check first; writes are never repeated automatically |
| New network test | No sign that the phone was offline; endless waiting on a dead connection | Offline banner; time limits |
| Screenshot review | The "test version" banner was cut off before the word "made up" | Shorter text |
| Repeated security audit | A sign-up could hold another person's phone number, whose owner would then sign in to the wrong account | Library upgraded, and the database refuses unproved numbers ([audit](DEPENDENCY_AUDIT.md)) |
| **First native run** (emulator) | After opening the app, a correct sign-in returned to the welcome screen. Everyone would have met it. Browser tests missed it because they opened the sign-in page directly | The session is read before entering; new test `flow-a-launch` starts from the first screen |
| First native run | On Android 13 to 15 the Back button closed the app instead of going back | Predictive back switched off (the Expo default); Back verified |
| First native run | The keyboard covered the lower fields of forms and sheets | Screens and sheets move above it |
| First native run | The last button of a screen or sheet was partly under Android's navigation buttons | Space added |
| First native run | The dots of a final ي were cut, also in the product name غير لي | Text gets the drawing room the font needs; design unchanged |
| Browser run after the fixes | After about 100 session checks from one internet address without a quiet minute, correct sign-ins returned to the welcome screen. An office or a mobile network shares one address | The limit no longer covers session checks; a failed check offers another try ([ADR 0016](../adr/0016-rate-limit-policy.md)) |
| First native run | White status bar icons on light screens | White only over the dark welcome picture |
| Runbook review | Real mail could not be switched on in the staging kit | Fixed; and a real mail service in trap mode is refused at start |

## 6. Results
| Date | Build | Phone and system | Tester | Cases passed | Defects | Evidence |
|---|---|---|---|---|---|---|
| 2026-12-23 | Preview, x86_64, debug-signed, against the staging kit running on the build machine (not online) | **Emulator (S)**: Android 13, 720×1560, software only | Automated by the build session | Install, first start, English to Arabic with reload, sign-in as the demo patient, Back, force-stop and reopen signed in, update over the old version, My Health, sheet with keyboard, product to checkout preview, dark mode, 1.3× text, doctor sign-in, first start offline, reopening while the server is down and trying again, sign-out. No app crash | The six above, fixed and run again | `evidence/2026-12-23-android13-emulator/` |
| — | — | **Physical phones (D)** | — | none yet | — | — |

**Known and open (level 3):** when the phone changes between light and dark while the app is open, Android's navigation bar keeps
the old colour until the app is started again.
**Not covered by the emulator run:** camera, microphone, push messages, TalkBack, store purchases, Android 14 to 16, speed (the
emulator is far slower than a phone), and anything on iPhone.
