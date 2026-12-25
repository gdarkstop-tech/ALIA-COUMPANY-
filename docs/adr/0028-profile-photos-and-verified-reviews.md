# ADR 0028 — Profile photos and verified reviews

- Status: accepted (2026-12-25). Asked for by the owner: a photo in the account, and for clinicians their rating with both good and bad comments.
- Code: migration `0036_profile_photos_reviews.sql`; `apps/api/src/lib/profile-photo.ts`; `apps/api/src/modules/{me,reviews}/routes.ts`; `packages/shared/src/reviews.ts`; `apps/mobile/src/features/reviews/*`; admin `/ops/reviews`.
- Tests: `apps/api/test/reviews.test.ts`.

## Decision: photos
1. One square JPEG per person, at most 512 px. The API decodes the upload and encodes new pixels, so location and camera data never survive. The original file is not kept.
2. It is stored in the database (at most 200 KB), not in object storage: it is small, it is not a medical file, and it keeps working in environments without a bucket.
3. A clinician's photo is visible to signed-in people once the clinician is verified. Everyone else's photo is visible to its owner only. Row-level security decides, not the route.
4. Production native builds do not link the photo library module (`apps/mobile/react-native.config.js`, ADR 0015): there the account shows the first letter of the name. Browser, development and preview builds can upload.

## Decision: reviews
1. Only the person who booked can review, only after the clinician completed the visit, once per visit, within 90 days. The database function `app.review_submit` checks all of it.
2. The average is computed from published reviews each time. There is no stored rating and no way to edit one. Four and five stars are "positive", one to three "needs attention"; both are shown to the clinician and to patients.
3. The reader sees a first name only. The clinician never learns which visit a review belongs to.
4. A clinician can report a review but cannot hide it. Hiding needs `ops.manage`, a written reason, and is written to the audit log. Nobody can decide about a review they wrote or received.
5. Search order never uses the rating, and patients are never rated.
6. Demo reviews are marked `is_demo`, labelled in the app, and exist only where demo data is loaded.

## Consequences
- Deleting an account deletes its photo and disconnects its reviews from the person.
- A free-text comment can contain health information written by the patient. The form says that the text is public, and "contains personal information" is a report reason.
