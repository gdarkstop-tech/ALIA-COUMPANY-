# ADR 0040 — After a visit's hour the question comes to the clinician

Status: accepted (test link).

## Context
A visit was closed only by opening it and choosing an outcome. A clinician who forgot left it open for ever, the earnings
stayed unrecorded, and "did not come" carried no reason.

## Decision
1. **The server says when to ask.** `Appointment.awaitsOutcome` is true for the clinician only, 15 minutes after the hour of
   a confirmed and paid visit (after its end, once a home visit was started) until it is closed. The number is
   `ASK_OUTCOME_AFTER_MINUTES`; the app never works it out by itself.
2. **The question goes to them.** On the clinician's home every waiting visit is asked about before anything else; on every
   other page a notice slides in above the page and moves it down: it covers nothing. "Done" is one tap. "Later" keeps the notice away for half an hour. It is never
   shown on the visit's own page or over a wound photo.
3. **"Did not come" needs a reason** (`REASON_REQUIRED`, in the database). Ready reasons only fill in the words, which stay
   editable. The patient reads the reason and can object to it. Money is not returned by itself: operations decide.
4. **"I could not receive them" is not the patient's absence.** It is recorded as a failed visit on the clinician's side; the
   patient gets the full amount back at once and operations see an incident.
5. **A wrong answer can be put right for 24 hours** (completed ↔ did not come), as long as the patient has not reviewed the
   visit. Both answers stay in the history; the count of completed visits follows.

## Limits
The app has to be open (any page). Ringing a closed phone needs push notifications, which come with the store apps.
Since ADR 0042 a completed visit also writes its earning, and a corrected outcome takes it back.
