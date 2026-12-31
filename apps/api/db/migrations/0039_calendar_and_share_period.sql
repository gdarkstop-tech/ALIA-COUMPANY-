-- 0039 — A calendar for booking, and a share that covers chosen days (ADR 0033).
--
--   * provider_days: for each day, whether it can be booked, is taken up, or is not worked. Only counts leave the
--     database: nobody learns who booked or what for.
--   * A person shares everything, or only the readings, confirmed lab results and wound photos of chosen days.
--     Allergies, conditions and medicines always go with a share: a clinician who does not see that something was left
--     out could harm the person. The period is enforced by the row policies, not by the API.

-- ------------------------------------------------------------------ the days of a provider
CREATE FUNCTION app.provider_days(p_provider text, p_duration int, p_from date, p_days int)
RETURNS TABLE (day date, state text, free int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  WITH d AS (
    SELECT g::date AS day FROM generate_series(p_from::timestamp, (p_from + (p_days - 1))::timestamp, interval '1 day') AS g
    WHERE p_days BETWEEN 1 AND 62 AND p_duration BETWEEN 10 AND 720
  ),
  open_times AS (
    SELECT (s.starts_at AT TIME ZONE 'Africa/Cairo')::date AS day, count(*)::int AS n
    FROM app.provider_slots(p_provider, p_duration, p_from, p_days) s GROUP BY 1
  ),
  -- Days on which the provider works at a time that can still be booked, whether or not someone has taken it.
  worked AS (
    SELECT DISTINCT d.day
    FROM d
    JOIN app.provider_profiles p ON p.user_id = p_provider AND (p.away_until IS NULL OR d.day > p.away_until)
    JOIN app.provider_working_hours h ON h.provider_user_id = p_provider AND h.weekday = extract(dow FROM d.day)::int
    CROSS JOIN LATERAL generate_series(h.start_minute::int, h.end_minute::int - p_duration, p_duration) AS m
    CROSS JOIN LATERAL (SELECT (d.day + make_interval(mins => m)) AT TIME ZONE 'Africa/Cairo' AS s) AS at
    WHERE app.provider_booking_block(p_provider) IS NULL
      AND at.s >= now() + interval '2 hours' AND at.s < now() + interval '60 days'
      AND NOT EXISTS (SELECT 1 FROM app.provider_time_off t WHERE t.provider_user_id = p_provider
                      AND t.period && tstzrange(at.s, at.s + make_interval(mins => p_duration), '[)'))
  )
  SELECT d.day, CASE WHEN o.n > 0 THEN 'OPEN' WHEN w.day IS NOT NULL THEN 'FULL' ELSE 'OFF' END, coalesce(o.n, 0)
  FROM d LEFT JOIN open_times o USING (day) LEFT JOIN worked w USING (day) ORDER BY d.day
$$;
REVOKE ALL ON FUNCTION app.provider_days(text, int, date, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.provider_days(text, int, date, int) TO ghayarly_app;

-- ------------------------------------------------------------------ the days a share covers
ALTER TABLE app.care_shares
  ADD COLUMN records_from date,
  ADD COLUMN records_to date,
  ADD CONSTRAINT records_period CHECK ((records_from IS NULL) = (records_to IS NULL) AND records_from <= records_to);
COMMENT ON COLUMN app.care_shares.records_from IS 'First and last day (Cairo) of the readings, lab results and wound photos that are shared; both empty = everything.';

/** A live share from this profile to the caller that covers this day. */
CREATE FUNCTION app.care_covers(p_patient uuid, p_day date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT app.has_care_access(p_patient) AND EXISTS (
    SELECT 1 FROM app.care_shares s WHERE s.patient_id = p_patient AND s.provider_user_id = app.current_user_id() AND s.status = 'ACTIVE'
      AND (s.records_from IS NULL OR p_day BETWEEN s.records_from AND s.records_to))
$$;
REVOKE ALL ON FUNCTION app.care_covers(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.care_covers(uuid, date) TO ghayarly_app;

DROP POLICY health_observations_care_select ON app.health_observations;
CREATE POLICY health_observations_care_select ON app.health_observations FOR SELECT TO ghayarly_app
  USING (app.care_covers(patient_id, app.wound_local_date(measured_at)));
DROP POLICY lab_results_care_select ON app.lab_results;
CREATE POLICY lab_results_care_select ON app.lab_results FOR SELECT TO ghayarly_app
  USING (review_status = 'CONFIRMED' AND app.care_covers(patient_id, coalesce(observed_on, app.wound_local_date(created_at))));

-- Wound photos and notes: also those the clinician added.
DROP POLICY wound_images_select ON app.wound_images;
CREATE POLICY wound_images_select ON app.wound_images FOR SELECT TO ghayarly_app
  USING (status = 'STORED' AND (app.can_view_patient(patient_id)
         OR (app.has_care_wound_access(patient_id) AND (uploaded_by_user_id = app.current_user_id() OR app.care_covers(patient_id, app.wound_local_date(captured_at))))));
DROP POLICY wound_observations_select ON app.wound_observations;
CREATE POLICY wound_observations_select ON app.wound_observations FOR SELECT TO ghayarly_app
  USING (app.can_view_patient(patient_id)
         OR (app.has_care_wound_access(patient_id) AND (author_user_id = app.current_user_id() OR app.care_covers(patient_id, observed_on))));

DROP FUNCTION app.care_share_grant(uuid, text, int, boolean);
CREATE FUNCTION app.care_share_grant(p_patient uuid, p_provider text, p_days int, p_ai boolean, p_from date DEFAULT NULL, p_to date DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_id uuid;
  v_test boolean;
  v_pp app.provider_profiles;
BEGIN
  IF NOT app.can_administer_patient(p_patient) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF NOT app.has_current_consent('HEALTH_DATA_PROCESSING') THEN RAISE EXCEPTION 'HEALTH_DATA_CONSENT_REQUIRED' USING ERRCODE = '42501'; END IF;
  IF p_days NOT IN (7, 30, 90) OR (p_from IS NULL) <> (p_to IS NULL) OR p_from > p_to THEN RAISE EXCEPTION 'INVALID_VALUE' USING ERRCODE = 'P0001'; END IF;
  -- A demo profile, or anything a review / internal-test account shares, is test data.
  SELECT is_demo OR app.is_review_account() INTO v_test FROM app.patients WHERE id = p_patient;
  -- Only an approved, active clinician of the same kind: a real record never goes to a demo or
  -- internal-test clinician, and test data never goes to a real one.
  SELECT * INTO v_pp FROM app.provider_profiles WHERE user_id = p_provider AND verification_status = 'APPROVED';
  IF NOT FOUND OR app.is_test_clinician(p_provider) <> v_test OR NOT app.account_active(p_provider) OR p_provider = app.current_user_id() THEN
    RAISE EXCEPTION 'CLINICIAN_NOT_AVAILABLE' USING ERRCODE = 'P0001';
  END IF;
  UPDATE app.care_shares SET status = 'REVOKED', revoked_at = clock_timestamp(), revoked_by_user_id = app.current_user_id()
   WHERE patient_id = p_patient AND provider_user_id = p_provider AND status = 'ACTIVE';
  INSERT INTO app.care_shares (patient_id, provider_user_id, granted_by_user_id, ai_allowed, test_data, provider_type, provider_name_ar, provider_name_en, expires_at, records_from, records_to)
  VALUES (p_patient, p_provider, app.current_user_id(), coalesce(p_ai, false), v_test, v_pp.provider_type::text, v_pp.display_name_ar, v_pp.display_name_en,
          clock_timestamp() + make_interval(days => p_days), p_from, p_to) RETURNING id INTO v_id;
  PERFORM app.write_audit('patient.care_share.granted', 'care_share', v_id::text, p_patient,
    jsonb_build_object('provider', p_provider, 'days', p_days, 'aiAllowed', coalesce(p_ai, false), 'from', p_from, 'to', p_to));
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION app.care_share_grant(uuid, text, int, boolean, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.care_share_grant(uuid, text, int, boolean, date, date) TO ghayarly_app;

-- The link to a photo follows the same rule as the row.
DO $do$
DECLARE
  v text := pg_get_functiondef('app.wound_media_key(text, uuid, text, boolean)'::regprocedure);
  v_new text;
BEGIN
  v_new := replace(v, 'ELSIF app.has_care_wound_access(v_img.patient_id) THEN',
    'ELSIF app.has_care_wound_access(v_img.patient_id) AND (v_img.uploaded_by_user_id = app.current_user_id() OR app.care_covers(v_img.patient_id, app.wound_local_date(v_img.captured_at))) THEN');
  IF v_new = v THEN RAISE EXCEPTION 'wound_media_key was not what this migration expects'; END IF;
  EXECUTE v_new;
END $do$;
