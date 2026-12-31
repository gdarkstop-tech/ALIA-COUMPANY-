-- 0040 — No doctor or nurse without a picture (ADR 0034).
--
-- The picture patients see is part of the application: it is asked for before sending, checked again before every
-- approval, seen by the reviewer beside the picture of the person holding their ID, and can be changed but not taken
-- away while the application is with us or approved.

-- As in 0038, plus the picture patients see.
CREATE OR REPLACE FUNCTION app.provider_missing_papers(p_user text, p_type app.provider_type) RETURNS text[]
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
    UNION ALL
    SELECT 101, 'PHOTO'
    WHERE NOT EXISTS (SELECT 1 FROM app.profile_photos f WHERE f.user_id = p_user)
  ) x
$$;

-- A reviewer may read it before the approval, and the guard below asks for it. Runs as the owner because the table
-- shows a picture only to its owner, to reviewers and, once approved, to everyone signed in.
CREATE FUNCTION app.has_profile_photo(p_user text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM app.profile_photos WHERE user_id = p_user)
$$;
REVOKE ALL ON FUNCTION app.has_profile_photo(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.has_profile_photo(text) TO ghayarly_app;

DROP POLICY profile_photos_select ON app.profile_photos;
CREATE POLICY profile_photos_select ON app.profile_photos FOR SELECT TO ghayarly_app
  USING (user_id = app.current_user_id()
         OR (app.current_user_id() IS NOT NULL
             AND EXISTS (SELECT 1 FROM app.provider_profiles p WHERE p.user_id = profile_photos.user_id
                         AND (p.verification_status = 'APPROVED' OR app.has_permission('provider.verification.review')))));

DO $do$
DECLARE
  v text := pg_get_functiondef('app.provider_profiles_guard()'::regprocedure);
  v_new text;
BEGIN
  v_new := replace(v, '      NEW.verified_at := now();',
    '      IF NOT app.has_profile_photo(NEW.user_id) THEN
        RAISE EXCEPTION ''PAPERS_MISSING'' USING ERRCODE = ''P0001'', DETAIL = ''PHOTO'';
      END IF;
      NEW.verified_at := now();');
  IF v_new = v THEN RAISE EXCEPTION 'provider_profiles_guard was not what this migration expects'; END IF;
  EXECUTE v_new;
END $do$;

-- Changing it is always possible; taking it away is not, while patients or the reviewer rely on it.
CREATE FUNCTION app.profile_photos_keep() RETURNS trigger
LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
BEGIN
  IF current_user = 'ghayarly_app'
     AND EXISTS (SELECT 1 FROM app.provider_profiles p WHERE p.user_id = OLD.user_id AND p.verification_status IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED')) THEN
    RAISE EXCEPTION 'PHOTO_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER profile_photos_keep BEFORE DELETE ON app.profile_photos FOR EACH ROW EXECUTE FUNCTION app.profile_photos_keep();
