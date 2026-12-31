-- ADR 0040: after a visit's hour the clinician is asked once, wherever they are in the app: did it happen?
--   * "did not come" is recorded only with its reason, which the patient can read and contest;
--   * a clinician who could not receive the patient says so: the patient gets the money back (0043), as for home visits;
--   * a wrong answer can be put right for a day, as long as the patient has not reviewed the visit.
CREATE OR REPLACE FUNCTION app.appointment_progress(p_id uuid, p_action text, p_reason text, p_category text)
RETURNS app.appointment_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  a app.appointments%ROWTYPE;
  v_to app.appointment_status;
  v_home boolean;
  v_reason text := left(nullif(btrim(p_reason), ''), 500);
BEGIN
  SELECT * INTO a FROM app.appointments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR a.provider_user_id IS DISTINCT FROM app.current_user_id() THEN RAISE EXCEPTION 'APPOINTMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  v_home := a.kind IN ('DOCTOR_HOME_VISIT', 'NURSE_HOME_VISIT');
  IF p_action = 'START' AND v_home AND a.status = 'CONFIRMED' AND now() >= a.starts_at - interval '2 hours' THEN
    v_to := 'IN_PROGRESS';
    UPDATE app.appointments SET status = v_to, started_at = clock_timestamp() WHERE id = p_id;
    PERFORM app.appointment_log(p_id, 'PROVIDER', 'STARTED', a.status, v_to, NULL, NULL, NULL);
  ELSIF p_action = 'COMPLETE' AND ((a.status IN ('CONFIRMED', 'IN_PROGRESS') AND now() >= a.starts_at) OR (a.status = 'NO_SHOW' AND app.visit_correctable(p_id))) THEN
    v_to := 'COMPLETED';
    UPDATE app.appointments SET status = v_to, completed_at = clock_timestamp(), status_reason = CASE WHEN a.status = 'NO_SHOW' THEN NULL ELSE status_reason END WHERE id = p_id;
    UPDATE app.provider_profiles SET completed_visits = completed_visits + 1 WHERE user_id = a.provider_user_id;
    PERFORM app.appointment_log(p_id, 'PROVIDER', 'COMPLETED', a.status, v_to, NULL, NULL, NULL);
  ELSIF p_action = 'NO_SHOW' AND ((a.status = 'CONFIRMED' AND now() >= a.starts_at + interval '15 minutes') OR (a.status = 'COMPLETED' AND app.visit_correctable(p_id))) THEN
    IF v_reason IS NULL OR length(v_reason) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = 'P0001'; END IF;
    v_to := 'NO_SHOW';
    UPDATE app.appointments SET status = v_to, status_reason = v_reason, completed_at = NULL WHERE id = p_id;
    IF a.status = 'COMPLETED' THEN UPDATE app.provider_profiles SET completed_visits = greatest(0, completed_visits - 1) WHERE user_id = a.provider_user_id; END IF;
    PERFORM app.appointment_log(p_id, 'PROVIDER', 'NO_SHOW', a.status, v_to, NULL, NULL, v_reason);
  ELSIF p_action = 'FAIL' AND a.status IN ('CONFIRMED', 'IN_PROGRESS')
    AND ((v_home AND now() >= a.starts_at - interval '2 hours') OR (NOT v_home AND now() >= a.starts_at AND p_category = 'PROVIDER_UNABLE')) THEN
    IF p_category IS NULL THEN RAISE EXCEPTION 'CATEGORY_REQUIRED' USING ERRCODE = 'P0001'; END IF;
    v_to := 'VISIT_FAILED';
    UPDATE app.appointments SET status = v_to, failure_category = p_category, status_reason = v_reason WHERE id = p_id;
    PERFORM app.appointment_log(p_id, 'PROVIDER', 'VISIT_FAILED', a.status, v_to, NULL, NULL, v_reason);
    PERFORM app.open_incident('VISIT_FAILED', CASE WHEN p_category IN ('UNSAFE_ENVIRONMENT', 'CLINICAL_ESCALATION') THEN 'HIGH' ELSE 'MEDIUM' END, 'CARE',
      'Visit ' || a.reference || ' could not be completed', 'Category: ' || p_category, 'appointment', p_id);
  ELSE
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
  END IF;
  RETURN v_to;
END $$;

-- For a day after it was closed, and only while no review stands on it (a review says the visit happened).
CREATE FUNCTION app.visit_correctable(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM app.appointments a WHERE a.id = p_id AND a.status IN ('COMPLETED', 'NO_SHOW') AND a.provider_user_id = app.current_user_id()
      AND (SELECT max(e.created_at) FROM app.appointment_events e WHERE e.appointment_id = a.id AND e.to_status = a.status) > now() - interval '24 hours')
    AND NOT EXISTS (SELECT 1 FROM app.provider_reviews r WHERE r.appointment_id = p_id)
$$;
REVOKE ALL ON FUNCTION app.visit_correctable(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.visit_correctable(uuid) TO ghayarly_app;
