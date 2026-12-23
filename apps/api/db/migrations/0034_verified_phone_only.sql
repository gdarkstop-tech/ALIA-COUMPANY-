-- An account may hold a sign-in phone number only after its owner proved it with a code.
--
-- Phone sign-in finds the account by number. If a sign-up could store somebody else's number, the
-- real owner of that number, signing in with a valid code, would land inside the attacker's account
-- and enter their health data there (better-auth GHSA-q747-mqgr-4gh7). The library is patched; this
-- rule holds whatever the library, an administrator or a script does.

UPDATE auth."user"
   SET "phoneNumber" = NULL, "phoneNumberVerified" = false
 WHERE "phoneNumber" IS NOT NULL AND "phoneNumberVerified" IS NOT TRUE;

ALTER TABLE auth."user"
  ADD CONSTRAINT user_phone_number_verified CHECK ("phoneNumber" IS NULL OR "phoneNumberVerified" IS TRUE);
