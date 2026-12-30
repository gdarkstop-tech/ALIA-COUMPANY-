# ADR 0031 — Who may work as a doctor or a nurse

- Status: accepted (2026-12-30). Asked for by the owner: no patient or nurse may become a doctor, no doctor a nurse; a code from
  the hospital or from us comes first, then the certificates, a look for made-up papers, and the owner's approval.
- Code: migration `0038_clinician_admission.sql`; `apps/api/src/modules/admission/`; `packages/shared/src/admission.ts`;
  app `onboarding/code`, `clinician/{verification,add-credential,selfie}`; console `/invites`, `/verification/[userId]`.
- Tests: `apps/api/test/admission.test.ts`, `e2e/tests/flow-k-joining.spec.ts`, `flow-e-admin.spec.ts`.

## Context
Before this decision anyone could choose "doctor" at sign-up. Patients could not see such an account until its papers were
approved, but it already had the role, and the papers were typed text without a picture.

What others do (looked up on 2026-12-25 on their public pages): Vezeeta asks doctors for an agreement and their permits and
certificates; Doctolib checks identity and the professional register; Zocdoc and Practo check the licence. All of them review by hand
before a profile works. Vezeeta, Practo and Doctolib also have a separate app for doctors. That is for convenience: a patient can
install it too. The review is what keeps people out.

## Decision
Four gates, one after the other. The first three narrow down who asks; only the fourth lets anyone in.

1. **A code.** Eight letters and digits from a cryptographic random source, made by the owner for a hospital or a person, for one profession,
   with an end date and a number of uses. Only a keyed hash (HMAC) is stored; the code is shown once. Wrong codes are limited (10 in
   15 minutes per account) and written to the audit log. A code approves nobody.
   *Why not a code that changes every three minutes:* the hospital would need a device or a connection to read it at that moment, and it
   proves no more. One use and an end date stop a code from travelling.
2. **The papers.** ID card (both sides), licence, and the degree for doctors, each with a picture; a picture of the person
   holding the card and a number we show them, valid for 15 minutes; a statement that the papers are theirs. Sent papers are locked.
3. **Checks that advise.** Same picture or number in another account, AI marks and editing programs named in the file, dates, the structure of
   the national ID number, age against experience, picture size. A second look by an AI model is built and **off** (below).
   None of them approves or refuses, and the page says that they prove nothing.
4. **A person decides.** The owner or a clinical reviewer sees every picture, records where the licence number was looked up, approves each
   paper, then the application. Nobody can review their own.

**The rules are in PostgreSQL, not in the app or a model:** the application role cannot insert a DOCTOR or NURSE role except through
`clinician_join()`; one account can hold one profession (unique index); one licence or ID number can be approved for one person (unique index);
a paper that is expired, has no picture, or a licence that was not looked up cannot be approved. Clinician API routes ask for an
**approved** application, not only for the role. Changing the name or specialty after approval closes them again.

**One app for now.** Three apps would not make this safer and would triple the store work. Later two store versions (patients; doctors
and nurses) can be built from the same code.

### The AI look
Route and feature flag are both named `staff.paper_check`, and both are off. To use it: a provider key, an approved agreement for sending personal
data to that provider (these are ID cards), a monthly budget, then the two switches. The answer is parsed against a fixed schema, its level is
worked out by our code, and there is no path from it to an approval. Today the console says "not switched on yet". Models and the marks in a file can both miss a
forged paper, so looking up the licence number stays required.

### The pictures
Re-encoded on arrival (place, device and hidden content removed, at most 2000 px), stored in the database, never cached, sent only to their owner
and to people who decide; each view by staff is audited. ID card and personal picture are deleted 30 days after approval, those of an
abandoned application after 90 days, all of them with the account.

## Consequences
- Existing doctors and nurses who had never sent an application lost the role in the migration (audited) and need a code.
- Codes are hashed with the server's secret: changing `BETTER_AUTH_SECRET` cancels codes that are still open.
- No public look-up page was found for nurses. The reviewer calls the syndicate or the hospital.
- Production phone builds do not contain the photo picker (ADR 0015), so there papers are added from the browser. Before clinicians join from a
  store build, the picker must be linked and the camera purpose text added.
- **Open:** a licence that expires after approval is not acted on yet. A reminder before the date and a pause on it are the next step.
- **Open, for counsel:** storing pictures of ID cards needs a basis under Law 151/2020, and the retention periods above need confirmation.
