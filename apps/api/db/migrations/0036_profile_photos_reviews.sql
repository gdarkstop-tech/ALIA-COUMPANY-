-- 0036 — Profile photos and verified patient reviews (ADR 0028).
--
-- Photo: one small square JPEG per person, re-encoded by the API from the pixels (no metadata). It is kept in
-- the database, not in object storage, because it is tiny and not a medical file. A clinician's photo is seen
-- by signed-in people once the clinician is verified; anyone else's photo is seen by its owner only.
--
-- Review: written only by the person who booked, only after the clinician completed the visit, one per visit.
-- The rating is computed from published reviews every time it is shown; no code path can store or edit one. The clinician reads
-- reviews with a first name only, can report one, and cannot remove it: hiding is for operations staff, audited.

-- ------------------------------------------------------------------ profile photos
CREATE TABLE app.profile_photos (
  user_id text PRIMARY KEY REFERENCES auth."user" ("id") ON DELETE CASCADE,
  -- New for every upload, so a cached copy of the previous photo is never shown.
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 100 AND 204800),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  side int NOT NULL CHECK (side BETWEEN 64 AND 512),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE app.profile_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY profile_photos_select ON app.profile_photos FOR SELECT TO ghayarly_app
  USING (user_id = app.current_user_id()
         OR (app.current_user_id() IS NOT NULL
             AND EXISTS (SELECT 1 FROM app.provider_profiles p WHERE p.user_id = profile_photos.user_id AND p.verification_status = 'APPROVED')));
CREATE POLICY profile_photos_insert ON app.profile_photos FOR INSERT TO ghayarly_app WITH CHECK (user_id = app.current_user_id());
CREATE POLICY profile_photos_update ON app.profile_photos FOR UPDATE TO ghayarly_app USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
CREATE POLICY profile_photos_delete ON app.profile_photos FOR DELETE TO ghayarly_app USING (user_id = app.current_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON app.profile_photos TO ghayarly_app;

-- ------------------------------------------------------------------ reviews
CREATE TYPE app.review_status AS ENUM ('PUBLISHED', 'HIDDEN');
CREATE TYPE app.review_report_reason AS ENUM ('ABUSIVE', 'PERSONAL_INFORMATION', 'NOT_ABOUT_THE_VISIT', 'OTHER');

CREATE TABLE app.provider_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One review per completed visit.
  appointment_id uuid NOT NULL UNIQUE REFERENCES app.appointments (id) ON DELETE CASCADE,
  provider_user_id text NOT NULL REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  author_user_id text NOT NULL REFERENCES auth."user" ("id") ON DELETE CASCADE,
  -- First name only, captured when the review is written.
  author_label text NOT NULL CHECK (length(author_label) BETWEEN 1 AND 40),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR length(btrim(comment)) BETWEEN 2 AND 600),
  status app.review_status NOT NULL DEFAULT 'PUBLISHED',
  report_reason app.review_report_reason,
  reported_at timestamptz,
  moderated_by_user_id text REFERENCES auth."user" ("id") ON DELETE SET NULL,
  moderated_at timestamptz,
  moderation_note text CHECK (moderation_note IS NULL OR length(moderation_note) <= 500),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT review_report_consistency CHECK ((report_reason IS NULL) = (reported_at IS NULL)),
  CONSTRAINT review_hidden_by_staff CHECK (status = 'PUBLISHED' OR moderated_at IS NOT NULL)
);
CREATE INDEX provider_reviews_provider_idx ON app.provider_reviews (provider_user_id, created_at DESC) WHERE status = 'PUBLISHED';
CREATE INDEX provider_reviews_reported_idx ON app.provider_reviews (reported_at) WHERE reported_at IS NOT NULL AND moderated_at IS NULL;
CREATE INDEX provider_reviews_author_idx ON app.provider_reviews (author_user_id);
CREATE TRIGGER provider_reviews_touch BEFORE UPDATE ON app.provider_reviews FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE app.provider_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY provider_reviews_select ON app.provider_reviews FOR SELECT TO ghayarly_app
  USING (author_user_id = app.current_user_id()
         OR app.has_permission('ops.read')
         OR (status = 'PUBLISHED' AND app.current_user_id() IS NOT NULL
             AND (provider_user_id = app.current_user_id()
                  OR EXISTS (SELECT 1 FROM app.provider_profiles p WHERE p.user_id = provider_user_id AND p.verification_status = 'APPROVED'))));
-- Who wrote a review and for which visit is not readable by the application role at all: the clinician must not
-- be able to work out the patient from a review. The author's own review is read through app.my_review.
GRANT SELECT (id, provider_user_id, author_label, rating, comment, status, report_reason, reported_at, moderated_at, moderation_note, is_demo, created_at, updated_at)
  ON app.provider_reviews TO ghayarly_app;

