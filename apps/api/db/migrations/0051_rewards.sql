-- ADR 0042: staying inside the app is worth something, to everyone in it.
--   * only visits booked here, paid here and done count; the database counts them, never the app;
--   * what somebody records about their health earns a badge and never a gift: health data sells nothing;
--   * a review never earns its author anything, and says so;
--   * every figure is the owner's, changed in the console and written in the audit log.

INSERT INTO app.feature_flags (key, enabled, risk, requires_regulatory_evidence, description) VALUES
  ('rewards.program', false, 'MEDIUM', false, 'Achievements, their gifts in the store, and a lower app fee for staying with the same clinician. Real money is given away: set the figures in the console (Rewards) first.'),
  ('rewards.nurse_bonus', false, 'MEDIUM', false, 'A monthly bonus for nurses by the number of visits done through the app, written in their earnings.'),
  ('rewards.month_titles', false, 'MEDIUM', true, 'Doctor and nurse of the month, from verified reviews, shown to patients. Needs a legal check against the medical syndicate''s rules on advertising before real clinicians are named.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------------ 1. what a visit earned is written down
-- Until now closing a visit left the earnings page as it was. The line follows the visit: put right, or refunded, it is taken back.
CREATE FUNCTION app.visit_earning() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_due int := CASE WHEN NEW.status = 'COMPLETED' AND NEW.payment_status IN ('PAID', 'SETTLED') THEN NEW.price_piasters ELSE 0 END;
  v_written int := (SELECT coalesce(sum(amount_piasters), 0) FROM app.provider_ledger_entries WHERE booking_id = NEW.id AND entry_type IN ('VISIT_EARNING', 'ADJUSTMENT'));
BEGIN
  IF v_due <> v_written THEN
    INSERT INTO app.provider_ledger_entries (provider_user_id, entry_type, status, amount_piasters, description, booking_id, occurred_at, is_demo)
    VALUES (NEW.provider_user_id, CASE WHEN v_due > v_written THEN 'VISIT_EARNING' ELSE 'ADJUSTMENT' END::app.ledger_entry_type, 'PENDING', v_due - v_written, 'Visit ' || NEW.reference, NEW.id,
      CASE WHEN v_due > v_written THEN coalesce(NEW.completed_at, now()) ELSE now() END, app.is_test_clinician(NEW.provider_user_id));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER appointments_earning AFTER INSERT OR UPDATE OF status, payment_status ON app.appointments FOR EACH ROW EXECUTE FUNCTION app.visit_earning();

INSERT INTO app.provider_ledger_entries (provider_user_id, entry_type, status, amount_piasters, description, booking_id, occurred_at, is_demo)
SELECT provider_user_id, 'VISIT_EARNING', 'PENDING', price_piasters, 'Visit ' || reference, id, coalesce(completed_at, ends_at), app.is_test_clinician(provider_user_id)
FROM app.appointments WHERE status = 'COMPLETED' AND payment_status IN ('PAID', 'SETTLED') AND price_piasters > 0;
CREATE INDEX provider_ledger_booking_idx ON app.provider_ledger_entries (booking_id) WHERE booking_id IS NOT NULL;

-- ------------------------------------------------------------------ 2. the figures
CREATE TABLE app.achievements (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z][A-Z0-9_]{2,39}$'),
  audience app.member_kind NOT NULL,
  metric text NOT NULL,
  threshold int NOT NULL CHECK (threshold BETWEEN 1 AND 10000),
  name_ar text NOT NULL CHECK (length(name_ar) BETWEEN 1 AND 40),
  name_en text NOT NULL CHECK (length(name_en) BETWEEN 1 AND 40),
  -- A discount of their own in the store, used once.
  gift_percent int CHECK (gift_percent BETWEEN 1 AND 50),
  active boolean NOT NULL DEFAULT true,
  sort int NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (audience, metric, threshold),
  CONSTRAINT metric_of_audience CHECK (CASE audience
    WHEN 'PATIENT' THEN metric IN ('visits', 'same_clinician', 'orders', 'family', 'reviews_written', 'photo_days', 'reading_days', 'reminders', 'healed')
    ELSE metric IN ('visits', 'returning', 'on_time', 'fast_answers', 'same_day', 'reviews', 'good_reviews', 'month_titles') END),
  CONSTRAINT no_gift_for_health_or_reviews CHECK (gift_percent IS NULL OR metric NOT IN ('photo_days', 'reading_days', 'reminders', 'healed', 'reviews_written', 'reviews', 'good_reviews'))
);
CREATE TRIGGER achievements_touch BEFORE UPDATE ON app.achievements FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

