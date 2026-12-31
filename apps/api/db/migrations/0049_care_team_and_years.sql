-- ADR 0041: a doctor and a nurse who look after the same patient know of each other; a year with us counts.

-- ------------------------------------------------------------------ 1. years of experience grow by themselves
-- What is stored is what the clinician said, and when. What is shown is that plus the full years since.
ALTER TABLE app.provider_profiles ADD COLUMN experience_set_on date;
UPDATE app.provider_profiles SET experience_set_on = (created_at AT TIME ZONE 'Africa/Cairo')::date;
ALTER TABLE app.provider_profiles ALTER COLUMN experience_set_on SET NOT NULL, ALTER COLUMN experience_set_on SET DEFAULT (now() AT TIME ZONE 'Africa/Cairo')::date;

CREATE FUNCTION app.years_since(p_day date) RETURNS int
LANGUAGE sql STABLE SET search_path = app, pg_temp AS $$
  SELECT greatest(0, extract(year FROM age((now() AT TIME ZONE 'Africa/Cairo')::date, p_day))::int)
$$;
CREATE FUNCTION app.experience_now(p_years int, p_set_on date) RETURNS int
LANGUAGE sql STABLE SET search_path = app, pg_temp AS $$ SELECT least(70, p_years + app.years_since(p_set_on)) $$;

CREATE FUNCTION app.provider_experience_dated() RETURNS trigger
LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
BEGIN
  IF current_user <> 'ghayarly_app' THEN RETURN NEW; END IF;
  -- The date is ours: it moves only with a new number.
  NEW.experience_set_on := CASE WHEN TG_OP = 'INSERT' OR NEW.years_experience <> OLD.years_experience THEN (now() AT TIME ZONE 'Africa/Cairo')::date ELSE OLD.experience_set_on END;
  RETURN NEW;
END $$;
CREATE TRIGGER provider_profiles_experience BEFORE INSERT OR UPDATE ON app.provider_profiles FOR EACH ROW EXECUTE FUNCTION app.provider_experience_dated();

