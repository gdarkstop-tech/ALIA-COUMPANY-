-- ADR 0042, changed on 1 January 2027: what is given for an achievement is decided by the owner, when it is time. Until then an
-- achievement is a badge. No gift is set by default, and the ones the test link gave out are closed.
UPDATE app.achievements SET gift_percent = NULL WHERE gift_percent IS NOT NULL;
UPDATE app.discounts SET active = false WHERE user_id IS NOT NULL AND active;
UPDATE app.feature_flags SET description = 'Achievements for patients, nurses and doctors. What is given for them, if anything, is set in the console (Rewards): nothing until then.' WHERE key = 'rewards.program';

-- Staying is an achievement too: months with us, and months in which visits went through the app.
ALTER TABLE app.achievements DROP CONSTRAINT metric_of_audience, ADD CONSTRAINT metric_of_audience CHECK (CASE audience
  WHEN 'PATIENT' THEN metric IN ('visits', 'same_clinician', 'orders', 'family', 'reviews_written', 'photo_days', 'reading_days', 'reminders', 'healed', 'months', 'visit_months')
  ELSE metric IN ('visits', 'returning', 'on_time', 'fast_answers', 'same_day', 'reviews', 'good_reviews', 'month_titles', 'months', 'busy_months') END);
INSERT INTO app.achievements (code, audience, metric, threshold, name_ar, name_en, sort) VALUES
  ('P_MONTH_1', 'PATIENT', 'months', 1, 'شهر معنا', 'A month with us', 12),
  ('P_VISIT_MONTHS_3', 'PATIENT', 'visit_months', 3, 'شهر بعد شهر', 'Month after month', 35),
  ('P_MONTHS_6', 'PATIENT', 'months', 6, 'نصف سنة معنا', 'Half a year with us', 45),
  ('N_MONTH_1', 'NURSE', 'months', 1, 'شهر معنا', 'A month with us', 12),
  ('N_BUSY_MONTHS_3', 'NURSE', 'busy_months', 3, 'شهر بعد شهر', 'Month after month', 25),
  ('N_MONTHS_6', 'NURSE', 'months', 6, 'نصف سنة معنا', 'Half a year with us', 45),
  ('D_MONTH_1', 'DOCTOR', 'months', 1, 'شهر معنا', 'A month with us', 12),
  ('D_BUSY_MONTHS_3', 'DOCTOR', 'busy_months', 3, 'شهر بعد شهر', 'Month after month', 25),
  ('D_MONTHS_6', 'DOCTOR', 'months', 6, 'نصف سنة معنا', 'Half a year with us', 45);

-- Full months since somebody joined, on the calendar of Cairo. For a clinician: since their application, like the years (ADR 0041).
CREATE FUNCTION app.months_with_us(p_user text) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT greatest(0, extract(year FROM a.gone) * 12 + extract(month FROM a.gone))::int FROM (
    SELECT age((now() AT TIME ZONE 'Africa/Cairo')::date, (coalesce(p.created_at, u."createdAt") AT TIME ZONE 'Africa/Cairo')::date) AS gone
    FROM auth."user" u LEFT JOIN app.provider_profiles p ON p.user_id = u.id AND p.verification_status = 'APPROVED' WHERE u.id = p_user) a
$$;
REVOKE ALL ON FUNCTION app.months_with_us(text) FROM PUBLIC;

ALTER FUNCTION app.reward_metrics(text, app.member_kind) RENAME TO reward_metrics_done;
CREATE FUNCTION app.reward_metrics(p_user text, p_kind app.member_kind) RETURNS TABLE (metric text, value int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT * FROM app.reward_metrics_done(p_user, p_kind)
  UNION ALL SELECT 'months', app.months_with_us(p_user)
  UNION ALL SELECT 'visit_months', (SELECT count(DISTINCT app.cairo_month(starts_at))::int FROM app.counted_visits WHERE booked_by_user_id = p_user) WHERE p_kind = 'PATIENT'
  -- Four visits make a month somebody works with the app, not one that only touched it.
  UNION ALL SELECT 'busy_months', (SELECT count(*)::int FROM (SELECT 1 FROM app.counted_visits WHERE provider_user_id = p_user GROUP BY app.cairo_month(starts_at) HAVING count(*) >= 4) m) WHERE p_kind <> 'PATIENT'
$$;
REVOKE ALL ON FUNCTION app.reward_metrics(text, app.member_kind) FROM PUBLIC;

-- The page already says how long a clinician has been here.
CREATE OR REPLACE FUNCTION app.clinician_badges(p_user text) RETURNS TABLE (code text, metric text, threshold int, name_ar text, name_en text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT a.code, a.metric, a.threshold, a.name_ar, a.name_en FROM app.achievements_earned e JOIN app.achievements a ON a.code = e.code
  JOIN app.provider_profiles p ON p.user_id = e.user_id AND p.verification_status = 'APPROVED' AND (NOT p.is_demo OR app.demo_visible())
  WHERE e.user_id = p_user AND a.audience::text = p.provider_type::text AND a.metric NOT IN ('month_titles', 'months') AND a.threshold > 1 AND app.flag_on('rewards.program') ORDER BY a.sort DESC
$$;
