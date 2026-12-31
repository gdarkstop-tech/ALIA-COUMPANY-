# ADR 0043 — The patient's bar: scan and assistant in it, the account above it

Status: accepted (owner's request, 1 January 2027).

## Context
The wound scan was three pages deep (My Health, Wounds, the wound) and the assistant was a row at the end of the home page. They are
what a person with a wound comes back for. The patient's account also carried a section "How you use the app" that asked every patient
whether they are a doctor or a nurse.

## Decision
1. **Six places in the bar:** home, my health, wound scan, assistant, bookings, store. Every one keeps its word under its icon, whole, on
   a 320 px screen. Seven would not.
2. **The account leaves the bar.** It opens from the person's picture, in the same corner of all six pages, with the word beside it on the
   home page. It is opened rarely, and care comes first. Doctors and nurses keep it in their own bar, which has room.
3. **The scan page starts with the scan.** One button: which wound, a photo, and measuring starts by itself. Without a wound it asks where
   the wound is. The permission for photos still comes before anything else (ADR 0015).
4. **It is called a scan, not "AI scan".** It measures the edge and the size by colour; no model takes part, and it diagnoses nothing.
5. **A patient is not asked whether they are a doctor.** That is asked once, when the account is made, and needs a code (ADR 0031). The
   section stays only for somebody who has both accounts, as the way back to their work, and for a clinician who needs care.

## Consequences
- `/patient/wounds` and `/patient/assistant` keep their addresses; they are pages of the bar now.
- Somebody who chose "patient" by mistake and is a doctor makes a clinician's account; there is no way to it from the patient's account.