INSERT INTO app.achievements (code, audience, metric, threshold, name_ar, name_en, gift_percent, sort) VALUES
  ('P_FIRST_VISIT', 'PATIENT', 'visits', 1, 'أول زيارة', 'First visit', 5, 10),
  ('P_SAME_HANDS', 'PATIENT', 'same_clinician', 3, 'نفس الأيدي', 'Same hands', NULL, 20),
  ('P_VISITS_10', 'PATIENT', 'visits', 10, 'رفيق الطريق', 'Along the way', 10, 30),
  ('P_ORDERS_3', 'PATIENT', 'orders', 3, 'مستعد دائمًا', 'Always ready', 10, 40),
  ('P_FAMILY', 'PATIENT', 'family', 1, 'سند العائلة', 'Family first', NULL, 50),
  ('P_PHOTOS_7', 'PATIENT', 'photo_days', 7, 'عين على الجرح', 'A close eye', NULL, 60),
  ('P_REMINDERS_30', 'PATIENT', 'reminders', 30, 'في الميعاد', 'Right on time', NULL, 70),
  ('P_READINGS_14', 'PATIENT', 'reading_days', 14, 'أرقامي معي', 'I know my numbers', NULL, 80),
  ('P_REVIEWS_3', 'PATIENT', 'reviews_written', 3, 'رأيك يفيد غيرك', 'Your word helps', NULL, 90),
  ('P_HEALED', 'PATIENT', 'healed', 1, 'التأم الجرح', 'Healed', NULL, 100),
  ('N_FIRST_VISIT', 'NURSE', 'visits', 1, 'أول زيارة', 'First visit', NULL, 10),
  ('N_VISITS_25', 'NURSE', 'visits', 25, 'يد خبيرة', 'Skilled hands', 10, 20),
  ('N_VISITS_100', 'NURSE', 'visits', 100, 'مئة بيت', 'A hundred homes', 20, 30),
  ('N_RETURNING_5', 'NURSE', 'returning', 5, 'يطلبونك بالاسم', 'Asked for by name', 10, 40),
  ('N_ON_TIME_20', 'NURSE', 'on_time', 20, 'في الميعاد', 'Always on time', 10, 50),
  ('N_FAST_20', 'NURSE', 'fast_answers', 20, 'رد سريع', 'Quick to answer', NULL, 60),
  ('N_REVIEWS_10', 'NURSE', 'reviews', 10, 'صوت المرضى', 'Patients speak', NULL, 70),
  ('N_TRUSTED_25', 'NURSE', 'good_reviews', 25, 'موضع ثقة', 'Trusted', NULL, 80),
  ('N_MONTH', 'NURSE', 'month_titles', 1, 'لقب الشهر', 'Title of the month', 20, 90),
  ('D_FIRST_VISIT', 'DOCTOR', 'visits', 1, 'أول كشف', 'First visit', NULL, 10),
  ('D_VISITS_50', 'DOCTOR', 'visits', 50, 'عيادة عامرة', 'A busy clinic', 10, 20),
  ('D_VISITS_250', 'DOCTOR', 'visits', 250, 'اسم معروف', 'A known name', 20, 30),
  ('D_RETURNING_10', 'DOCTOR', 'returning', 10, 'يعودون إليك', 'They come back', 10, 40),
  ('D_SAME_DAY_30', 'DOCTOR', 'same_day', 30, 'يومه منظم', 'A tidy day', NULL, 50),
  ('D_FAST_30', 'DOCTOR', 'fast_answers', 30, 'رد سريع', 'Quick to answer', NULL, 60),
  ('D_REVIEWS_10', 'DOCTOR', 'reviews', 10, 'صوت المرضى', 'Patients speak', NULL, 70),
  ('D_TRUSTED_25', 'DOCTOR', 'good_reviews', 25, 'موضع ثقة', 'Trusted', NULL, 80),
  ('D_MONTH', 'DOCTOR', 'month_titles', 1, 'لقب الشهر', 'Title of the month', 20, 90);

CREATE TABLE app.achievements_earned (
  user_id text NOT NULL REFERENCES auth."user" ("id") ON DELETE CASCADE,
  code text NOT NULL REFERENCES app.achievements (code) ON DELETE RESTRICT,
  earned_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz,
  PRIMARY KEY (user_id, code)
);

-- A gift is a discount like any other, for one person and one order: the checkout already knows how to pick the best one.
ALTER TABLE app.discounts ADD COLUMN user_id text REFERENCES auth."user" ("id") ON DELETE CASCADE,
  ADD CONSTRAINT gift_is_plain CHECK (user_id IS NULL OR (code IS NULL AND min_years IS NULL AND audience IS NULL AND ends_at IS NOT NULL));
CREATE INDEX discounts_user_idx ON app.discounts (user_id) WHERE user_id IS NOT NULL;

-- The app's fee gets smaller the longer a patient stays with one clinician.
CREATE TABLE app.together_steps (
  after_visits int PRIMARY KEY CHECK (after_visits BETWEEN 1 AND 200),
  fee_off_percent int NOT NULL CHECK (fee_off_percent BETWEEN 1 AND 100)
);
ALTER TABLE app.appointments ADD COLUMN together_off_piasters int NOT NULL DEFAULT 0 CHECK (together_off_piasters >= 0);

CREATE TABLE app.nurse_bonus_steps (
  visits int PRIMARY KEY CHECK (visits BETWEEN 1 AND 500),
  bonus_piasters int NOT NULL CHECK (bonus_piasters BETWEEN 100 AND 1000000)
);
CREATE TABLE app.nurse_bonuses (
  provider_user_id text NOT NULL REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  visits int NOT NULL,
  amount_piasters int NOT NULL,
  ledger_entry_id uuid NOT NULL REFERENCES app.provider_ledger_entries (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_user_id, month, visits)
);