-- ------------------------------------------------------------------ 2. the number for colleagues
-- Not a column of the profile: profiles are readable by patients, this is not.
CREATE TABLE app.provider_colleague_phones (
  provider_user_id text PRIMARY KEY REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app.provider_colleague_phones ENABLE ROW LEVEL SECURITY;
CREATE POLICY colleague_phones_own ON app.provider_colleague_phones FOR ALL TO ghayarly_app
  USING (provider_user_id = app.current_user_id()) WITH CHECK (provider_user_id = app.current_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON app.provider_colleague_phones TO ghayarly_app;

-- ------------------------------------------------------------------ 3. who looks after a patient now
ALTER TABLE app.patients ADD COLUMN care_team_visible boolean NOT NULL DEFAULT true;

-- The one they deal with now, not an earlier one: a visit going on, then the next paid one, then the last one done lately.
CREATE FUNCTION app.current_clinician(p_patient uuid, p_type app.provider_type)
RETURNS TABLE (user_id text, name_ar text, name_en text, photo_id uuid, phone text, visit_at timestamptz, visit_status app.appointment_status)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT p.user_id, p.display_name_ar, p.display_name_en, (SELECT ph.id FROM app.profile_photos ph WHERE ph.user_id = p.user_id),
         (SELECT c.phone FROM app.provider_colleague_phones c WHERE c.provider_user_id = p.user_id), a.starts_at, a.status
  FROM app.appointments a JOIN app.provider_profiles p ON p.user_id = a.provider_user_id
  WHERE a.patient_id = p_patient AND p.provider_type = p_type AND p.verification_status = 'APPROVED' AND app.account_active(p.user_id)
    AND (a.status = 'IN_PROGRESS'
      OR (a.status = 'CONFIRMED' AND a.ends_at > now() - interval '1 day' AND (a.price_piasters = 0 OR a.payment_status IN ('PAID', 'SETTLED')))
      OR (a.status = 'COMPLETED' AND a.starts_at > now() - CASE p_type WHEN 'NURSE' THEN interval '30 days' ELSE interval '90 days' END))
  ORDER BY CASE a.status WHEN 'IN_PROGRESS' THEN 0 WHEN 'CONFIRMED' THEN 1 ELSE 2 END, CASE WHEN a.status = 'CONFIRMED' THEN a.starts_at END, a.starts_at DESC
  LIMIT 1
$$;

-- The caller looks after this patient: a live share of the record, or an accepted visit that is ahead, going on or lately done.
CREATE FUNCTION app.treats_patient(p_patient uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM app.provider_profiles WHERE user_id = app.current_user_id() AND verification_status = 'APPROVED') AND app.account_active(app.current_user_id())
    AND (app.has_care_access(p_patient) OR EXISTS (
      SELECT 1 FROM app.appointments a WHERE a.patient_id = p_patient AND a.provider_user_id = app.current_user_id()
        AND (a.status = 'IN_PROGRESS' OR (a.status = 'CONFIRMED' AND a.ends_at > now() - interval '7 days') OR (a.status = 'COMPLETED' AND a.starts_at > now() - interval '90 days'))))
$$;

CREATE TABLE app.nurse_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES app.patients (id) ON DELETE CASCADE,
  doctor_user_id text NOT NULL REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  nurse_user_id text NOT NULL REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  note text CHECK (note IS NULL OR length(note) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz
);
CREATE UNIQUE INDEX nurse_recommendations_one_open ON app.nurse_recommendations (patient_id, doctor_user_id) WHERE closed_at IS NULL;
ALTER TABLE app.nurse_recommendations ENABLE ROW LEVEL SECURITY;
CREATE POLICY nurse_recommendations_select ON app.nurse_recommendations FOR SELECT TO ghayarly_app
  USING (app.can_view_patient(patient_id) OR doctor_user_id = app.current_user_id());
GRANT SELECT ON app.nurse_recommendations TO ghayarly_app;

/* What the caller may know about who looks after a patient:
     - the patient (and whoever manages the profile): both, without the numbers colleagues gave each other;
     - a doctor who treats them: the nurse; a nurse who treats them: the doctor; with the number, unless the patient said no;
     - nobody else: the patient does not exist for them. */
CREATE FUNCTION app.care_team(p_patient uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_me text := app.current_user_id();
  v_type app.provider_type;
  v_family boolean := app.can_view_patient(p_patient);
  v_visible boolean;
  v_nurse jsonb;
  v_doctor jsonb;
  v_rec jsonb;
BEGIN
  IF NOT v_family THEN
    IF NOT app.treats_patient(p_patient) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    SELECT provider_type INTO v_type FROM app.provider_profiles WHERE user_id = v_me;
  END IF;
  SELECT care_team_visible INTO v_visible FROM app.patients WHERE id = p_patient;
  IF v_family OR v_visible THEN
    IF v_family OR v_type = 'DOCTOR' THEN SELECT to_jsonb(c) INTO v_nurse FROM app.current_clinician(p_patient, 'NURSE') c; END IF;
    IF v_family OR v_type = 'NURSE' THEN SELECT to_jsonb(c) INTO v_doctor FROM app.current_clinician(p_patient, 'DOCTOR') c; END IF;
    IF v_family THEN v_nurse := v_nurse - 'phone'; v_doctor := v_doctor - 'phone'; END IF;
  END IF;
  -- Open until the patient closes it, or books that nurse.
  SELECT jsonb_build_object('id', r.id, 'nurse_user_id', r.nurse_user_id, 'nurse_name_ar', n.display_name_ar, 'nurse_name_en', n.display_name_en,
      'nurse_photo_id', (SELECT ph.id FROM app.profile_photos ph WHERE ph.user_id = n.user_id), 'doctor_name_ar', d.display_name_ar, 'doctor_name_en', d.display_name_en,
      'note', r.note, 'created_at', r.created_at)
    INTO v_rec
    FROM app.nurse_recommendations r JOIN app.provider_profiles n ON n.user_id = r.nurse_user_id JOIN app.provider_profiles d ON d.user_id = r.doctor_user_id
    WHERE r.patient_id = p_patient AND r.closed_at IS NULL AND (v_family OR r.doctor_user_id = v_me) AND n.verification_status = 'APPROVED' AND app.account_active(n.user_id)
      AND NOT EXISTS (SELECT 1 FROM app.appointments a WHERE a.patient_id = p_patient AND a.provider_user_id = r.nurse_user_id AND a.requested_at > r.created_at AND a.status IN ('REQUESTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'))
    ORDER BY r.created_at DESC LIMIT 1;
  RETURN jsonb_build_object('viewer', CASE WHEN v_family THEN 'PATIENT' ELSE v_type::text END, 'visible', v_visible, 'nurse', v_nurse, 'doctor', v_doctor, 'recommendation', v_rec);
END $$;

CREATE FUNCTION app.care_team_set_visible(p_patient uuid, p_visible boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NOT app.can_administer_patient(p_patient) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  UPDATE app.patients SET care_team_visible = p_visible WHERE id = p_patient;
  PERFORM app.write_audit('patient.care_team.visibility', 'patient', p_patient::text, p_patient, jsonb_build_object('visible', p_visible));
END $$;

CREATE FUNCTION app.nurse_recommend(p_patient uuid, p_nurse text, p_note text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_me text := app.current_user_id();
  v_id uuid;
BEGIN
  IF NOT app.treats_patient(p_patient) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM app.provider_profiles WHERE user_id = v_me AND provider_type = 'DOCTOR') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  -- An approved nurse with an active account, of the same kind as the doctor: test people never meet real ones.
  IF NOT EXISTS (SELECT 1 FROM app.provider_profiles WHERE user_id = p_nurse AND provider_type = 'NURSE' AND verification_status = 'APPROVED')
     OR NOT app.account_active(p_nurse) OR app.is_test_clinician(p_nurse) <> app.is_test_clinician(v_me) THEN RAISE EXCEPTION 'CLINICIAN_NOT_AVAILABLE' USING ERRCODE = 'P0001'; END IF;
  UPDATE app.nurse_recommendations SET closed_at = clock_timestamp() WHERE patient_id = p_patient AND doctor_user_id = v_me AND closed_at IS NULL;
  INSERT INTO app.nurse_recommendations (patient_id, doctor_user_id, nurse_user_id, note) VALUES (p_patient, v_me, p_nurse, nullif(btrim(p_note), '')) RETURNING id INTO v_id;
  PERFORM app.write_audit('care.nurse.recommended', 'nurse_recommendation', v_id::text, p_patient, jsonb_build_object('nurse', p_nurse));
  RETURN v_id;
END $$;

-- By the patient, or by the doctor who wrote it.
CREATE FUNCTION app.nurse_recommendation_close(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r app.nurse_recommendations;
BEGIN
  SELECT * INTO r FROM app.nurse_recommendations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR NOT (app.can_view_patient(r.patient_id) OR r.doctor_user_id = app.current_user_id()) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  UPDATE app.nurse_recommendations SET closed_at = coalesce(closed_at, clock_timestamp()) WHERE id = p_id;
  PERFORM app.write_audit('care.nurse.recommendation_closed', 'nurse_recommendation', p_id::text, r.patient_id, NULL);
END $$;

-- ------------------------------------------------------------------ 4. a year with us
CREATE TYPE app.member_kind AS ENUM ('PATIENT', 'DOCTOR', 'NURSE');

-- An approved clinician counts from the day they joined as one; anyone else from the day of the account.
CREATE FUNCTION app.membership() RETURNS TABLE (kind app.member_kind, since date, years int, experience_said int, experience_now int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT m.kind, m.since, app.years_since(m.since), m.said, m.now_years FROM (
    SELECT coalesce(p.provider_type::text, 'PATIENT')::app.member_kind AS kind,
           (coalesce(p.created_at, u."createdAt") AT TIME ZONE 'Africa/Cairo')::date AS since,
           p.years_experience AS said, app.experience_now(p.years_experience, p.experience_set_on) AS now_years
    FROM auth."user" u LEFT JOIN app.provider_profiles p ON p.user_id = u.id AND p.verification_status = 'APPROVED'
    WHERE u.id = app.current_user_id()) m
$$;

-- A discount may be for members of so many years, and for one kind of member. Same table, same rules, same console page.
ALTER TABLE app.discounts ADD COLUMN min_years int CHECK (min_years BETWEEN 1 AND 20), ADD COLUMN audience app.member_kind;
CREATE OR REPLACE FUNCTION app.applicable_discounts(p_code text) RETURNS SETOF app.discounts
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT d.* FROM app.discounts d
  WHERE d.active AND d.starts_at <= now() AND (d.ends_at IS NULL OR d.ends_at > now())
    AND (d.code IS NULL OR (p_code IS NOT NULL AND d.code = upper(trim(p_code))))
    AND ((d.min_years IS NULL AND d.audience IS NULL)
      OR EXISTS (SELECT 1 FROM app.membership() m WHERE (d.audience IS NULL OR d.audience = m.kind) AND m.years >= coalesce(d.min_years, 0)))
$$;
-- What waits for a member: also what opens with the next year, so that staying is worth something they can see.
CREATE FUNCTION app.membership_offers() RETURNS SETOF app.discounts
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT d.* FROM app.discounts d JOIN app.membership() m ON d.audience IS NULL OR d.audience = m.kind
  WHERE d.min_years IS NOT NULL AND d.active AND d.code IS NULL AND d.starts_at <= now() AND (d.ends_at IS NULL OR d.ends_at > now())
  ORDER BY d.min_years, d.value DESC
$$;

REVOKE ALL ON FUNCTION app.years_since(date), app.experience_now(int, date), app.current_clinician(uuid, app.provider_type), app.treats_patient(uuid), app.care_team(uuid),
  app.care_team_set_visible(uuid, boolean), app.nurse_recommend(uuid, text, text), app.nurse_recommendation_close(uuid), app.membership(), app.membership_offers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.years_since(date), app.experience_now(int, date), app.care_team(uuid), app.care_team_set_visible(uuid, boolean), app.nurse_recommend(uuid, text, text),
  app.nurse_recommendation_close(uuid), app.membership(), app.membership_offers() TO ghayarly_app;
