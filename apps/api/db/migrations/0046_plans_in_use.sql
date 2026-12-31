-- 0046 — Plans that do something (ADR 0039).
--
--   * What a plan opens is data beside its price: how many reminders, the family day, the weekly summary, the wound report,
--     and the app's fee on a visit. Everything on the plans page is one of these, or the assistant's strength (0011, 0013).
--   * Reminders: medicines, dressings, readings and wound photos at chosen times, for the person and the profiles they manage.
--   * The app's fee on a visit: a share of its price set per plan by the owner. NULL means no fee, which is how it ships.
--     Fixed when the visit is booked, paid with it, and given back with it. The clinician's price does not change.
--   * A trial of a plan without money, only where demo data is shown.

-- ------------------------------------------------------------------ what a plan opens
ALTER TABLE app.billing_plans
  ADD COLUMN reminder_limit int CHECK (reminder_limit IS NULL OR reminder_limit BETWEEN 0 AND 100), -- NULL: no limit
  ADD COLUMN family_day boolean NOT NULL DEFAULT false,
  ADD COLUMN weekly_summary boolean NOT NULL DEFAULT false,
  ADD COLUMN wound_report boolean NOT NULL DEFAULT false,
  ADD COLUMN service_fee_bps int CHECK (service_fee_bps IS NULL OR service_fee_bps BETWEEN 0 AND 2000);
COMMENT ON COLUMN app.billing_plans.service_fee_bps IS 'The app''s fee on a visit, in hundredths of a percent of its price. NULL: none.';

UPDATE app.billing_plans SET reminder_limit = 3 WHERE code = 'SILVER';
UPDATE app.billing_plans SET family_day = true, weekly_summary = true, wound_report = true WHERE code IN ('GOLD', 'PLATINUM');

-- The lines on the plans page: only what works today. The others (priority matching, concierge) return when they exist.
UPDATE app.billing_plans SET benefits = '[
  {"key":"profile","kind":"DIGITAL","en":"Your health record, wound photos and wound size","ar":"ملفك الصحي وصور الجرح ومقاسه"},
  {"key":"reminders","kind":"DIGITAL","en":"3 reminders","ar":"٣ تذكيرات"},
  {"key":"assistant","kind":"DIGITAL","en":"Assistant","ar":"المساعد"},
  {"key":"care","kind":"DIGITAL","en":"Booking doctors and nurses, and the TetraSol store","ar":"حجز الأطباء والممرضين ومتجر TetraSol"}]'::jsonb
  WHERE code = 'SILVER' AND updated_by_user_id IS NULL;
UPDATE app.billing_plans SET benefits = '[
  {"key":"family_day","kind":"DIGITAL","en":"Your whole family''s day on one page","ar":"يوم عائلتك كله في صفحة واحدة"},
  {"key":"family","kind":"DIGITAL","en":"You and up to 4 family members","ar":"أنت وحتى ٤ من العائلة"},
  {"key":"reminders","kind":"DIGITAL","en":"Reminders without a limit, for everyone","ar":"تذكيرات بلا حد، لكل فرد"},
  {"key":"weekly","kind":"DIGITAL","en":"A summary of the week","ar":"ملخص الأسبوع"},
  {"key":"wound_report","kind":"DIGITAL","en":"A wound report for the doctor","ar":"تقرير الجرح للطبيب"},
  {"key":"assistant","kind":"DIGITAL","en":"A stronger assistant","ar":"مساعد أقوى"},
  {"key":"fee","kind":"REAL_WORLD","en":"A lower app fee on visits","ar":"رسوم أقل على الزيارات"}]'::jsonb
  WHERE code = 'GOLD' AND updated_by_user_id IS NULL;
UPDATE app.billing_plans SET benefits = '[
  {"key":"family_day","kind":"DIGITAL","en":"Your whole family''s day on one page","ar":"يوم عائلتك كله في صفحة واحدة"},
  {"key":"family","kind":"DIGITAL","en":"You and up to 8 family members","ar":"أنت وحتى ٨ من العائلة"},
  {"key":"reminders","kind":"DIGITAL","en":"Reminders without a limit, for everyone","ar":"تذكيرات بلا حد، لكل فرد"},
  {"key":"weekly","kind":"DIGITAL","en":"A summary of the week","ar":"ملخص الأسبوع"},
  {"key":"wound_report","kind":"DIGITAL","en":"A wound report for the doctor","ar":"تقرير الجرح للطبيب"},
  {"key":"assistant","kind":"DIGITAL","en":"The strongest assistant","ar":"أقوى مساعد"},
  {"key":"fee","kind":"REAL_WORLD","en":"The lowest app fee on visits","ar":"أقل رسوم على الزيارات"}]'::jsonb
  WHERE code = 'PLATINUM' AND updated_by_user_id IS NULL;