CREATE TABLE app.reward_settings (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  gift_days int NOT NULL DEFAULT 60 CHECK (gift_days BETWEEN 7 AND 365),
  title_min_reviews int NOT NULL DEFAULT 5 CHECK (title_min_reviews BETWEEN 3 AND 200),
  title_min_average numeric(2, 1) NOT NULL DEFAULT 4.5 CHECK (title_min_average BETWEEN 3 AND 5)
);
INSERT INTO app.reward_settings DEFAULT VALUES;

-- One doctor and one nurse for each month that has ended; the made-up people of a demo have titles of their own. No provider: nobody reached it.
CREATE TABLE app.month_titles (
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  kind app.provider_type NOT NULL,
  test_data boolean NOT NULL,
  provider_user_id text REFERENCES app.provider_profiles (user_id) ON DELETE SET NULL,
  reviews int NOT NULL DEFAULT 0,
  average numeric(3, 2),
  decided_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  withdrawn_reason text CHECK (withdrawn_reason IS NULL OR length(withdrawn_reason) BETWEEN 3 AND 300),
  PRIMARY KEY (month, kind, test_data),
  CONSTRAINT withdrawn_with_reason CHECK ((withdrawn_at IS NULL) = (withdrawn_reason IS NULL))
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['achievements', 'achievements_earned', 'together_steps', 'nurse_bonus_steps', 'nurse_bonuses', 'reward_settings', 'month_titles'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    -- Everyone else reaches their own part through the functions below.
    EXECUTE format('CREATE POLICY %I ON app.%I FOR SELECT TO ghayarly_app USING (app.has_permission(''finance.read''))', t || '_staff', t);
    EXECUTE format('GRANT SELECT ON app.%I TO ghayarly_app', t);
  END LOOP;
END $$;

-- ------------------------------------------------------------------ 3. counting
CREATE FUNCTION app.cairo_month(p_at timestamptz) RETURNS date
LANGUAGE sql STABLE SET search_path = app, pg_temp AS $$ SELECT date_trunc('month', p_at AT TIME ZONE 'Africa/Cairo')::date $$;

-- The only visits that count: booked in the app, paid in the app, done.
CREATE VIEW app.counted_visits AS
  SELECT id, kind, provider_user_id, booked_by_user_id, patient_id, starts_at, ends_at, requested_at, confirmed_at, started_at, completed_at, service_fee_piasters, together_off_piasters
  FROM app.appointments WHERE status = 'COMPLETED' AND payment_status IN ('PAID', 'SETTLED') AND price_piasters > 0;
REVOKE ALL ON app.counted_visits FROM PUBLIC;

CREATE FUNCTION app.member_kind_of(p_user text) RETURNS app.member_kind
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT coalesce((SELECT provider_type::text FROM app.provider_profiles WHERE user_id = p_user AND verification_status = 'APPROVED'), 'PATIENT')::app.member_kind
$$;

CREATE FUNCTION app.reward_metrics(p_user text, p_kind app.member_kind) RETURNS TABLE (metric text, value int)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF p_kind = 'PATIENT' THEN
    RETURN QUERY SELECT v.m, v.n::int FROM (VALUES
      ('visits', (SELECT count(*) FROM app.counted_visits WHERE booked_by_user_id = p_user)),
      ('same_clinician', (SELECT coalesce(max(c.n), 0) FROM (SELECT count(*) AS n FROM app.counted_visits WHERE booked_by_user_id = p_user GROUP BY provider_user_id) c)),
      ('orders', (SELECT count(*) FROM app.orders WHERE user_id = p_user AND status = 'DELIVERED' AND payment_status IN ('PAID', 'SETTLED'))),
      ('family', (SELECT count(*) FROM app.patient_access WHERE user_id = p_user AND status = 'ACTIVE' AND relationship <> 'SELF')),
      ('reviews_written', (SELECT count(*) FROM app.provider_reviews WHERE author_user_id = p_user AND status = 'PUBLISHED')),
      ('photo_days', (SELECT count(DISTINCT (created_at AT TIME ZONE 'Africa/Cairo')::date) FROM app.wound_images WHERE uploaded_by_user_id = p_user AND status = 'STORED')),
      ('reading_days', (SELECT count(DISTINCT (measured_at AT TIME ZONE 'Africa/Cairo')::date) FROM app.health_observations WHERE recorded_by_user_id = p_user AND status = 'ACTIVE')),
      ('reminders', (SELECT count(*) FROM app.care_reminder_checks WHERE done_by_user_id = p_user)),
      ('healed', (SELECT count(*) FROM app.wound_cases w JOIN app.patient_access a ON a.patient_id = w.patient_id AND a.user_id = p_user AND a.status = 'ACTIVE' WHERE w.outcome = 'HEALED'))
    ) v (m, n);
  ELSE
    RETURN QUERY SELECT v.m, v.n::int FROM (VALUES
      ('visits', (SELECT count(*) FROM app.counted_visits WHERE provider_user_id = p_user)),
      ('returning', (SELECT count(*) FROM (SELECT 1 FROM app.counted_visits WHERE provider_user_id = p_user GROUP BY patient_id HAVING count(*) >= 2) c)),
      ('on_time', (SELECT count(*) FROM app.counted_visits WHERE provider_user_id = p_user AND started_at <= starts_at + interval '10 minutes')),
      ('fast_answers', (SELECT count(*) FROM app.appointments WHERE provider_user_id = p_user AND confirmed_at <= requested_at + interval '2 hours')),
      ('same_day', (SELECT count(*) FROM app.counted_visits WHERE provider_user_id = p_user AND (completed_at AT TIME ZONE 'Africa/Cairo')::date = (starts_at AT TIME ZONE 'Africa/Cairo')::date)),
      ('reviews', (SELECT count(*) FROM app.provider_reviews WHERE provider_user_id = p_user AND status = 'PUBLISHED')),
      ('good_reviews', (SELECT count(*) FROM app.provider_reviews WHERE provider_user_id = p_user AND status = 'PUBLISHED' AND rating >= 4)),
      ('month_titles', (SELECT count(*) FROM app.month_titles WHERE provider_user_id = p_user AND withdrawn_at IS NULL))
    ) v (m, n);
  END IF;
END $$;

-- Writes down what somebody has reached, once. What was earned stays earned.
CREATE FUNCTION app.achievements_collect(p_user text) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_kind app.member_kind := app.member_kind_of(p_user);
  v_new int := 0;
  r app.achievements%ROWTYPE;
BEGIN
  IF NOT app.flag_on('rewards.program') OR NOT app.account_active(p_user) THEN RETURN 0; END IF;
  FOR r IN SELECT a.* FROM app.achievements a JOIN app.reward_metrics(p_user, v_kind) m ON m.metric = a.metric
           WHERE a.audience = v_kind AND a.active AND m.value >= a.threshold AND NOT EXISTS (SELECT 1 FROM app.achievements_earned e WHERE e.user_id = p_user AND e.code = a.code) ORDER BY a.sort LOOP
    INSERT INTO app.achievements_earned (user_id, code) VALUES (p_user, r.code) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN CONTINUE; END IF;
    v_new := v_new + 1;
    IF r.gift_percent IS NOT NULL THEN
      INSERT INTO app.discounts (name_ar, name_en, kind, value, scope, active, ends_at, user_id)
      VALUES ('هدية: ' || r.name_ar, 'Gift: ' || r.name_en, 'PERCENT', r.gift_percent, 'ALL', true, now() + make_interval(days => (SELECT gift_days FROM app.reward_settings)), p_user);
    END IF;
  END LOOP;
  RETURN v_new;
END $$;

-- ------------------------------------------------------------------ 4. gifts in the checkout
-- A gift is spent by the order that used it, and comes back if that order never went through.
CREATE FUNCTION app.gift_spent(p_discount uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM app.orders WHERE discount_id = p_discount AND status NOT IN ('CANCELLED', 'EXPIRED'))
$$;
CREATE OR REPLACE FUNCTION app.applicable_discounts(p_code text) RETURNS SETOF app.discounts
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT d.* FROM app.discounts d
  WHERE d.active AND d.starts_at <= now() AND (d.ends_at IS NULL OR d.ends_at > now())
    AND (d.code IS NULL OR (p_code IS NOT NULL AND d.code = upper(trim(p_code))))
    AND (d.user_id IS NULL OR (d.user_id = app.current_user_id() AND NOT app.gift_spent(d.id)))
    AND ((d.min_years IS NULL AND d.audience IS NULL)
      OR EXISTS (SELECT 1 FROM app.membership() m WHERE (d.audience IS NULL OR d.audience = m.kind) AND m.years >= coalesce(d.min_years, 0)))
$$;
-- Two orders at once cannot both take it.
CREATE FUNCTION app.order_gift_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NEW.discount_id IS NOT NULL THEN
    PERFORM 1 FROM app.discounts WHERE id = NEW.discount_id AND user_id IS NOT NULL FOR UPDATE;
    IF FOUND AND app.gift_spent(NEW.discount_id) THEN RAISE EXCEPTION 'DISCOUNT_NOT_APPLICABLE' USING ERRCODE = 'P0001'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_gift_guard BEFORE INSERT ON app.orders FOR EACH ROW EXECUTE FUNCTION app.order_gift_guard();

-- ------------------------------------------------------------------ 5. staying with the same clinician
CREATE FUNCTION app.together_visits(p_booker text, p_provider text) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT count(*)::int FROM app.counted_visits WHERE booked_by_user_id = p_booker AND provider_user_id = p_provider AND starts_at > now() - interval '1 year'
$$;
CREATE FUNCTION app.together_off(p_visits int) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT CASE WHEN app.flag_on('rewards.program') THEN coalesce((SELECT fee_off_percent FROM app.together_steps WHERE after_visits <= p_visits ORDER BY after_visits DESC LIMIT 1), 0) ELSE 0 END
$$;
-- Whole pounds.
CREATE FUNCTION app.together_amount(p_fee int, p_off int) RETURNS int
LANGUAGE sql IMMUTABLE SET search_path = app, pg_temp AS $$ SELECT round(p_fee::numeric * p_off / 10000)::int * 100 $$;

DROP FUNCTION app.my_service_fee(int);
CREATE FUNCTION app.my_service_fee(p_price int, p_provider text) RETURNS TABLE (fee int, standard int, together_off int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT f.full_fee - t.off, app.service_fee(p_price, 'SILVER'), t.off
  FROM (SELECT app.service_fee(p_price, app.effective_plan(app.current_user_id())) AS full_fee) f,
       LATERAL (SELECT app.together_amount(f.full_fee, app.together_off(app.together_visits(app.current_user_id(), p_provider))) AS off) t
$$;
CREATE OR REPLACE FUNCTION app.appointment_service_fee() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_fee int := 0; v_off int := 0;
BEGIN
  -- effective_plan answers for the caller; a visit written by a seed has no caller and carries no fee.
  IF NEW.booked_by_user_id = app.current_user_id() THEN
    v_fee := app.service_fee(NEW.price_piasters, app.effective_plan(NEW.booked_by_user_id));
    v_off := app.together_amount(v_fee, app.together_off(app.together_visits(NEW.booked_by_user_id, NEW.provider_user_id)));
  END IF;
  NEW.service_fee_piasters := v_fee - v_off;
  NEW.together_off_piasters := v_off;
  RETURN NEW;
END $$;

-- ------------------------------------------------------------------ 6. the nurse's bonus
-- A visit counts once nobody can change its outcome any more (a day, see visit_correctable), in the month it took place.
CREATE FUNCTION app.nurse_month_visits(p_user text, p_month date) RETURNS TABLE (done int, final int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT count(*)::int, count(*) FILTER (WHERE completed_at < now() - interval '24 hours')::int
  FROM app.counted_visits WHERE provider_user_id = p_user AND kind = 'NURSE_HOME_VISIT' AND app.cairo_month(starts_at) = p_month
$$;
CREATE FUNCTION app.nurse_bonus_give(p_user text) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_total int := 0; v_month date; v_entry uuid; s app.nurse_bonus_steps%ROWTYPE;
BEGIN
  IF NOT app.flag_on('rewards.nurse_bonus') OR app.member_kind_of(p_user) <> 'NURSE' OR NOT app.account_active(p_user) THEN RETURN 0; END IF;
  -- One at a time for one nurse: the page and the worker may both come by.
  PERFORM pg_advisory_xact_lock(hashtextextended('nurse_bonus:' || p_user, 0));
  FOREACH v_month IN ARRAY ARRAY[(app.cairo_month(now()) - interval '1 month')::date, app.cairo_month(now())] LOOP
    FOR s IN SELECT b.* FROM app.nurse_bonus_steps b, app.nurse_month_visits(p_user, v_month) v
             WHERE b.visits <= v.final AND NOT EXISTS (SELECT 1 FROM app.nurse_bonuses g WHERE g.provider_user_id = p_user AND g.month = v_month AND g.visits = b.visits) ORDER BY b.visits LOOP
      INSERT INTO app.provider_ledger_entries (provider_user_id, entry_type, status, amount_piasters, description, is_demo)
      VALUES (p_user, 'BONUS', 'PENDING', s.bonus_piasters, 'Bonus ' || to_char(v_month, 'YYYY-MM') || ', ' || s.visits || ' visits', app.is_test_clinician(p_user)) RETURNING id INTO v_entry;
      INSERT INTO app.nurse_bonuses (provider_user_id, month, visits, amount_piasters, ledger_entry_id) VALUES (p_user, v_month, s.visits, s.bonus_piasters, v_entry);
      PERFORM app.write_audit('rewards.bonus.given', 'provider_ledger_entry', v_entry::text, NULL, jsonb_build_object('nurse', p_user, 'month', v_month, 'visits', s.visits, 'piasters', s.bonus_piasters));
      v_total := v_total + s.bonus_piasters;
    END LOOP;
  END LOOP;
  RETURN v_total;
END $$;

-- ------------------------------------------------------------------ 7. doctor and nurse of the month
-- One voice for each patient, the last one they gave in that month. Three imagined average reviews are added to everyone, so that
-- five perfect ones do not beat forty excellent ones.
CREATE FUNCTION app.month_votes(p_month date) RETURNS TABLE (provider_user_id text, reviews int, average numeric, score numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT v.provider_user_id, count(*)::int, avg(v.rating), (sum(v.rating) + 3 * 4.0) / (count(*) + 3)
  FROM (SELECT DISTINCT ON (r.provider_user_id, r.author_user_id) r.provider_user_id, r.rating FROM app.provider_reviews r
        WHERE r.status = 'PUBLISHED' AND app.cairo_month(r.created_at) = p_month ORDER BY r.provider_user_id, r.author_user_id, r.created_at DESC) v
  GROUP BY 1
$$;
CREATE FUNCTION app.month_titles_decide() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = app, pg_temp AS $$
  INSERT INTO app.month_titles (month, kind, test_data, provider_user_id, reviews, average)
  SELECT m.month, k.kind, t.test, w.user_id, coalesce(w.reviews, 0), round(w.average, 2)
  FROM (SELECT (app.cairo_month(now()) - interval '1 month')::date AS month) m
  CROSS JOIN unnest(enum_range(NULL::app.provider_type)) k (kind)
  CROSS JOIN (VALUES (false), (true)) t (test)
  LEFT JOIN LATERAL (
    SELECT p.user_id, v.reviews, v.average FROM app.month_votes(m.month) v JOIN app.provider_profiles p ON p.user_id = v.provider_user_id, app.reward_settings s
    WHERE p.provider_type = k.kind AND p.verification_status = 'APPROVED' AND app.account_active(p.user_id) AND app.is_test_clinician(p.user_id) = t.test
      AND v.reviews >= s.title_min_reviews AND v.average >= s.title_min_average
    ORDER BY v.score DESC, v.reviews DESC, p.user_id LIMIT 1) w ON true
  WHERE app.flag_on('rewards.month_titles') AND NOT EXISTS (SELECT 1 FROM app.month_titles x WHERE x.month = m.month AND x.kind = k.kind AND x.test_data = t.test)
  ON CONFLICT DO NOTHING
$$;
-- For anyone signed in: those of the month that has just ended. Decided on the first look if the worker has not come by yet.
CREATE FUNCTION app.month_titles_now() RETURNS TABLE (month date, kind app.provider_type, user_id text, name_ar text, name_en text, photo_id uuid, specialty text, reviews int, average numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF app.current_user_id() IS NULL OR NOT app.flag_on('rewards.month_titles') THEN RETURN; END IF;
  PERFORM app.month_titles_decide();
  -- On a demo the made-up people come first; anywhere else they do not exist.
  RETURN QUERY SELECT DISTINCT ON (t.kind) t.month, t.kind, p.user_id, p.display_name_ar, p.display_name_en, (SELECT ph.id FROM app.profile_photos ph WHERE ph.user_id = p.user_id), p.specialty::text, t.reviews, t.average
    FROM app.month_titles t JOIN app.provider_profiles p ON p.user_id = t.provider_user_id
    WHERE t.month = (app.cairo_month(now()) - interval '1 month')::date AND t.withdrawn_at IS NULL AND (NOT t.test_data OR app.demo_visible())
      AND p.verification_status = 'APPROVED' AND app.account_active(p.user_id) ORDER BY t.kind, t.test_data DESC;
END $$;

-- ------------------------------------------------------------------ 8. what each person sees of their own
CREATE FUNCTION app.my_achievements() RETURNS TABLE (code text, metric text, threshold int, name_ar text, name_en text, gift_percent int, value int, earned_at timestamptz, seen boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_me text := app.current_user_id(); v_kind app.member_kind := app.member_kind_of(app.current_user_id());
BEGIN
  IF v_me IS NULL OR NOT app.flag_on('rewards.program') THEN RETURN; END IF;
  IF v_kind <> 'PATIENT' THEN PERFORM app.month_titles_decide(); END IF;
  PERFORM app.achievements_collect(v_me);
  RETURN QUERY SELECT a.code, a.metric, a.threshold, a.name_ar, a.name_en, a.gift_percent, m.value, e.earned_at, e.seen_at IS NOT NULL
    FROM app.achievements a JOIN app.reward_metrics(v_me, v_kind) m ON m.metric = a.metric LEFT JOIN app.achievements_earned e ON e.code = a.code AND e.user_id = v_me
    WHERE a.audience = v_kind AND (a.active OR e.code IS NOT NULL) AND (a.metric <> 'month_titles' OR e.code IS NOT NULL OR app.flag_on('rewards.month_titles')) ORDER BY a.sort;
END $$;
CREATE FUNCTION app.achievements_seen() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = app, pg_temp AS $$
  UPDATE app.achievements_earned SET seen_at = now() WHERE user_id = app.current_user_id() AND seen_at IS NULL
$$;
CREATE FUNCTION app.my_gifts() RETURNS TABLE (id uuid, name_ar text, name_en text, percent int, ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT d.id, d.name_ar, d.name_en, d.value, d.ends_at FROM app.discounts d
  WHERE d.user_id = app.current_user_id() AND d.active AND d.ends_at > now() AND NOT app.gift_spent(d.id) ORDER BY d.value DESC, d.ends_at
$$;
CREATE FUNCTION app.my_together() RETURNS TABLE (user_id text, name_ar text, name_en text, photo_id uuid, kind app.provider_type, visits int, off_now int, next_after int, next_off int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT p.user_id, p.display_name_ar, p.display_name_en, (SELECT ph.id FROM app.profile_photos ph WHERE ph.user_id = p.user_id), p.provider_type, c.n, app.together_off(c.n), s.after_visits, s.fee_off_percent
  FROM (SELECT provider_user_id, count(*)::int AS n, max(starts_at) AS last FROM app.counted_visits WHERE booked_by_user_id = app.current_user_id() AND starts_at > now() - interval '1 year' GROUP BY 1) c
  JOIN app.provider_profiles p ON p.user_id = c.provider_user_id AND p.verification_status = 'APPROVED' AND app.account_active(p.user_id)
  LEFT JOIN LATERAL (SELECT * FROM app.together_steps t WHERE t.after_visits > c.n ORDER BY t.after_visits LIMIT 1) s ON true
  WHERE app.flag_on('rewards.program') AND EXISTS (SELECT 1 FROM app.together_steps)
  ORDER BY c.last DESC LIMIT 4
$$;
CREATE FUNCTION app.my_nurse_bonus() RETURNS TABLE (month date, done int, visits int, bonus_piasters int, given boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_me text := app.current_user_id();
BEGIN
  IF v_me IS NULL OR NOT app.flag_on('rewards.nurse_bonus') OR app.member_kind_of(v_me) <> 'NURSE' THEN RETURN; END IF;
  PERFORM app.nurse_bonus_give(v_me);
  RETURN QUERY SELECT app.cairo_month(now()), v.done, s.visits, coalesce(g.amount_piasters, s.bonus_piasters), g.visits IS NOT NULL
    FROM app.nurse_bonus_steps s CROSS JOIN app.nurse_month_visits(v_me, app.cairo_month(now())) v
    LEFT JOIN app.nurse_bonuses g ON g.provider_user_id = v_me AND g.month = app.cairo_month(now()) AND g.visits = s.visits ORDER BY s.visits;
END $$;
-- A clinician's own way to the title this month. Never anyone else's.
CREATE FUNCTION app.my_month() RETURNS TABLE (month date, reviews int, average numeric, need_reviews int, need_average numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT app.cairo_month(now()), coalesce(v.reviews, 0), v.average, s.title_min_reviews, s.title_min_average
  FROM app.reward_settings s LEFT JOIN app.month_votes(app.cairo_month(now())) v ON v.provider_user_id = app.current_user_id()
  WHERE app.flag_on('rewards.month_titles') AND app.member_kind_of(app.current_user_id()) <> 'PATIENT'
$$;
-- What patients see on a clinician's page: what was earned, never what is missing.
CREATE FUNCTION app.clinician_badges(p_user text) RETURNS TABLE (code text, metric text, threshold int, name_ar text, name_en text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT a.code, a.metric, a.threshold, a.name_ar, a.name_en FROM app.achievements_earned e JOIN app.achievements a ON a.code = e.code
  JOIN app.provider_profiles p ON p.user_id = e.user_id AND p.verification_status = 'APPROVED' AND (NOT p.is_demo OR app.demo_visible())
  WHERE e.user_id = p_user AND a.audience::text = p.provider_type::text AND a.metric NOT IN ('month_titles') AND a.threshold > 1 AND app.flag_on('rewards.program') ORDER BY a.sort DESC
$$;

-- ------------------------------------------------------------------ 9. the worker's round
CREATE FUNCTION app.rewards_round() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_user text;
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  PERFORM app.month_titles_decide();
  FOR v_user IN SELECT DISTINCT provider_user_id FROM app.counted_visits WHERE completed_at > now() - interval '3 days'
                UNION SELECT provider_user_id FROM app.provider_reviews WHERE created_at > now() - interval '3 days'
                UNION SELECT provider_user_id FROM app.month_titles WHERE decided_at > now() - interval '3 days' AND provider_user_id IS NOT NULL LOOP
    PERFORM app.nurse_bonus_give(v_user);
    PERFORM app.achievements_collect(v_user);
  END LOOP;
END $$;

-- ------------------------------------------------------------------ 10. the owner's figures
CREATE FUNCTION app.reward_may_manage() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN IF NOT app.has_permission('finance.manage') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF; END $$;

CREATE FUNCTION app.achievement_set(p_code text, p_threshold int, p_gift int, p_active boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE b app.achievements%ROWTYPE;
BEGIN
  PERFORM app.reward_may_manage();
  SELECT * INTO b FROM app.achievements WHERE code = p_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  UPDATE app.achievements SET threshold = p_threshold, gift_percent = p_gift, active = p_active WHERE code = p_code;
  PERFORM app.write_audit('rewards.achievement.changed', 'achievement', p_code, NULL,
    jsonb_build_object('from', jsonb_build_object('threshold', b.threshold, 'gift', b.gift_percent, 'active', b.active), 'to', jsonb_build_object('threshold', p_threshold, 'gift', p_gift, 'active', p_active)));
END $$;
-- The whole ladder at once: [[visits, amount], …]. Bookings and bonuses already made keep what they were made with.
CREATE FUNCTION app.reward_steps_set(p_ladder text, p_steps jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_before jsonb;
BEGIN
  PERFORM app.reward_may_manage();
  IF jsonb_array_length(p_steps) > 6 THEN RAISE EXCEPTION 'TOO_MANY_STEPS' USING ERRCODE = 'P0001'; END IF;
  IF p_ladder = 'together' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_array(after_visits, fee_off_percent) ORDER BY after_visits), '[]') INTO v_before FROM app.together_steps;
    DELETE FROM app.together_steps;
    INSERT INTO app.together_steps SELECT (s ->> 0)::int, (s ->> 1)::int FROM jsonb_array_elements(p_steps) s;
  ELSIF p_ladder = 'nurse_bonus' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_array(visits, bonus_piasters) ORDER BY visits), '[]') INTO v_before FROM app.nurse_bonus_steps;
    DELETE FROM app.nurse_bonus_steps;
    INSERT INTO app.nurse_bonus_steps SELECT (s ->> 0)::int, (s ->> 1)::int FROM jsonb_array_elements(p_steps) s;
  ELSE RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.write_audit('rewards.steps.changed', 'reward_steps', p_ladder, NULL, jsonb_build_object('from', v_before, 'to', p_steps));
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'STEP_TWICE' USING ERRCODE = 'P0001';
END $$;
CREATE FUNCTION app.reward_settings_set(p_gift_days int, p_min_reviews int, p_min_average numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE b app.reward_settings%ROWTYPE;
BEGIN
  PERFORM app.reward_may_manage();
  SELECT * INTO b FROM app.reward_settings FOR UPDATE;
  UPDATE app.reward_settings SET gift_days = p_gift_days, title_min_reviews = p_min_reviews, title_min_average = p_min_average;
  PERFORM app.write_audit('rewards.settings.changed', 'reward_settings', 'settings', NULL, jsonb_build_object('from', to_jsonb(b) - 'only_row',
    'to', jsonb_build_object('gift_days', p_gift_days, 'title_min_reviews', p_min_reviews, 'title_min_average', p_min_average)));
END $$;
CREATE FUNCTION app.month_title_withdraw(p_month date, p_kind app.provider_type, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  PERFORM app.reward_may_manage();
  UPDATE app.month_titles SET withdrawn_at = now(), withdrawn_reason = btrim(p_reason)
    WHERE month = p_month AND kind = p_kind AND (NOT test_data OR app.demo_visible()) AND provider_user_id IS NOT NULL AND withdrawn_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.write_audit('rewards.title.withdrawn', 'month_title', to_char(p_month, 'YYYY-MM') || ':' || p_kind, NULL, jsonb_build_object('reason', btrim(p_reason)));
END $$;
-- What the app took and what it gave, month by month, so that the figures are set with open eyes.
CREATE FUNCTION app.rewards_money(p_months int) RETURNS TABLE (month date, visits int, fees_piasters bigint, fee_off_piasters bigint, bonus_piasters bigint, gifts_piasters bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NOT app.has_permission('finance.read') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT m.month, v.n, v.fees, v.off, b.given, g.given
    FROM (SELECT (app.cairo_month(now()) - make_interval(months => i))::date AS month FROM generate_series(0, least(p_months, 24) - 1) i) m,
    LATERAL (SELECT count(*)::int AS n, coalesce(sum(c.service_fee_piasters), 0)::bigint AS fees, coalesce(sum(c.together_off_piasters), 0)::bigint AS off FROM app.counted_visits c
             WHERE app.cairo_month(c.starts_at) = m.month AND (app.demo_visible() OR NOT app.is_test_clinician(c.provider_user_id))) v,
    LATERAL (SELECT coalesce(sum(n.amount_piasters), 0)::bigint AS given FROM app.nurse_bonuses n WHERE n.month = m.month AND (app.demo_visible() OR NOT app.is_test_clinician(n.provider_user_id))) b,
    LATERAL (SELECT coalesce(sum(o.discount_piasters), 0)::bigint AS given FROM app.orders o JOIN app.discounts d ON d.id = o.discount_id AND d.user_id IS NOT NULL
             WHERE o.payment_status IN ('PAID', 'SETTLED') AND app.cairo_month(o.created_at) = m.month AND (app.demo_visible() OR NOT o.is_demo)) g
    ORDER BY m.month DESC;
END $$;

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'app' AND p.proname = ANY (ARRAY[
    'visit_earning', 'cairo_month', 'member_kind_of', 'reward_metrics', 'achievements_collect', 'gift_spent', 'order_gift_guard', 'together_visits', 'together_off', 'together_amount', 'my_service_fee',
    'nurse_month_visits', 'nurse_bonus_give', 'month_votes', 'month_titles_decide', 'month_titles_now', 'my_achievements', 'achievements_seen', 'my_gifts', 'my_together', 'my_nurse_bonus', 'my_month',
    'clinician_badges', 'rewards_round', 'reward_may_manage', 'achievement_set', 'reward_steps_set', 'reward_settings_set', 'month_title_withdraw', 'rewards_money']) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF f.proname = ANY (ARRAY['my_service_fee', 'month_titles_now', 'my_achievements', 'achievements_seen', 'my_gifts', 'my_together', 'my_nurse_bonus', 'my_month', 'clinician_badges', 'rewards_round',
      'achievement_set', 'reward_steps_set', 'reward_settings_set', 'month_title_withdraw', 'rewards_money']) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO ghayarly_app', f.sig);
    END IF;
  END LOOP;
END $$;
