-- 0038 — Who may work as a doctor or a nurse (ADR 0031).
--
-- Three locks, one after the other, all enforced here and not only in the apps:
--   1. An invite code from the company (given to a hospital or straight to a person) opens the door to applying.
--      Nobody can give themselves the DOCTOR or NURSE role any more. A code never makes anyone a doctor.
--   2. The papers: a picture of every required paper, and a picture of the person holding their ID next to a number
--      they were given a few minutes earlier.
--   3. A person decides. Approving a licence needs a record of where its number was looked up. The automatic and AI
--      checks only advise.
-- And one account holds one profession: a nurse cannot also become a doctor, or the reverse.

-- ------------------------------------------------------------------ permission: hand out invite codes (owner only)
CREATE OR REPLACE FUNCTION app.role_has_permission(p_role app.role, p_permission text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE p_role
    WHEN 'ADMIN' THEN p_permission = ANY (ARRAY[
      'provider.verification.review', 'provider.verification.decide', 'provider.capacity.manage_any', 'provider.invites.manage',
      'catalog.tetrasol.manage', 'catalog.services.manage', 'audit.read', 'users.read', 'users.roles.grant',
      'catalog.content.approve', 'catalog.brands.manage', 'users.status.manage', 'users.appeals.decide',
      'ai.config.manage', 'ai.usage.read', 'ai.eval.manage', 'ai.data.approve', 'knowledge.manage',
      'wound.registry.read', 'finance.read', 'finance.manage',
      'ops.read', 'ops.manage', 'orders.manage', 'payments.read', 'payments.refund', 'integrations.manage', 'ads.manage'])
    WHEN 'CLINICAL_REVIEWER' THEN p_permission = ANY (ARRAY['provider.verification.review', 'provider.verification.decide', 'catalog.content.approve', 'ai.clinical.review', 'ai.safety.review', 'knowledge.manage',
      'wound.registry.read', 'wound.research.review'])
    WHEN 'SUPPORT' THEN p_permission = ANY (ARRAY['users.read', 'provider.verification.review'])
    WHEN 'TRUST_AND_SAFETY' THEN p_permission = ANY (ARRAY['audit.read', 'safety.reports.read', 'users.read', 'users.status.manage', 'users.appeals.decide', 'ai.safety.review'])
    -- Commerce staff fulfil orders and see payment states — never appointments or clinical records.
    WHEN 'COMMERCE_MANAGER' THEN p_permission = ANY (ARRAY['catalog.tetrasol.manage', 'orders.manage', 'payments.read', 'ads.manage'])
    WHEN 'WOUND_RESEARCHER' THEN p_permission = ANY (ARRAY['wound.registry.read', 'wound.research.access'])
    WHEN 'PRESENTATION_APPROVER' THEN p_permission = ANY (ARRAY['wound.registry.read', 'wound.presentation.manage'])
    ELSE false
  END
$$;

-- ------------------------------------------------------------------ one profession per account
-- Accounts from before this rule: the profession that does not match the professional file is taken away, and so is
-- one that was only picked from a list and never sent for review (its owner needs a code now).
WITH gone AS (
  UPDATE app.user_roles r SET revoked_at = now()
  WHERE r.role IN ('DOCTOR', 'NURSE') AND r.revoked_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM app.provider_profiles p
                    WHERE p.user_id = r.user_id AND p.provider_type::text = r.role::text AND p.submitted_at IS NOT NULL)
  RETURNING r.user_id, r.role)
INSERT INTO app.audit_log (actor_user_id, action, entity_type, entity_id, metadata)
SELECT NULL, 'user.role.revoked', 'user', user_id, jsonb_build_object('role', role, 'reason', 'migration 0038: professions are joined with an invite code') FROM gone;

CREATE UNIQUE INDEX user_roles_one_profession ON app.user_roles (user_id) WHERE role IN ('DOCTOR', 'NURSE') AND revoked_at IS NULL;

-- A person may only make themselves a patient. DOCTOR and NURSE come from app.clinician_join, for staff too.
DROP POLICY user_roles_insert ON app.user_roles;
CREATE POLICY user_roles_insert ON app.user_roles FOR INSERT TO ghayarly_app
  WITH CHECK (
    (user_id = app.current_user_id() AND granted_by_user_id = app.current_user_id() AND role = 'PATIENT' AND revoked_at IS NULL)
    OR (role NOT IN ('ADMIN', 'DOCTOR', 'NURSE') AND app.has_permission('users.roles.grant') AND granted_by_user_id = app.current_user_id())
  );
DROP POLICY user_roles_update ON app.user_roles;
CREATE POLICY user_roles_update ON app.user_roles FOR UPDATE TO ghayarly_app
  USING (role <> 'ADMIN' AND app.has_permission('users.roles.grant'))
  WITH CHECK (role <> 'ADMIN' AND app.has_permission('users.roles.grant') AND (role NOT IN ('DOCTOR', 'NURSE') OR revoked_at IS NOT NULL));