CREATE FUNCTION app.my_review(p_appointment uuid) RETURNS TABLE (id uuid, rating int, comment text, status app.review_status, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT r.id, r.rating::int, r.comment, r.status, r.created_at
  FROM app.provider_reviews r WHERE r.appointment_id = p_appointment AND r.author_user_id = app.current_user_id()
$$;

/** Creates or changes the caller's review of a visit they booked and that was completed (within 90 days). */
CREATE FUNCTION app.review_submit(p_appointment uuid, p_rating int, p_comment text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_actor text := app.current_user_id();
  a app.appointments%ROWTYPE;
  v_existing app.provider_reviews%ROWTYPE;
  v_comment text := nullif(btrim(p_comment), '');
  v_label text;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501'; END IF;
  IF NOT app.account_active(v_actor) THEN RAISE EXCEPTION 'ACCOUNT_RESTRICTED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM app.appointments WHERE id = p_appointment FOR UPDATE;
  IF NOT FOUND OR a.booked_by_user_id <> v_actor THEN RAISE EXCEPTION 'APPOINTMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF a.provider_user_id = v_actor THEN RAISE EXCEPTION 'OWN_VISIT' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'COMPLETED' THEN RAISE EXCEPTION 'VISIT_NOT_COMPLETED' USING ERRCODE = 'P0001'; END IF;
  IF a.completed_at IS NULL OR a.completed_at < clock_timestamp() - interval '90 days' THEN RAISE EXCEPTION 'REVIEW_WINDOW_CLOSED' USING ERRCODE = 'P0001'; END IF;

  SELECT * INTO v_existing FROM app.provider_reviews WHERE appointment_id = p_appointment;
  IF FOUND THEN
    IF v_existing.status = 'HIDDEN' THEN RAISE EXCEPTION 'REVIEW_HIDDEN' USING ERRCODE = 'P0001'; END IF;
    -- A changed text is a new text: an earlier staff decision on the old one no longer stands.
    UPDATE app.provider_reviews SET rating = p_rating, comment = v_comment,
      moderated_at = CASE WHEN comment IS DISTINCT FROM v_comment THEN NULL ELSE moderated_at END,
      moderated_by_user_id = CASE WHEN comment IS DISTINCT FROM v_comment THEN NULL ELSE moderated_by_user_id END
    WHERE id = v_existing.id;
    v_id := v_existing.id;
  ELSE
    SELECT left(split_part(btrim(display_name), ' ', 1), 40) INTO v_label FROM app.user_profiles WHERE user_id = v_actor;
    INSERT INTO app.provider_reviews (appointment_id, provider_user_id, author_user_id, author_label, rating, comment, is_demo)
    VALUES (p_appointment, a.provider_user_id, v_actor, coalesce(nullif(v_label, ''), '—'), p_rating, v_comment,
            (SELECT is_demo FROM app.provider_profiles WHERE user_id = a.provider_user_id))
    RETURNING id INTO v_id;
  END IF;
  PERFORM app.write_audit('review.submitted', 'provider_review', v_id::text, NULL, jsonb_build_object('rating', p_rating, 'changed', v_existing.id IS NOT NULL));
  RETURN v_id;
END $$;

CREATE FUNCTION app.review_delete(p_appointment uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  DELETE FROM app.provider_reviews WHERE appointment_id = p_appointment AND author_user_id = app.current_user_id() RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN false; END IF;
  PERFORM app.write_audit('review.deleted', 'provider_review', v_id::text, NULL, '{}'::jsonb);
  RETURN true;
END $$;

/** The clinician asks staff to look at a review. It stays visible until staff decide. */
CREATE FUNCTION app.review_report(p_review uuid, p_reason app.review_report_reason) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r app.provider_reviews%ROWTYPE;
BEGIN
  SELECT * INTO r FROM app.provider_reviews WHERE id = p_review FOR UPDATE;
  IF NOT FOUND OR r.provider_user_id IS DISTINCT FROM app.current_user_id() OR r.status <> 'PUBLISHED' THEN RAISE EXCEPTION 'REVIEW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  -- Staff already looked at this text and kept it.
  IF r.moderated_at IS NOT NULL THEN RAISE EXCEPTION 'REVIEW_ALREADY_CHECKED' USING ERRCODE = 'P0001'; END IF;
  UPDATE app.provider_reviews SET report_reason = p_reason, reported_at = clock_timestamp() WHERE id = p_review;
  PERFORM app.write_audit('review.reported', 'provider_review', p_review::text, NULL, jsonb_build_object('reason', p_reason));
END $$;

CREATE FUNCTION app.review_moderate(p_review uuid, p_hide boolean, p_note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r app.provider_reviews%ROWTYPE;
BEGIN
  IF NOT app.has_permission('ops.manage') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM app.provider_reviews WHERE id = p_review FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REVIEW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF r.provider_user_id = app.current_user_id() OR r.author_user_id = app.current_user_id() THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF p_hide AND coalesce(length(btrim(p_note)), 0) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  UPDATE app.provider_reviews SET status = CASE WHEN p_hide THEN 'HIDDEN' ELSE 'PUBLISHED' END::app.review_status,
    moderated_at = clock_timestamp(), moderated_by_user_id = app.current_user_id(), moderation_note = left(nullif(btrim(p_note), ''), 500)
  WHERE id = p_review;
  PERFORM app.write_audit(CASE WHEN p_hide THEN 'review.hidden' ELSE 'review.kept' END, 'provider_review', p_review::text, NULL,
                          jsonb_build_object('note', p_note, 'reportReason', r.report_reason));
END $$;

REVOKE ALL ON FUNCTION app.my_review(uuid), app.review_submit(uuid, int, text), app.review_delete(uuid),
  app.review_report(uuid, app.review_report_reason), app.review_moderate(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.my_review(uuid), app.review_submit(uuid, int, text), app.review_delete(uuid),
  app.review_report(uuid, app.review_report_reason), app.review_moderate(uuid, boolean, text) TO ghayarly_app;

-- ------------------------------------------------------------------ account deletion
-- The person's photo and the reviews they wrote go with the account.
CREATE FUNCTION app.photos_reviews_forget_deleted_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  DELETE FROM app.profile_photos WHERE user_id = NEW.user_id;
  DELETE FROM app.provider_reviews WHERE author_user_id = NEW.user_id;
  RETURN NEW;
END $$;
CREATE TRIGGER account_deletions_photos_reviews AFTER INSERT ON app.account_deletions
  FOR EACH ROW EXECUTE FUNCTION app.photos_reviews_forget_deleted_account();
