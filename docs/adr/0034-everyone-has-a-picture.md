# ADR 0034 — No doctor or nurse without a picture

- Status: accepted (2026-12-31). Asked for by the owner: every doctor and nurse has a picture; in the demo we draw one, in reality nobody gets in without putting their own.
- Code: migration `0040_everyone_has_a_picture.sql`; `apps/api/src/db/seed-faces.ts`; `apps/mobile/src/app/clinician/{verification,_layout}.tsx`, `features/account/AccountWall.tsx`; `apps/admin/src/app/verification/[userId]/page.tsx`.
- Tests: `apps/api/test/admission.test.ts`, `e2e/tests/flow-k-joining.spec.ts` (automated browser; no phone).
- Extends ADR 0028 (profile photo) and ADR 0031 (admission).

## Decision
1. **The picture is one of the papers.** `provider_missing_papers` names `PHOTO` until there is one, so the application cannot be sent without it, and the database trigger asks again at every approval, whatever the console shows.
2. **It can be changed, never removed**, while the application is with us or approved (`PHOTO_REQUIRED`). A patient may still remove their own.
3. **The reviewer sees it beside the picture with the ID card.** Row-level security opens an applicant's picture to people who may review, and to nobody else until the approval.
4. **Someone approved before this rule** is sent to add a picture before the clinicians' side opens. This is a rule of the app only: their account was approved by a person, and the server does not take that back by itself.
5. **Demo faces are drawings we made** (`apps/api/src/db/samples/face-*.jpg`): no real person, and no stock photo presented as a clinician.

## Open points
- A changed picture is shown to patients at once, without a second look by the team. Before a public launch, decide whether a change should wait for a reviewer.
- Nothing compares the faces automatically. That would be processing of biometric data and needs its own legal basis.