-- Whether the CALLER's plan opens a part of the app. The API asks here; the app only shows the answer.
CREATE FUNCTION app.plan_opens(p_part text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT coalesce((SELECT CASE p_part WHEN 'family_day' THEN b.family_day WHEN 'weekly_summary' THEN b.weekly_summary WHEN 'wound_report' THEN b.wound_report END
    FROM app.billing_plans b WHERE b.code = app.effective_plan(app.current_user_id())), false)
$$;

-- ------------------------------------------------------------------ reminders
CREATE TABLE app.care_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES app.patients (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('MEDICATION', 'DRESSING', 'READING', 'WOUND_PHOTO', 'OTHER')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  -- Times of the day in Cairo, in minutes from midnight.
  times int[] NOT NULL CHECK (array_length(times, 1) BETWEEN 1 AND 6 AND 0 <= ALL (times) AND 1440 > ALL (times)),
  every_days int NOT NULL DEFAULT 1 CHECK (every_days BETWEEN 1 AND 30),
  starts_on date NOT NULL,
  created_by_user_id text NOT NULL REFERENCES auth."user" ("id"),
  created_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz
);
CREATE INDEX care_reminders_patient_idx ON app.care_reminders (patient_id) WHERE stopped_at IS NULL;
ALTER TABLE app.care_reminders ENABLE ROW LEVEL SECURITY;
CREATE POLICY care_reminders_select ON app.care_reminders FOR SELECT TO ghayarly_app USING (app.can_view_patient(patient_id));
GRANT SELECT ON app.care_reminders TO ghayarly_app;

CREATE TABLE app.care_reminder_checks (
  reminder_id uuid NOT NULL REFERENCES app.care_reminders (id) ON DELETE CASCADE,
  day date NOT NULL,
  minute int NOT NULL,
  done_at timestamptz NOT NULL DEFAULT now(),
  done_by_user_id text NOT NULL REFERENCES auth."user" ("id"),
  PRIMARY KEY (reminder_id, day, minute)
);
ALTER TABLE app.care_reminder_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY care_reminder_checks_select ON app.care_reminder_checks FOR SELECT TO ghayarly_app
  USING (EXISTS (SELECT 1 FROM app.care_reminders r WHERE r.id = reminder_id AND app.can_view_patient(r.patient_id)));
GRANT SELECT ON app.care_reminder_checks TO ghayarly_app;

CREATE FUNCTION app.cairo_today() RETURNS date
LANGUAGE sql STABLE SET search_path = app, pg_temp AS $$ SELECT (now() AT TIME ZONE 'Africa/Cairo')::date $$;

CREATE FUNCTION app.care_reminder_add(p_patient uuid, p_kind text, p_title text, p_times int[], p_every_days int) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_user text := app.current_user_id(); v_limit int; v_id uuid;
BEGIN
  IF v_user IS NULL OR NOT app.can_edit_patient(p_patient) THEN RAISE EXCEPTION 'PATIENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF NOT app.has_current_consent('HEALTH_DATA_PROCESSING') THEN RAISE EXCEPTION 'HEALTH_DATA_CONSENT_REQUIRED' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('care_reminders:' || v_user, 0));
  SELECT reminder_limit INTO v_limit FROM app.billing_plans WHERE code = app.effective_plan(v_user);
  IF (SELECT count(*) FROM app.care_reminders WHERE created_by_user_id = v_user AND stopped_at IS NULL) >= least(coalesce(v_limit, 100), 100) THEN
    RAISE EXCEPTION 'REMINDER_LIMIT' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO app.care_reminders (patient_id, kind, title, times, every_days, starts_on, created_by_user_id)
  VALUES (p_patient, p_kind, btrim(p_title), (SELECT array_agg(DISTINCT t ORDER BY t) FROM unnest(p_times) t), p_every_days, app.cairo_today(), v_user)
  RETURNING id INTO v_id;
  PERFORM app.write_audit('patient.reminder.added', 'care_reminder', v_id::text, p_patient, jsonb_build_object('kind', p_kind));
  RETURN v_id;
END $$;

CREATE FUNCTION app.care_reminder_stop(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r app.care_reminders%ROWTYPE;
BEGIN
  SELECT * INTO r FROM app.care_reminders WHERE id = p_id AND stopped_at IS NULL;
  IF NOT FOUND OR NOT app.can_edit_patient(r.patient_id) THEN RAISE EXCEPTION 'REMINDER_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  UPDATE app.care_reminders SET stopped_at = clock_timestamp() WHERE id = p_id;
  PERFORM app.write_audit('patient.reminder.stopped', 'care_reminder', p_id::text, r.patient_id, NULL);
END $$;

-- Ticked or unticked, for today or yesterday only: an older day is history.
CREATE FUNCTION app.care_reminder_tick(p_id uuid, p_day date, p_minute int, p_done boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r app.care_reminders%ROWTYPE;
BEGIN
  SELECT * INTO r FROM app.care_reminders WHERE id = p_id AND stopped_at IS NULL;
  IF NOT FOUND OR NOT app.can_edit_patient(r.patient_id) THEN RAISE EXCEPTION 'REMINDER_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF p_day NOT BETWEEN app.cairo_today() - 1 AND app.cairo_today() OR p_day < r.starts_on OR (p_day - r.starts_on) % r.every_days <> 0 OR NOT p_minute = ANY (r.times) THEN
    RAISE EXCEPTION 'REMINDER_NOT_DUE' USING ERRCODE = 'P0001';
  END IF;
  IF p_done THEN
    INSERT INTO app.care_reminder_checks (reminder_id, day, minute, done_by_user_id) VALUES (p_id, p_day, p_minute, app.current_user_id()) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM app.care_reminder_checks WHERE reminder_id = p_id AND day = p_day AND minute = p_minute;
  END IF;
END $$;

-- What was due in a period, and what was ticked.
CREATE FUNCTION app.care_reminders_due(p_patients uuid[], p_from date, p_to date)
RETURNS TABLE (patient_id uuid, reminder_id uuid, kind text, title text, day date, minute int, at timestamptz, done boolean)
LANGUAGE sql STABLE SET search_path = app, pg_temp AS $$
  SELECT r.patient_id, r.id, r.kind, r.title, d::date, t, (d::date + make_interval(mins => t)) AT TIME ZONE 'Africa/Cairo', EXISTS (SELECT 1 FROM app.care_reminder_checks c WHERE c.reminder_id = r.id AND c.day = d::date AND c.minute = t)
  FROM app.care_reminders r
  CROSS JOIN LATERAL generate_series(greatest(p_from, r.starts_on), p_to, interval '1 day') d
  CROSS JOIN LATERAL unnest(r.times) t
  WHERE r.patient_id = ANY (p_patients) AND (d::date - r.starts_on) % r.every_days = 0
    AND (r.stopped_at IS NULL OR (d::date + make_interval(mins => t)) AT TIME ZONE 'Africa/Cairo' < r.stopped_at)
    -- Added in the afternoon: this morning's time was never due.
    AND (d::date + make_interval(mins => t)) AT TIME ZONE 'Africa/Cairo' > r.created_at - interval '1 hour'
  ORDER BY d, t, r.created_at
$$;

-- ------------------------------------------------------------------ the app's fee on a visit
ALTER TABLE app.appointments ADD COLUMN service_fee_piasters int NOT NULL DEFAULT 0 CHECK (service_fee_piasters >= 0);

-- Whole pounds, so that nobody pays piasters.
CREATE FUNCTION app.service_fee(p_price int, p_plan app.plan_code) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT coalesce((SELECT round(p_price::numeric * b.service_fee_bps / 1000000)::int * 100 FROM app.billing_plans b WHERE b.code = p_plan), 0)
$$;
CREATE FUNCTION app.my_service_fee(p_price int) RETURNS TABLE (fee int, standard int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT app.service_fee(p_price, app.effective_plan(app.current_user_id())), app.service_fee(p_price, 'SILVER')
$$;

CREATE FUNCTION app.appointment_service_fee() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  -- effective_plan answers for the caller; a visit written by a seed has no caller and carries no fee.
  NEW.service_fee_piasters := CASE WHEN NEW.booked_by_user_id = app.current_user_id() THEN app.service_fee(NEW.price_piasters, app.effective_plan(NEW.booked_by_user_id)) ELSE 0 END;
  RETURN NEW;
END $$;
CREATE TRIGGER appointments_service_fee BEFORE INSERT ON app.appointments FOR EACH ROW EXECUTE FUNCTION app.appointment_service_fee();

-- As in 0043, with the fee added to what is charged.
CREATE OR REPLACE FUNCTION app.visit_payment_open(p_appointment uuid, p_mode text, p_intention text, p_provider_order text, p_provider text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE a app.appointments%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO a FROM app.appointments WHERE id = p_appointment FOR UPDATE;
  IF NOT FOUND OR a.booked_by_user_id IS DISTINCT FROM app.current_user_id() THEN RAISE EXCEPTION 'APPOINTMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF a.payment_status IN ('PAID', 'AUTHORIZED', 'SETTLED') THEN RAISE EXCEPTION 'ALREADY_PAID' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'CONFIRMED' OR a.price_piasters <= 0 OR a.starts_at <= now() OR (a.pay_by IS NOT NULL AND a.pay_by <= now()) THEN RAISE EXCEPTION 'VISIT_NOT_PAYABLE' USING ERRCODE = 'P0001'; END IF;
  IF p_provider = 'DEMO' AND NOT app.demo_visible() THEN RAISE EXCEPTION 'TEST_CARD_NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  INSERT INTO app.payments (appointment_id, provider, mode, amount_piasters, intention_id, provider_order_id)
  VALUES (p_appointment, p_provider, p_mode, a.price_piasters + a.service_fee_piasters, p_intention, p_provider_order) RETURNING id INTO v_id;
  UPDATE app.appointments SET payment_status = 'PENDING' WHERE id = p_appointment;
  RETURN v_id;
END $$;

-- The owner sets the fees in the console.
CREATE FUNCTION app.plan_fee_set(p_plan app.plan_code, p_bps int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_before int;
BEGIN
  IF NOT app.has_permission('finance.manage') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT service_fee_bps INTO v_before FROM app.billing_plans WHERE code = p_plan FOR UPDATE;
  UPDATE app.billing_plans SET service_fee_bps = p_bps, updated_by_user_id = app.current_user_id() WHERE code = p_plan;
  PERFORM app.write_audit('billing.plan_fee.changed', 'billing_plan', p_plan::text, NULL, jsonb_build_object('from', v_before, 'to', p_bps));
END $$;

-- ------------------------------------------------------------------ trying a plan, without money
CREATE FUNCTION app.demo_try_plan(p_plan app.plan_code) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_user text := app.current_user_id();
BEGIN
  IF v_user IS NULL OR NOT app.demo_visible() THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  DELETE FROM app.entitlements WHERE user_id = v_user AND source = 'ADMIN_GRANT' AND external_ref = 'demo-try:' || v_user;
  IF p_plan <> 'SILVER' THEN
    INSERT INTO app.entitlements (user_id, plan_code, source, status, external_ref, expires_at, last_event_at)
    VALUES (v_user, p_plan, 'ADMIN_GRANT', 'ACTIVE', 'demo-try:' || v_user, now() + interval '30 days', now());
  END IF;
  PERFORM app.write_audit('billing.demo_plan.tried', 'billing_plan', p_plan::text, NULL, NULL);
END $$;

REVOKE ALL ON FUNCTION app.plan_opens(text), app.care_reminder_add(uuid, text, text, int[], int), app.care_reminder_stop(uuid), app.care_reminder_tick(uuid, date, int, boolean),
  app.service_fee(int, app.plan_code), app.my_service_fee(int), app.plan_fee_set(app.plan_code, int), app.demo_try_plan(app.plan_code) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.plan_opens(text), app.care_reminder_add(uuid, text, text, int[], int), app.care_reminder_stop(uuid), app.care_reminder_tick(uuid, date, int, boolean),
  app.care_reminders_due(uuid[], date, date), app.cairo_today(), app.my_service_fee(int), app.plan_fee_set(app.plan_code, int), app.demo_try_plan(app.plan_code) TO ghayarly_app;
