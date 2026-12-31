# ADR 0041 — One team around a patient, and a year with us

Status: accepted (test link).

## Context
A doctor who follows a wound could not see who dresses it, and had no way to reach them. The years of experience on a
clinician's page stood still for ever. Nothing in the app said that staying is worth something.

## Decision
1. **The nurse of now, never an earlier one.** `app.current_clinician` decides, in the database: a visit going on, then the
   next paid one, then the last one done lately (30 days for a nurse, 90 for a doctor). The doctor sees the nurse, the nurse
   sees the doctor, on the visit's page and on the shared record. The patient sees both.
2. **Who may ask.** Only a clinician with a live share or an accepted visit of this patient, and the patient's family.
   For anyone else the patient does not exist (404). Every look at a colleague is written in the audit log.
3. **The number is one the clinician gave for colleagues.** It sits in a table of its own, not in the profile, and is never sent
   to a patient. Without it the page says that there is none yet. It is not the number used to sign in.
4. **The patient can say no** on "Shared with": the two then learn nothing of each other. It starts switched on, because
   both are already treating them. This default needs the legal review of the consent texts before public launch.
5. **No nurse: the doctor recommends one**, with a word about why. It is a suggestion on the patient's home page. The patient
   opens the nurse's page and books, or closes it. Nothing is booked or paid by the doctor. One open recommendation per
   doctor and patient; it ends when that nurse is booked.
6. **Experience grows by itself.** The profile keeps what was said and the day it was said; what is shown is that plus the full
   years since. Saving the form with the shown number does not start it again.
7. **A year with us is a condition of a discount.** Discounts have two more fields, `min_years` and `audience`; the database
   applies them with the rest, so the checkout and the console stay one. The page shows what is open and what opens next.
   Clinicians also get a badge on their page that patients see.

## Limits
- The gifts on the test link (10 % and 15 % for patients, 15 % and 20 % for doctors and nurses) are test figures. The owner sets
  the real ones in the console under Discounts.
- The news of a finished year is shown in the app for 45 days. A message to a closed phone needs push notifications.