-- ------------------------------------------------------------------ invite codes
CREATE TABLE app.clinician_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- HMAC of the code under a server secret. The code itself is shown once, to whoever made it, and never stored.
  code_hash text NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  -- Last two characters, to tell codes apart in the list.
  code_hint text NOT NULL CHECK (length(code_hint) = 2),
  provider_type app.provider_type NOT NULL,
  -- The hospital or clinic it was given to, or the person's name.
  place text NOT NULL CHECK (length(btrim(place)) BETWEEN 2 AND 120),
  max_uses int NOT NULL CHECK (max_uses BETWEEN 1 AND 200),
  used_count int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_by_user_id text REFERENCES auth."user" ("id") ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT invite_uses CHECK (used_count BETWEEN 0 AND max_uses)
);
CREATE INDEX clinician_invites_created_idx ON app.clinician_invites (created_at DESC);
CREATE TABLE app.clinician_invite_uses (
  invite_id uuid NOT NULL REFERENCES app.clinician_invites (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES auth."user" ("id") ON DELETE CASCADE,
  used_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (invite_id, user_id)
);
CREATE INDEX clinician_invite_uses_user_idx ON app.clinician_invite_uses (user_id);

ALTER TABLE app.clinician_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.clinician_invite_uses ENABLE ROW LEVEL SECURITY;
CREATE POLICY clinician_invites_select ON app.clinician_invites FOR SELECT TO ghayarly_app
  USING (app.has_permission('provider.invites.manage') OR app.has_permission('provider.verification.review'));
CREATE POLICY clinician_invite_uses_select ON app.clinician_invite_uses FOR SELECT TO ghayarly_app
  USING (app.has_permission('provider.invites.manage') OR app.has_permission('provider.verification.review'));
-- The hash is not readable by the application role; every write goes through the functions below.
GRANT SELECT (id, code_hint, provider_type, place, max_uses, used_count, expires_at, revoked_at, created_by_user_id, created_at)
  ON app.clinician_invites TO ghayarly_app;
GRANT SELECT ON app.clinician_invite_uses TO ghayarly_app;

CREATE FUNCTION app.clinician_invite_create(p_hash text, p_hint text, p_type app.provider_type, p_place text, p_max_uses int, p_days int) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT app.has_permission('provider.invites.manage') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 90 THEN RAISE EXCEPTION 'INVALID_VALUE' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO app.clinician_invites (code_hash, code_hint, provider_type, place, max_uses, expires_at, created_by_user_id)
  VALUES (p_hash, p_hint, p_type, btrim(p_place), p_max_uses, clock_timestamp() + make_interval(days => p_days), app.current_user_id())
  RETURNING id INTO v_id;
  PERFORM app.write_audit('clinician.invite.created', 'clinician_invite', v_id::text, NULL,
    jsonb_build_object('type', p_type, 'place', btrim(p_place), 'maxUses', p_max_uses, 'days', p_days));
  RETURN v_id;
END $$;

CREATE FUNCTION app.clinician_invite_revoke(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NOT app.has_permission('provider.invites.manage') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  UPDATE app.clinician_invites SET revoked_at = clock_timestamp() WHERE id = p_id AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITE_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.write_audit('clinician.invite.revoked', 'clinician_invite', p_id::text, NULL, '{}'::jsonb);
END $$;

/** The only way to become a DOCTOR or NURSE account: a valid code for that profession, used up under a row lock. */
CREATE FUNCTION app.clinician_join(p_type app.provider_type, p_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_user text := app.current_user_id();
  v_invite app.clinician_invites;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501'; END IF;
  IF NOT app.account_active(v_user) THEN RAISE EXCEPTION 'ACCOUNT_RESTRICTED' USING ERRCODE = '42501'; END IF;
  IF app.has_role('DOCTOR') OR app.has_role('NURSE')
     OR EXISTS (SELECT 1 FROM app.provider_profiles WHERE user_id = v_user AND provider_type <> p_type) THEN
    RAISE EXCEPTION 'ONE_PROFESSION_PER_ACCOUNT' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_invite FROM app.clinician_invites WHERE code_hash = p_hash FOR UPDATE;
  -- One answer for wrong, expired, cancelled and used-up codes.
  IF NOT FOUND OR v_invite.revoked_at IS NOT NULL OR v_invite.expires_at <= clock_timestamp() OR v_invite.used_count >= v_invite.max_uses
     OR EXISTS (SELECT 1 FROM app.clinician_invite_uses u WHERE u.invite_id = v_invite.id AND u.user_id = v_user) THEN
    RAISE EXCEPTION 'INVITE_INVALID' USING ERRCODE = 'P0001';
  END IF;
  IF v_invite.provider_type <> p_type THEN RAISE EXCEPTION 'INVITE_OTHER_PROFESSION' USING ERRCODE = 'P0001'; END IF;

  UPDATE app.clinician_invites SET used_count = used_count + 1 WHERE id = v_invite.id;
  INSERT INTO app.clinician_invite_uses (invite_id, user_id) VALUES (v_invite.id, v_user);
  INSERT INTO app.user_roles (user_id, role, granted_by_user_id) VALUES (v_user, p_type::text::app.role, v_invite.created_by_user_id)
    ON CONFLICT (user_id, role) DO UPDATE SET revoked_at = NULL, granted_at = now(), granted_by_user_id = excluded.granted_by_user_id;
  PERFORM app.write_audit('clinician.invite.used', 'clinician_invite', v_invite.id::text, NULL, jsonb_build_object('type', p_type, 'place', v_invite.place));
END $$;

REVOKE ALL ON FUNCTION app.clinician_invite_create(text, text, app.provider_type, text, int, int), app.clinician_invite_revoke(uuid),
  app.clinician_join(app.provider_type, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.clinician_invite_create(text, text, app.provider_type, text, int, int), app.clinician_invite_revoke(uuid),
  app.clinician_join(app.provider_type, text) TO ghayarly_app;

-- ------------------------------------------------------------------ papers
-- The same number written with other digits, spaces or dashes is the same number.
CREATE FUNCTION app.number_key(p text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT upper(regexp_replace(translate(p, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[[:space:]_./\\-]', '', 'g'))
$$;
GRANT EXECUTE ON FUNCTION app.number_key(text) TO ghayarly_app;

ALTER TABLE app.provider_credentials
  ADD COLUMN number_key text GENERATED ALWAYS AS (app.number_key(identifier)) STORED,
  -- Where the reviewer looked the number up, before approving a licence.
  ADD COLUMN register_source text CHECK (register_source IN ('SYNDICATE', 'MINISTRY', 'UNIVERSITY', 'EMPLOYER')),
  ADD COLUMN register_note text CHECK (register_note IS NULL OR length(register_note) <= 500);
-- One ID card and one licence belong to one approved person.
CREATE UNIQUE INDEX provider_credentials_one_holder ON app.provider_credentials (kind, number_key)
  WHERE status = 'APPROVED' AND kind IN ('NATIONAL_ID', 'MEDICAL_LICENSE', 'NURSING_LICENSE');
CREATE INDEX provider_credentials_number_idx ON app.provider_credentials (kind, number_key);

-- The person's own statement, given again with every submission: the papers are mine and may be checked.
ALTER TABLE app.provider_profiles ADD COLUMN declared_at timestamptz;

CREATE TYPE app.provider_file_part AS ENUM ('FRONT', 'BACK', 'SELFIE');
CREATE TABLE app.provider_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_user_id text NOT NULL REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  -- NULL for the picture of the person.
  credential_id uuid REFERENCES app.provider_credentials (id) ON DELETE CASCADE,
  part app.provider_file_part NOT NULL,
  -- Re-encoded from the pixels by the API: nothing of the uploaded file itself is kept or shown.
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 100 AND 2097152),
  width int NOT NULL CHECK (width BETWEEN 1 AND 2400),
  height int NOT NULL CHECK (height BETWEEN 1 AND 2400),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  -- Fingerprint of the uploaded file, to notice the same picture under another account.
  original_sha256 text NOT NULL CHECK (original_sha256 ~ '^[0-9a-f]{64}$'),
  -- What the uploaded file said about itself, e.g. AI_MARK, EDITOR:GIMP.
  signals text[] NOT NULL DEFAULT '{}' CHECK (cardinality(signals) <= 10),
  -- The number the person was asked to hold up.
  selfie_code text CHECK (selfie_code ~ '^[0-9]{4}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT provider_file_selfie CHECK ((part = 'SELFIE') = (credential_id IS NULL))
);
CREATE UNIQUE INDEX provider_files_one_part ON app.provider_files (credential_id, part) WHERE credential_id IS NOT NULL;
CREATE UNIQUE INDEX provider_files_one_selfie ON app.provider_files (provider_user_id) WHERE part = 'SELFIE';
CREATE INDEX provider_files_original_idx ON app.provider_files (original_sha256);

ALTER TABLE app.provider_files ENABLE ROW LEVEL SECURITY;
-- Pictures of papers are for their owner and for those who decide, not for everyone who can see the queue.
CREATE POLICY provider_files_select ON app.provider_files FOR SELECT TO ghayarly_app
  USING (provider_user_id = app.current_user_id() OR app.has_permission('provider.verification.decide'));
CREATE POLICY provider_files_insert ON app.provider_files FOR INSERT TO ghayarly_app WITH CHECK (provider_user_id = app.current_user_id());
CREATE POLICY provider_files_delete ON app.provider_files FOR DELETE TO ghayarly_app USING (provider_user_id = app.current_user_id());
GRANT SELECT, INSERT, DELETE ON app.provider_files TO ghayarly_app;

-- The number to hold up. One at a time, short-lived, chosen by the database.
CREATE TABLE app.selfie_codes (
  user_id text PRIMARY KEY REFERENCES auth."user" ("id") ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^[0-9]{4}$'),
  expires_at timestamptz NOT NULL
);
ALTER TABLE app.selfie_codes ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION app.selfie_code_new() RETURNS TABLE (code text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
#variable_conflict use_column
DECLARE v_user text := app.current_user_id();
BEGIN
  IF NOT (app.has_role('DOCTOR') OR app.has_role('NURSE')) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    INSERT INTO app.selfie_codes AS s (user_id, code, expires_at)
    VALUES (v_user, lpad(((('x' || substr(md5(gen_random_uuid()::text), 1, 7))::bit(28)::int) % 10000)::text, 4, '0'), clock_timestamp() + interval '15 minutes')
    ON CONFLICT (user_id) DO UPDATE SET code = excluded.code, expires_at = excluded.expires_at
    RETURNING s.code, s.expires_at;
END $$;

CREATE FUNCTION app.selfie_code_take() RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = app, pg_temp AS $$
  DELETE FROM app.selfie_codes WHERE user_id = app.current_user_id() AND expires_at > clock_timestamp() RETURNING code
$$;

/** Papers cannot change under the reviewer's eyes: while an application is with us it is locked (its owner can take it back). */
CREATE FUNCTION app.provider_submission_locked(p_user text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM app.provider_profiles WHERE user_id = p_user AND verification_status IN ('SUBMITTED', 'UNDER_REVIEW'))
$$;

CREATE FUNCTION app.provider_files_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
DECLARE
  v_actor text := app.current_user_id();
  v_user text := CASE WHEN TG_OP = 'DELETE' THEN OLD.provider_user_id ELSE NEW.provider_user_id END;
  v_cred app.provider_credentials;
BEGIN
  IF current_user <> 'ghayarly_app' THEN RETURN coalesce(NEW, OLD); END IF;
  IF v_user IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF app.provider_submission_locked(v_actor) THEN RAISE EXCEPTION 'SUBMISSION_LOCKED' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.part = 'SELFIE' THEN
    NEW.selfie_code := app.selfie_code_take();
    IF NEW.selfie_code IS NULL THEN RAISE EXCEPTION 'SELFIE_CODE_EXPIRED' USING ERRCODE = 'P0001'; END IF;
  ELSE
    SELECT * INTO v_cred FROM app.provider_credentials WHERE id = NEW.credential_id;
    IF NOT FOUND OR v_cred.provider_user_id <> v_actor THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    IF v_cred.status = 'APPROVED' THEN RAISE EXCEPTION 'APPROVED_CREDENTIAL_LOCKED' USING ERRCODE = 'P0001'; END IF;
    NEW.selfie_code := NULL;
  END IF;
  PERFORM app.write_audit('provider.file.added', 'provider_file', NEW.id::text, NULL, jsonb_build_object('part', NEW.part, 'credential', NEW.credential_id));
  RETURN NEW;
END $$;
CREATE TRIGGER provider_files_guard BEFORE INSERT OR DELETE ON app.provider_files FOR EACH ROW EXECUTE FUNCTION app.provider_files_guard();

/** What still has to be added before the application can be sent: 'NATIONAL_ID:BACK', 'MEDICAL_LICENSE:FRONT', 'SELFIE'. */
CREATE FUNCTION app.provider_missing_papers(p_user text, p_type app.provider_type) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT coalesce(array_agg(x.paper ORDER BY x.ord, x.paper), '{}') FROM (
    SELECT k.ord, k.kind::text || ':' || part.part::text AS paper
    FROM unnest(app.required_credential_kinds(p_type)) WITH ORDINALITY AS k(kind, ord)
    CROSS JOIN LATERAL unnest(CASE WHEN k.kind = 'NATIONAL_ID' THEN ARRAY['FRONT', 'BACK'] ELSE ARRAY['FRONT'] END::app.provider_file_part[]) AS part(part)
    WHERE NOT EXISTS (
      SELECT 1 FROM app.provider_credentials c WHERE c.provider_user_id = p_user AND c.kind = k.kind
        AND (c.status = 'APPROVED' OR (c.status = 'PENDING'
             AND EXISTS (SELECT 1 FROM app.provider_files f WHERE f.credential_id = c.id AND f.part = part.part))))
    UNION ALL
    SELECT 100, 'SELFIE'
    WHERE NOT EXISTS (SELECT 1 FROM app.provider_files f WHERE f.provider_user_id = p_user AND f.part = 'SELFIE')
      AND NOT EXISTS (SELECT 1 FROM app.provider_profiles p WHERE p.user_id = p_user AND p.verified_at IS NOT NULL)
  ) x
$$;

REVOKE ALL ON FUNCTION app.selfie_code_new(), app.selfie_code_take(), app.provider_submission_locked(text), app.provider_missing_papers(text, app.provider_type) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.selfie_code_new(), app.selfie_code_take(), app.provider_submission_locked(text), app.provider_missing_papers(text, app.provider_type) TO ghayarly_app;

-- ------------------------------------------------------------------ stricter workflow
-- The owner of an application may take it back while it waits (to correct it), and send it again.
CREATE OR REPLACE FUNCTION app.verification_transition_allowed(p_actor text, p_from app.verification_status, p_to app.verification_status)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_actor
    WHEN 'PROVIDER' THEN (p_from IN ('DRAFT', 'CHANGES_REQUESTED', 'REJECTED') AND p_to = 'SUBMITTED')
                      OR (p_from = 'SUBMITTED' AND p_to = 'DRAFT')
    WHEN 'REVIEWER' THEN (p_from = 'SUBMITTED' AND p_to IN ('UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED'))
                      OR (p_from = 'UNDER_REVIEW' AND p_to IN ('APPROVED', 'REJECTED', 'CHANGES_REQUESTED'))
    WHEN 'ADMIN' THEN (p_from = 'SUBMITTED' AND p_to IN ('UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED'))
                   OR (p_from = 'UNDER_REVIEW' AND p_to IN ('APPROVED', 'REJECTED', 'CHANGES_REQUESTED'))
                   OR (p_from = 'APPROVED' AND p_to = 'SUSPENDED')
                   OR (p_from = 'SUSPENDED' AND p_to = 'APPROVED')
    ELSE false
  END
$$;

-- As in 0004, plus: pictures and the person's statement before sending; the picture of the person before a first
-- approval; the name stays as it is while we are checking it.
CREATE OR REPLACE FUNCTION app.provider_profiles_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
DECLARE
  v_actor text := app.current_user_id();
  v_kind text;
  v_missing app.credential_kind[];
  v_papers text[];
BEGIN
  IF current_user <> 'ghayarly_app' THEN RETURN NEW; END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501'; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> v_actor THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    NEW.verification_status := 'DRAFT';
    NEW.verification_note := NULL;
    NEW.submitted_at := NULL;
    NEW.declared_at := NULL;
    NEW.verified_at := NULL;
    NEW.verified_by_user_id := NULL;
    NEW.completed_visits := 0;
    NEW.is_demo := false;
    RETURN NEW;
  END IF;

  IF NEW.provider_type <> OLD.provider_type THEN RAISE EXCEPTION 'PROVIDER_TYPE_IMMUTABLE' USING ERRCODE = 'P0001'; END IF;
  IF NEW.completed_visits <> OLD.completed_visits OR NEW.is_demo <> OLD.is_demo
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at OR NEW.verified_by_user_id IS DISTINCT FROM OLD.verified_by_user_id
     OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
     OR (NEW.declared_at IS DISTINCT FROM OLD.declared_at AND NOT (NEW.user_id = v_actor AND NEW.verification_status = 'SUBMITTED')) THEN
    RAISE EXCEPTION 'PROTECTED_FIELD' USING ERRCODE = '42501';
  END IF;

  IF NEW.user_id <> v_actor THEN
    -- Staff may only change verification fields (and, with capacity permission, capacity fields).
    IF (NEW.display_name_ar, NEW.display_name_en, NEW.gender, NEW.specialty, NEW.subspecialty, NEW.years_experience,
        NEW.bio_ar, NEW.bio_en, NEW.current_affiliation, NEW.previous_experience, NEW.skills, NEW.governorate, NEW.city,
        NEW.fee_piasters, NEW.service_area::text)
       IS DISTINCT FROM
       (OLD.display_name_ar, OLD.display_name_en, OLD.gender, OLD.specialty, OLD.subspecialty, OLD.years_experience,
        OLD.bio_ar, OLD.bio_en, OLD.current_affiliation, OLD.previous_experience, OLD.skills, OLD.governorate, OLD.city,
        OLD.fee_piasters, OLD.service_area::text) THEN
      RAISE EXCEPTION 'STAFF_CANNOT_EDIT_PROFESSIONAL_PROFILE' USING ERRCODE = '42501';
    END IF;
    IF (NEW.availability_status, NEW.max_daily_appointments, NEW.service_radius_km, NEW.away_until, NEW.temporarily_unavailable)
       IS DISTINCT FROM (OLD.availability_status, OLD.max_daily_appointments, OLD.service_radius_km, OLD.away_until, OLD.temporarily_unavailable)
       AND NOT app.has_permission('provider.capacity.manage_any') THEN
      RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501';
    END IF;
  ELSIF OLD.verification_status IN ('SUBMITTED', 'UNDER_REVIEW', 'SUSPENDED')
        AND (NEW.display_name_ar, NEW.display_name_en, NEW.gender, NEW.specialty, NEW.years_experience)
            IS DISTINCT FROM (OLD.display_name_ar, OLD.display_name_en, OLD.gender, OLD.specialty, OLD.years_experience) THEN
    RAISE EXCEPTION 'SUBMISSION_LOCKED' USING ERRCODE = 'P0001';
  END IF;

  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NEW.user_id = v_actor THEN
      v_kind := 'PROVIDER';
    ELSIF app.has_role('ADMIN') THEN
      v_kind := 'ADMIN';
    ELSIF app.has_permission('provider.verification.decide') THEN
      v_kind := 'REVIEWER';
    ELSE
      RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501';
    END IF;

    IF NOT app.verification_transition_allowed(v_kind, OLD.verification_status, NEW.verification_status) THEN
      RAISE EXCEPTION 'INVALID_VERIFICATION_TRANSITION' USING ERRCODE = 'P0001';
    END IF;

    IF NEW.verification_status = 'SUBMITTED' THEN
      v_missing := app.provider_missing_credentials(NEW.user_id, NEW.provider_type, false);
      IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'REQUIRED_CREDENTIALS_MISSING' USING ERRCODE = 'P0001', DETAIL = array_to_string(v_missing, ',');
      END IF;
      v_papers := app.provider_missing_papers(NEW.user_id, NEW.provider_type);
      IF cardinality(v_papers) > 0 THEN
        RAISE EXCEPTION 'PAPERS_MISSING' USING ERRCODE = 'P0001', DETAIL = array_to_string(v_papers, ',');
      END IF;
      IF NEW.declared_at IS NOT DISTINCT FROM OLD.declared_at THEN RAISE EXCEPTION 'DECLARATION_REQUIRED' USING ERRCODE = 'P0001'; END IF;
      NEW.declared_at := now();
      NEW.submitted_at := now();
      NEW.verification_note := NULL;
    ELSIF NEW.verification_status = 'APPROVED' THEN
      v_missing := app.provider_missing_credentials(NEW.user_id, NEW.provider_type, true);
      IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'REQUIRED_CREDENTIALS_NOT_APPROVED' USING ERRCODE = 'P0001', DETAIL = array_to_string(v_missing, ',');
      END IF;
      IF OLD.verified_at IS NULL AND NOT EXISTS (SELECT 1 FROM app.provider_files WHERE provider_user_id = NEW.user_id AND part = 'SELFIE') THEN
        RAISE EXCEPTION 'PAPERS_MISSING' USING ERRCODE = 'P0001', DETAIL = 'SELFIE';
      END IF;
      NEW.verified_at := now();
      NEW.verified_by_user_id := v_actor;
    ELSIF NEW.verification_status IN ('REJECTED', 'CHANGES_REQUESTED', 'SUSPENDED') THEN
      IF coalesce(length(trim(NEW.verification_note)), 0) = 0 THEN
        RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  ELSIF NEW.verification_note IS DISTINCT FROM OLD.verification_note THEN
    RAISE EXCEPTION 'PROTECTED_FIELD' USING ERRCODE = '42501';
  ELSIF NEW.user_id = v_actor AND OLD.verification_status = 'APPROVED'
        AND (NEW.specialty IS DISTINCT FROM OLD.specialty OR NEW.display_name_ar <> OLD.display_name_ar OR NEW.display_name_en <> OLD.display_name_en) THEN
    -- Material identity/specialty changes after approval send the profile back for review.
    NEW.verification_status := 'SUBMITTED';
    NEW.submitted_at := now();
  END IF;
  RETURN NEW;
END $$;

-- As in 0004, plus: nothing changes while the application is with us; approving needs the picture, a paper that is
-- still valid, a number nobody else was approved with and, for a licence, where the number was looked up.
CREATE OR REPLACE FUNCTION app.provider_credentials_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
DECLARE
  v_actor text := app.current_user_id();
BEGIN
  IF current_user <> 'ghayarly_app' THEN RETURN coalesce(NEW, OLD); END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501'; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.provider_user_id <> v_actor THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    IF app.provider_submission_locked(v_actor) THEN RAISE EXCEPTION 'SUBMISSION_LOCKED' USING ERRCODE = 'P0001'; END IF;
    NEW.status := 'PENDING'; NEW.review_note := NULL; NEW.reviewed_by_user_id := NULL; NEW.reviewed_at := NULL;
    NEW.register_source := NULL; NEW.register_note := NULL;
    PERFORM app.write_audit('provider.credential.added', 'provider_credential', NEW.id::text, NULL, jsonb_build_object('kind', NEW.kind));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.provider_user_id <> v_actor OR OLD.status = 'APPROVED' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    IF app.provider_submission_locked(v_actor) THEN RAISE EXCEPTION 'SUBMISSION_LOCKED' USING ERRCODE = 'P0001'; END IF;
    PERFORM app.write_audit('provider.credential.removed', 'provider_credential', OLD.id::text, NULL, jsonb_build_object('kind', OLD.kind));
    RETURN OLD;
  END IF;

  IF NEW.provider_user_id <> OLD.provider_user_id OR NEW.kind <> OLD.kind THEN
    RAISE EXCEPTION 'PROTECTED_FIELD' USING ERRCODE = '42501';
  END IF;

  IF OLD.provider_user_id = v_actor THEN
    -- Providers may correct details of non-approved credentials; this resets review.
    IF OLD.status = 'APPROVED' THEN RAISE EXCEPTION 'APPROVED_CREDENTIAL_LOCKED' USING ERRCODE = 'P0001'; END IF;
    IF app.provider_submission_locked(v_actor) THEN RAISE EXCEPTION 'SUBMISSION_LOCKED' USING ERRCODE = 'P0001'; END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'PENDING' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
    NEW.status := 'PENDING'; NEW.review_note := NULL; NEW.reviewed_by_user_id := NULL; NEW.reviewed_at := NULL;
    NEW.register_source := NULL; NEW.register_note := NULL;
    RETURN NEW;
  END IF;

  IF NOT app.has_permission('provider.verification.decide') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF (NEW.issuer, NEW.identifier, NEW.issued_on, NEW.expires_on, NEW.document_object_key)
     IS DISTINCT FROM (OLD.issuer, OLD.identifier, OLD.issued_on, OLD.expires_on, OLD.document_object_key) THEN
    RAISE EXCEPTION 'STAFF_CANNOT_EDIT_CREDENTIAL' USING ERRCODE = '42501';
  END IF;
  IF NEW.status NOT IN ('APPROVED', 'REJECTED') THEN RAISE EXCEPTION 'INVALID_CREDENTIAL_DECISION' USING ERRCODE = 'P0001'; END IF;
  IF NEW.status = 'REJECTED' AND coalesce(length(trim(NEW.review_note)), 0) = 0 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF NEW.status = 'APPROVED' THEN
    IF NOT EXISTS (SELECT 1 FROM app.provider_files f WHERE f.credential_id = NEW.id AND f.part = 'FRONT')
       OR (NEW.kind = 'NATIONAL_ID' AND NOT EXISTS (SELECT 1 FROM app.provider_files f WHERE f.credential_id = NEW.id AND f.part = 'BACK')) THEN
      RAISE EXCEPTION 'PAPERS_MISSING' USING ERRCODE = 'P0001', DETAIL = NEW.kind::text;
    END IF;
    IF NEW.expires_on IS NOT NULL AND NEW.expires_on < (now() AT TIME ZONE 'Africa/Cairo')::date THEN
      RAISE EXCEPTION 'CREDENTIAL_EXPIRED' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.kind IN ('MEDICAL_LICENSE', 'NURSING_LICENSE') AND NEW.register_source IS NULL THEN
      RAISE EXCEPTION 'REGISTER_CHECK_REQUIRED' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.kind IN ('NATIONAL_ID', 'MEDICAL_LICENSE', 'NURSING_LICENSE') AND EXISTS (
         SELECT 1 FROM app.provider_credentials c
         WHERE c.kind = NEW.kind AND c.number_key = app.number_key(NEW.identifier) AND c.status = 'APPROVED' AND c.provider_user_id <> NEW.provider_user_id) THEN
      RAISE EXCEPTION 'CREDENTIAL_NUMBER_IN_USE' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    NEW.register_source := NULL; NEW.register_note := NULL;
  END IF;
  NEW.reviewed_by_user_id := v_actor;
  NEW.reviewed_at := now();
  PERFORM app.write_audit('provider.credential.' || lower(NEW.status::text), 'provider_credential', NEW.id::text, NULL,
    jsonb_build_object('kind', NEW.kind, 'provider', NEW.provider_user_id, 'note', NEW.review_note, 'registerSource', NEW.register_source, 'registerNote', NEW.register_note));
  RETURN NEW;
END $$;

-- ------------------------------------------------------------------ keep pictures only as long as they are needed
/**
 * ID card and personal pictures go 30 days after approval (the licence and degree stay as the evidence for it);
 * everything of an application that is not with us and has not moved for 90 days goes too.
 */
CREATE FUNCTION app.provider_files_purge() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_n int;
BEGIN
  WITH gone AS (
    DELETE FROM app.provider_files f USING app.provider_profiles p
    WHERE p.user_id = f.provider_user_id AND NOT p.is_demo AND (
      (p.verification_status = 'APPROVED' AND p.verified_at < now() - interval '30 days'
        AND (f.part = 'SELFIE' OR EXISTS (SELECT 1 FROM app.provider_credentials c WHERE c.id = f.credential_id AND c.kind = 'NATIONAL_ID' AND c.status = 'APPROVED')))
      OR (p.verification_status IN ('DRAFT', 'REJECTED', 'CHANGES_REQUESTED') AND f.created_at < now() - interval '90 days' AND p.updated_at < now() - interval '90 days'))
    RETURNING f.provider_user_id)
  SELECT count(*) INTO v_n FROM gone;
  IF v_n > 0 THEN PERFORM app.write_audit('provider.files.purged', 'provider_file', NULL, NULL, jsonb_build_object('count', v_n)); END IF;
  DELETE FROM app.selfie_codes WHERE expires_at < now();
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION app.provider_files_purge() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.provider_files_purge() TO ghayarly_app;

-- Pictures go with the account, also when the profile row itself is kept for payout records.
CREATE FUNCTION app.provider_files_forget_deleted_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  DELETE FROM app.provider_files WHERE provider_user_id = NEW.user_id;
  DELETE FROM app.selfie_codes WHERE user_id = NEW.user_id;
  RETURN NEW;
END $$;
CREATE TRIGGER account_deletions_provider_files AFTER INSERT ON app.account_deletions
  FOR EACH ROW EXECUTE FUNCTION app.provider_files_forget_deleted_account();

-- ------------------------------------------------------------------ AI second look (off)
INSERT INTO app.feature_flags (key, enabled, risk, requires_regulatory_evidence, description) VALUES
  ('staff.paper_check', false, 'MEDIUM', false, 'AI second look at the papers of a doctor or nurse who applies. It only advises the reviewer and can never approve anyone. Needs a provider key, a budget and approval to send personal data to that provider.');
-- Chosen, priced and data-approved in the AI console like every other route. Called by reviewers only (never ai_reserve).
INSERT INTO app.ai_routes (key, description, feature_flag, metric, max_output_tokens, carries_patient_data, required_capability, require_clinical_approval, max_concurrent_per_user) VALUES
  ('staff.paper_check', 'Looks at pictures of a clinician''s papers for signs of editing or generation and for mismatches with what was typed. Advice for the reviewer only.',
   'staff.paper_check', 'ANALYSES', 3000, true, 'VISION', false, 1);
INSERT INTO app.ai_route_candidates (route_key, tier, model, priority, effort)
SELECT 'staff.paper_check', 'PREMIUM', m.id, x.priority, 'medium'
FROM (VALUES ('ANTHROPIC'::app.ai_provider, 'claude-opus-5-5', 10), ('ANTHROPIC'::app.ai_provider, 'claude-sonnet-5-5', 20), ('SIMULATED'::app.ai_provider, NULL, 90)) AS x(provider, model_id, priority)
JOIN app.ai_models m ON m.provider = x.provider AND (x.model_id IS NULL OR m.model_id = x.model_id)
WHERE 'VISION' = ANY (m.capabilities)
ON CONFLICT DO NOTHING;

CREATE TABLE app.provider_ai_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_user_id text NOT NULL REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'DONE', 'FAILED')),
  provider app.ai_provider NOT NULL,
  model_id text NOT NULL,
  served_model text,
  -- Validated by the API before it is stored; NULL when the answer was unusable.
  result jsonb,
  error text CHECK (error IS NULL OR length(error) <= 60),
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cost_micros bigint NOT NULL DEFAULT 0,
  requested_by_user_id text REFERENCES auth."user" ("id") ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz
);
CREATE INDEX provider_ai_checks_idx ON app.provider_ai_checks (provider_user_id, created_at DESC);
ALTER TABLE app.provider_ai_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY provider_ai_checks_select ON app.provider_ai_checks FOR SELECT TO ghayarly_app USING (app.has_permission('provider.verification.decide'));
GRANT SELECT ON app.provider_ai_checks TO ghayarly_app;

/** Why the AI look is not available right now, or NULL when it is. */
CREATE FUNCTION app.provider_ai_check_blocked(p_configured app.ai_provider[]) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT CASE
    WHEN NOT app.has_permission('provider.verification.decide') THEN 'NOT_ALLOWED'
    WHEN NOT (SELECT enabled FROM app.feature_flags WHERE key = 'staff.paper_check') THEN 'FEATURE_DISABLED'
    WHEN NOT (SELECT enabled FROM app.ai_routes WHERE key = 'staff.paper_check') THEN 'AI_ROUTE_DISABLED'
    WHEN NOT EXISTS (SELECT 1 FROM app.ai_route_candidates_for('staff.paper_check', 'PREMIUM', app.ai_usable_providers(p_configured), 'ANY', 'ANY', false)) THEN 'AI_NO_ELIGIBLE_MODEL'
    WHEN NOT EXISTS (SELECT 1 FROM app.ai_route_candidates_for('staff.paper_check', 'PREMIUM', app.ai_usable_providers(p_configured), 'ANY', 'ANY', false) WHERE NOT paid)
         AND (SELECT monthly_limit_micros FROM app.ai_budget) IS NULL THEN 'AI_BUDGET_NOT_SET'
    WHEN NOT EXISTS (SELECT 1 FROM app.ai_route_candidates_for('staff.paper_check', 'PREMIUM', app.ai_usable_providers(p_configured), 'ANY', 'ANY', false) WHERE NOT paid)
         AND app.ai_month_spend() >= (SELECT monthly_limit_micros FROM app.ai_budget) THEN 'AI_BUDGET_EXHAUSTED'
  END
$$;

CREATE FUNCTION app.provider_ai_check_start(p_user text, p_configured app.ai_provider[])
RETURNS TABLE (check_id uuid, provider app.ai_provider, model_id text, effort text, max_output_tokens int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_blocked text := app.provider_ai_check_blocked(p_configured);
  v_budget_ok boolean;
  v_id uuid;
  v_provider app.ai_provider;
  v_model text;
  v_effort text;
BEGIN
  IF v_blocked = 'NOT_ALLOWED' OR p_user = app.current_user_id() THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF v_blocked IS NOT NULL THEN RAISE EXCEPTION '%', v_blocked USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('provider_ai_check:' || p_user, 0));
  IF NOT EXISTS (SELECT 1 FROM app.provider_files WHERE provider_user_id = p_user) THEN RAISE EXCEPTION 'PAPERS_MISSING' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM app.provider_ai_checks WHERE provider_user_id = p_user AND status = 'RUNNING' AND created_at > clock_timestamp() - interval '10 minutes') THEN
    RAISE EXCEPTION 'AI_CHECK_RUNNING' USING ERRCODE = 'P0001';
  END IF;
  v_budget_ok := coalesce(app.ai_month_spend() < (SELECT monthly_limit_micros FROM app.ai_budget), false);
  SELECT c.provider, c.model_id, c.effort INTO v_provider, v_model, v_effort
    FROM app.ai_route_candidates_for('staff.paper_check', 'PREMIUM', app.ai_usable_providers(p_configured), 'ANY', 'ANY', false) WITH ORDINALITY AS c(model, provider, model_id, effort, paid, ord)
    WHERE NOT c.paid OR v_budget_ok ORDER BY c.ord LIMIT 1;
  INSERT INTO app.provider_ai_checks (provider_user_id, provider, model_id, requested_by_user_id)
    VALUES (p_user, v_provider, v_model, app.current_user_id()) RETURNING id INTO v_id;
  PERFORM app.write_audit('provider.ai_check.started', 'provider', p_user, NULL, jsonb_build_object('provider', v_provider, 'model', v_model));
  RETURN QUERY SELECT v_id, v_provider, v_model, v_effort, r.max_output_tokens FROM app.ai_routes r WHERE r.key = 'staff.paper_check';
END $$;

CREATE FUNCTION app.provider_ai_check_finish(p_id uuid, p_result jsonb, p_error text, p_served text, p_input int, p_output int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE c app.provider_ai_checks;
BEGIN
  SELECT * INTO c FROM app.provider_ai_checks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR c.status <> 'RUNNING' OR c.requested_by_user_id IS DISTINCT FROM app.current_user_id() THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  UPDATE app.provider_ai_checks SET status = CASE WHEN p_result IS NULL THEN 'FAILED' ELSE 'DONE' END, result = p_result, error = left(p_error, 60),
    served_model = p_served, input_tokens = coalesce(p_input, 0), output_tokens = coalesce(p_output, 0), finished_at = clock_timestamp(),
    cost_micros = coalesce((SELECT ceil((coalesce(p_input, 0)::numeric * coalesce(m.input_price_micros, 0) + coalesce(p_output, 0)::numeric * coalesce(m.output_price_micros, 0)) / 1000000)
                            FROM app.ai_models m WHERE m.provider = c.provider AND m.model_id = c.model_id), 0)
  WHERE id = p_id;
END $$;

-- The company's monthly AI spend counts these checks too.
CREATE OR REPLACE FUNCTION app.ai_month_spend() RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT (SELECT coalesce(sum(cost_micros), 0) FROM app.ai_usage
          WHERE reserved_at >= date_trunc('month', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo')
       + (SELECT coalesce(sum(cost_micros), 0) FROM app.ai_eval_runs
          WHERE started_at >= date_trunc('month', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo')
       + (SELECT coalesce(sum(cost_micros), 0) FROM app.provider_ai_checks
          WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo')
$$;

REVOKE ALL ON FUNCTION app.provider_ai_check_blocked(app.ai_provider[]), app.provider_ai_check_start(text, app.ai_provider[]),
  app.provider_ai_check_finish(uuid, jsonb, text, text, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.provider_ai_check_blocked(app.ai_provider[]), app.provider_ai_check_start(text, app.ai_provider[]),
  app.provider_ai_check_finish(uuid, jsonb, text, text, int, int) TO ghayarly_app;
