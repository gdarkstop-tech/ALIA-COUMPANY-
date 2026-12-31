-- ADR 0036. Everything is paid by card: store orders (0032) and, from now on, visits. Nothing is paid in cash.
--  - A visit is paid after the clinician accepted it, and before it starts. Not paid in time: the hour is free again.
--  - A paid visit that will not happen is refunded in full, without anyone asking for it.
--  - The demo has a test card of its own (provider DEMO): always in test mode, only for demo data, never real money.

-- ------------------------------------------------------------------ the governorates added in 0042, closed until opened
INSERT INTO app.delivery_zones (governorate) SELECT unnest(enum_range(NULL::app.governorate)) ON CONFLICT DO NOTHING;
INSERT INTO app.home_care_regions (governorate) SELECT unnest(enum_range(NULL::app.governorate)) ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------------ payments of an order or of a visit
ALTER TABLE app.payments DROP CONSTRAINT payments_provider_check;
ALTER TABLE app.payments ADD CONSTRAINT payments_provider_check CHECK (provider = 'PAYMOB' OR (provider = 'DEMO' AND mode = 'TEST'));
ALTER TABLE app.payments ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE app.payments ADD COLUMN appointment_id uuid REFERENCES app.appointments (id) ON DELETE RESTRICT;
ALTER TABLE app.payments ADD CONSTRAINT payments_one_subject CHECK (num_nonnulls(order_id, appointment_id) = 1);
CREATE INDEX payments_appointment_idx ON app.payments (appointment_id, created_at DESC) WHERE appointment_id IS NOT NULL;
DROP POLICY payments_select ON app.payments;
CREATE POLICY payments_select ON app.payments FOR SELECT TO ghayarly_app
  USING (app.has_permission('payments.read')
    OR EXISTS (SELECT 1 FROM app.orders o WHERE o.id = order_id AND o.user_id = app.current_user_id())
    OR EXISTS (SELECT 1 FROM app.appointments a WHERE a.id = appointment_id AND a.booked_by_user_id = app.current_user_id()));

ALTER TABLE app.refunds ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE app.refunds ADD COLUMN appointment_id uuid REFERENCES app.appointments (id) ON DELETE RESTRICT;
ALTER TABLE app.refunds ADD CONSTRAINT refunds_one_subject CHECK (num_nonnulls(order_id, appointment_id) = 1);
-- Nobody asks for the refund of a cancelled visit: the cancellation does.
ALTER TABLE app.refunds ALTER COLUMN requested_by_user_id DROP NOT NULL;
CREATE UNIQUE INDEX refunds_one_per_visit_payment ON app.refunds (payment_id) WHERE appointment_id IS NOT NULL AND status <> 'FAILED';
DROP POLICY refunds_select ON app.refunds;
CREATE POLICY refunds_select ON app.refunds FOR SELECT TO ghayarly_app
  USING (app.has_permission('payments.read')
    OR EXISTS (SELECT 1 FROM app.orders o WHERE o.id = order_id AND o.user_id = app.current_user_id())
    OR EXISTS (SELECT 1 FROM app.appointments a WHERE a.id = appointment_id AND a.booked_by_user_id = app.current_user_id()));

-- ------------------------------------------------------------------ visits
ALTER TABLE app.appointments DROP CONSTRAINT appointments_payment_method_check;
UPDATE app.appointments SET payment_method = 'CARD';
ALTER TABLE app.appointments ALTER COLUMN payment_method SET DEFAULT 'CARD';
ALTER TABLE app.appointments ADD CONSTRAINT appointments_payment_method_check CHECK (payment_method = 'CARD');
ALTER TABLE app.appointments
  ADD COLUMN payment_status app.payment_status NOT NULL DEFAULT 'UNPAID',
  -- Set when the clinician accepts; the visit is cancelled when it passes unpaid. Visits accepted before this rule have none.
  ADD COLUMN pay_by timestamptz,
  ADD COLUMN paid_at timestamptz;
CREATE INDEX appointments_pay_by_idx ON app.appointments (pay_by) WHERE status = 'CONFIRMED' AND pay_by IS NOT NULL;

ALTER TABLE app.appointments DROP CONSTRAINT appointments_cancelled_by_check;
ALTER TABLE app.appointments ADD CONSTRAINT appointments_cancelled_by_check CHECK (cancelled_by IS NULL OR cancelled_by IN ('PATIENT', 'PROVIDER', 'ADMIN', 'SYSTEM'));
ALTER TABLE app.appointment_events DROP CONSTRAINT appointment_events_event_check;
ALTER TABLE app.appointment_events ADD CONSTRAINT appointment_events_event_check CHECK (event IN
  ('REQUESTED', 'CONFIRMED', 'DECLINED', 'RESCHEDULED', 'CANCELLED', 'EXPIRED', 'STARTED', 'COMPLETED', 'NO_SHOW', 'VISIT_FAILED', 'ISSUE_REPORTED',
   'PAID', 'PAYMENT_FAILED', 'UNPAID', 'REFUND_REQUESTED', 'REFUNDED', 'REFUND_FAILED'));

-- How long the patient has to pay: a day, but until two hours before the visit, and never less than half an hour.
CREATE FUNCTION app.visit_pay_by(p_starts_at timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = app, pg_temp AS $$
  SELECT least(p_starts_at, greatest(now() + interval '30 minutes', least(now() + interval '24 hours', p_starts_at - interval '2 hours')))
$$;

CREATE FUNCTION app.appointment_pay_window() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NEW.status = 'CONFIRMED' AND NEW.price_piasters > 0 AND NEW.payment_status NOT IN ('AUTHORIZED', 'PAID', 'SETTLED') THEN
    IF OLD.status <> 'CONFIRMED' OR OLD.starts_at <> NEW.starts_at THEN NEW.pay_by := app.visit_pay_by(NEW.starts_at); END IF;
  ELSE
    -- The deadline is still there only while the visit is unpaid: nobody starts a visit that was not paid for.
    IF NEW.status IN ('IN_PROGRESS', 'COMPLETED') AND OLD.status = 'CONFIRMED' AND OLD.pay_by IS NOT NULL THEN RAISE EXCEPTION 'VISIT_NOT_PAID' USING ERRCODE = 'P0001'; END IF;
    NEW.pay_by := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER appointments_pay_window BEFORE UPDATE OF status, starts_at, payment_status ON app.appointments
  FOR EACH ROW EXECUTE FUNCTION app.appointment_pay_window();

-- Opens the full refund of what was paid for a visit (once per payment).
CREATE FUNCTION app.visit_refund_open(p_appointment uuid, p_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE p app.payments%ROWTYPE; a app.appointments%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO p FROM app.payments WHERE appointment_id = p_appointment AND status IN ('PAID', 'SETTLED') AND transaction_id IS NOT NULL ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO a FROM app.appointments WHERE id = p_appointment;
  INSERT INTO app.refunds (appointment_id, payment_id, amount_piasters, reason, status, requested_by_user_id)
  VALUES (p_appointment, p.id, p.amount_piasters - p.refunded_piasters, p_reason, 'REQUESTED', app.current_user_id())
  ON CONFLICT DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN PERFORM app.appointment_log(p_appointment, 'SYSTEM', 'REFUND_REQUESTED', a.status, a.status, NULL, NULL, NULL); END IF;
  RETURN v_id;
END $$;

CREATE FUNCTION app.appointment_refund_when_off() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  PERFORM app.visit_refund_open(NEW.id, 'Visit ' || lower(NEW.status::text));
  RETURN NULL;
END $$;
-- Off, or the clinician could not make it. Other failed visits and no-shows are decided by people (app.visit_refund_by_staff).
CREATE TRIGGER appointments_refund_when_off AFTER UPDATE OF status ON app.appointments FOR EACH ROW
  WHEN ((NEW.status IN ('CANCELLED', 'DECLINED', 'EXPIRED') OR (NEW.status = 'VISIT_FAILED' AND NEW.failure_category = 'PROVIDER_UNABLE')) AND OLD.status IS DISTINCT FROM NEW.status AND NEW.payment_status IN ('PAID', 'SETTLED'))
  EXECUTE FUNCTION app.appointment_refund_when_off();

CREATE FUNCTION app.visit_refund_by_staff(p_appointment uuid, p_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT app.has_permission('payments.refund') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM app.appointments WHERE id = p_appointment FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'APPOINTMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  v_id := app.visit_refund_open(p_appointment, p_reason);
  IF v_id IS NULL THEN RAISE EXCEPTION 'NOTHING_TO_REFUND' USING ERRCODE = 'P0001'; END IF;
  RETURN v_id;
END $$;

-- ------------------------------------------------------------------ starting a payment
DROP FUNCTION app.payment_open(uuid, text, text, text);
CREATE FUNCTION app.payment_open(p_order uuid, p_mode text, p_intention text, p_provider_order text, p_provider text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE o app.orders%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO o FROM app.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR (app.current_user_id() IS NOT NULL AND o.user_id <> app.current_user_id()) THEN RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF o.status <> 'PENDING_PAYMENT' OR o.payment_expires_at <= now() THEN RAISE EXCEPTION 'ORDER_NOT_PAYABLE' USING ERRCODE = 'P0001'; END IF;
  IF o.payment_status IN ('PAID', 'AUTHORIZED', 'SETTLED') THEN RAISE EXCEPTION 'ALREADY_PAID' USING ERRCODE = 'P0001'; END IF;
  -- The test card buys test products only, and only while demo data is shown at all.
  IF p_provider = 'DEMO' AND NOT (o.is_demo AND app.demo_visible()) THEN RAISE EXCEPTION 'TEST_CARD_NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  INSERT INTO app.payments (order_id, provider, mode, amount_piasters, intention_id, provider_order_id)
  VALUES (p_order, p_provider, p_mode, o.total_piasters, p_intention, p_provider_order) RETURNING id INTO v_id;
  UPDATE app.orders SET payment_status = 'PENDING' WHERE id = p_order;
  PERFORM app.order_log(p_order, 'CUSTOMER', 'PAYMENT_STARTED', NULL);
  RETURN v_id;
END $$;

CREATE FUNCTION app.visit_payment_open(p_appointment uuid, p_mode text, p_intention text, p_provider_order text, p_provider text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE a app.appointments%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO a FROM app.appointments WHERE id = p_appointment FOR UPDATE;
  IF NOT FOUND OR a.booked_by_user_id IS DISTINCT FROM app.current_user_id() THEN RAISE EXCEPTION 'APPOINTMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF a.payment_status IN ('PAID', 'AUTHORIZED', 'SETTLED') THEN RAISE EXCEPTION 'ALREADY_PAID' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'CONFIRMED' OR a.price_piasters <= 0 OR a.starts_at <= now() OR (a.pay_by IS NOT NULL AND a.pay_by <= now()) THEN RAISE EXCEPTION 'VISIT_NOT_PAYABLE' USING ERRCODE = 'P0001'; END IF;
  IF p_provider = 'DEMO' AND NOT app.demo_visible() THEN RAISE EXCEPTION 'TEST_CARD_NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  INSERT INTO app.payments (appointment_id, provider, mode, amount_piasters, intention_id, provider_order_id)
  VALUES (p_appointment, p_provider, p_mode, a.price_piasters, p_intention, p_provider_order) RETURNING id INTO v_id;
  UPDATE app.appointments SET payment_status = 'PENDING' WHERE id = p_appointment;
  RETURN v_id;
END $$;

-- ------------------------------------------------------------------ a verified transaction reaches a visit
-- `p_new` was worked out by payment_apply, which has already refused every step backwards.
CREATE FUNCTION app.visit_payment_applied(p_payment uuid, p_new app.payment_status, p_transaction text, p_failure text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE p app.payments%ROWTYPE; a app.appointments%ROWTYPE;
BEGIN
  SELECT * INTO p FROM app.payments WHERE id = p_payment;
  SELECT * INTO a FROM app.appointments WHERE id = p.appointment_id FOR UPDATE;
  IF p_new IN ('PAID', 'SETTLED') THEN
    IF a.payment_status NOT IN ('PAID', 'SETTLED', 'PARTIALLY_REFUNDED', 'REFUNDED') THEN
      UPDATE app.appointments SET payment_status = p_new, paid_at = clock_timestamp() WHERE id = a.id;
      PERFORM app.appointment_log(a.id, 'SYSTEM', 'PAID', a.status, a.status, NULL, NULL, NULL);
      -- The money came after the visit was called off: it goes straight back.
      IF a.status IN ('CANCELLED', 'DECLINED', 'EXPIRED') THEN PERFORM app.visit_refund_open(a.id, 'Paid after the visit was called off'); END IF;
    ELSIF p_new = 'SETTLED' AND a.payment_status = 'PAID' THEN
      UPDATE app.appointments SET payment_status = 'SETTLED' WHERE id = a.id;
    END IF;
  ELSIF p_new IN ('REFUNDED', 'PARTIALLY_REFUNDED', 'VOIDED') THEN
    UPDATE app.appointments SET payment_status = p_new WHERE id = a.id;
    PERFORM app.appointment_log(a.id, 'SYSTEM', 'REFUNDED', a.status, a.status, NULL, NULL, NULL);
  ELSIF p_new = 'AUTHORIZED' AND a.payment_status IN ('UNPAID', 'PENDING', 'FAILED') THEN
    UPDATE app.appointments SET payment_status = 'AUTHORIZED' WHERE id = a.id;
  ELSIF p_new = 'FAILED' AND a.payment_status IN ('UNPAID', 'PENDING') THEN
    UPDATE app.appointments SET payment_status = 'FAILED' WHERE id = a.id;
    PERFORM app.appointment_log(a.id, 'SYSTEM', 'PAYMENT_FAILED', a.status, a.status, NULL, NULL, NULL);
  END IF;
  RETURN jsonb_build_object('outcome', 'APPLIED', 'before', a.payment_status, 'after', (SELECT payment_status FROM app.appointments WHERE id = a.id));
END $$;
REVOKE ALL ON FUNCTION app.visit_payment_applied(uuid, app.payment_status, text, text), app.visit_refund_open(uuid, text) FROM PUBLIC;

-- As in 0032, with one more line: the payment of a visit goes to the visit.
CREATE OR REPLACE FUNCTION app.payment_apply(p_payment uuid, p_transaction text, p_success boolean, p_pending boolean, p_is_auth boolean,
  p_is_voided boolean, p_refunded_piasters int, p_is_settled boolean, p_failure text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  p app.payments%ROWTYPE;
  o app.orders%ROWTYPE;
  v_new app.payment_status;
  v_before app.payment_status;
  r record;
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM app.payments WHERE id = p_payment FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO o FROM app.orders WHERE id = p.order_id FOR UPDATE;
  v_before := coalesce(o.payment_status, (SELECT payment_status FROM app.appointments WHERE id = p.appointment_id));

  v_new := CASE
    WHEN p_is_voided THEN 'VOIDED'
    WHEN coalesce(p_refunded_piasters, 0) >= p.amount_piasters THEN 'REFUNDED'
    WHEN coalesce(p_refunded_piasters, 0) > 0 THEN 'PARTIALLY_REFUNDED'
    WHEN p_success AND NOT p_pending AND p_is_auth THEN 'AUTHORIZED'
    WHEN p_success AND NOT p_pending AND p_is_settled THEN 'SETTLED'
    WHEN p_success AND NOT p_pending THEN 'PAID'
    WHEN p_pending THEN 'PENDING'
    ELSE 'FAILED' END;

  -- Never backwards, and nothing twice.
  IF (p.status IN ('PAID', 'SETTLED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'VOIDED') AND v_new IN ('PENDING', 'FAILED', 'AUTHORIZED'))
     OR (p.status = 'SETTLED' AND v_new = 'PAID')
     OR (p.status IN ('REFUNDED', 'VOIDED') AND v_new <> p.status)
     OR (v_new = p.status AND p.transaction_id IS NOT DISTINCT FROM p_transaction AND p.refunded_piasters = coalesce(p_refunded_piasters, 0)) THEN
    RETURN jsonb_build_object('outcome', 'NO_CHANGE', 'before', v_before, 'after', v_before);
  END IF;

  UPDATE app.payments SET status = v_new, transaction_id = coalesce(p_transaction, transaction_id),
    refunded_piasters = greatest(refunded_piasters, coalesce(p_refunded_piasters, 0)),
    failure_code = CASE WHEN v_new = 'FAILED' THEN left(p_failure, 120) ELSE failure_code END,
    settled_at = CASE WHEN v_new = 'SETTLED' THEN coalesce(settled_at, clock_timestamp()) ELSE settled_at END,
    last_verified_at = clock_timestamp()
  WHERE id = p_payment;

  IF p.appointment_id IS NOT NULL THEN RETURN app.visit_payment_applied(p_payment, v_new, p_transaction, p_failure); END IF;

  IF v_new IN ('PAID', 'SETTLED') AND o.payment_status NOT IN ('PAID', 'SETTLED', 'PARTIALLY_REFUNDED', 'REFUNDED') THEN
    IF o.status = 'PENDING_PAYMENT' THEN
      -- Consume the reserved units: they leave stock now.
      FOR r IN SELECT * FROM app.order_reservations WHERE order_id = o.id AND status = 'ACTIVE' ORDER BY variant_id LOOP
        UPDATE app.product_variants SET reserved_quantity = reserved_quantity - r.quantity WHERE id = r.variant_id;
        PERFORM app.stock_apply(r.variant_id, -r.quantity, 'SALE', 'Order ' || o.reference);
        UPDATE app.order_reservations SET status = 'CONSUMED' WHERE order_id = o.id AND variant_id = r.variant_id;
      END LOOP;
      UPDATE app.orders SET status = 'CONFIRMED', payment_status = v_new, paid_at = clock_timestamp() WHERE id = o.id;
      PERFORM app.order_log(o.id, 'PAYMENT_PROVIDER', 'PAID', 'Transaction ' || coalesce(p_transaction, ''));
    ELSE
      -- Money arrived for an order that is no longer awaiting payment (expired or cancelled):
      -- record it truthfully and hand it to staff — refund or fulfil — never silently.
      UPDATE app.orders SET payment_status = v_new, paid_at = coalesce(paid_at, clock_timestamp()) WHERE id = o.id;
      PERFORM app.order_log(o.id, 'PAYMENT_PROVIDER', 'PAID_AFTER_CLOSE', 'Transaction ' || coalesce(p_transaction, ''));
      PERFORM app.open_incident('PAYMENT_MISMATCH', 'HIGH', 'COMMERCE', 'Payment received for closed order ' || o.reference,
        'Order status ' || o.status || '; refund or fulfil', 'order', o.id);
    END IF;
  ELSIF v_new = 'AUTHORIZED' THEN
    UPDATE app.orders SET payment_status = 'AUTHORIZED' WHERE id = o.id AND payment_status IN ('UNPAID', 'PENDING', 'FAILED');
    PERFORM app.order_log(o.id, 'PAYMENT_PROVIDER', 'AUTHORIZED', NULL);
  ELSIF v_new = 'SETTLED' THEN
    UPDATE app.orders SET payment_status = 'SETTLED' WHERE id = o.id AND payment_status = 'PAID';
  ELSIF v_new IN ('REFUNDED', 'PARTIALLY_REFUNDED', 'VOIDED') THEN
    UPDATE app.orders SET payment_status = v_new, refunded_piasters = greatest(refunded_piasters, coalesce(p_refunded_piasters, 0)) WHERE id = o.id;
    PERFORM app.order_log(o.id, 'PAYMENT_PROVIDER', v_new::text, NULL);
  ELSIF v_new = 'FAILED' AND o.payment_status IN ('UNPAID', 'PENDING') THEN
    UPDATE app.orders SET payment_status = 'FAILED' WHERE id = o.id;
    PERFORM app.order_log(o.id, 'PAYMENT_PROVIDER', 'PAYMENT_FAILED', left(p_failure, 200));
  END IF;
  RETURN jsonb_build_object('outcome', 'APPLIED', 'before', o.payment_status, 'after', (SELECT payment_status FROM app.orders WHERE id = o.id));
END $$;

-- ------------------------------------------------------------------ system: refunds and unpaid visits
CREATE FUNCTION app.visit_refunds_claim(p_limit int) RETURNS TABLE (refund_id uuid, appointment_id uuid, provider text, transaction_id text, amount_piasters int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
#variable_conflict use_column
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    WITH due AS (SELECT f.id FROM app.refunds f WHERE f.appointment_id IS NOT NULL AND f.status = 'REQUESTED' ORDER BY f.created_at LIMIT least(greatest(p_limit, 1), 100) FOR UPDATE SKIP LOCKED),
         taken AS (UPDATE app.refunds f SET status = 'PROCESSING' FROM due WHERE f.id = due.id RETURNING f.id, f.appointment_id, f.payment_id, f.amount_piasters)
    SELECT t.id, t.appointment_id, p.provider, p.transaction_id, t.amount_piasters FROM taken t JOIN app.payments p ON p.id = t.payment_id;
END $$;

CREATE FUNCTION app.visit_refund_settle(p_refund uuid, p_success boolean, p_reference text, p_failure text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE f app.refunds%ROWTYPE; a app.appointments%ROWTYPE;
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  SELECT * INTO f FROM app.refunds WHERE id = p_refund AND status = 'PROCESSING' AND appointment_id IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO a FROM app.appointments WHERE id = f.appointment_id FOR UPDATE;
  IF NOT p_success THEN
    UPDATE app.refunds SET status = 'FAILED', failure_code = left(p_failure, 120) WHERE id = p_refund;
    PERFORM app.appointment_log(a.id, 'SYSTEM', 'REFUND_FAILED', a.status, a.status, NULL, NULL, NULL);
    PERFORM app.open_incident('REFUND_FAILED', 'HIGH', 'COMMERCE', 'Refund failed for visit ' || a.reference, left(coalesce(p_failure, 'unknown'), 200), 'refund', p_refund);
    RETURN NULL;
  END IF;
  UPDATE app.refunds SET status = 'SUCCEEDED', provider_reference = left(p_reference, 60) WHERE id = p_refund;
  UPDATE app.payments SET refunded_piasters = refunded_piasters + f.amount_piasters, status = 'REFUNDED' WHERE id = f.payment_id;
  UPDATE app.appointments SET payment_status = 'REFUNDED' WHERE id = a.id;
  PERFORM app.appointment_log(a.id, 'SYSTEM', 'REFUNDED', a.status, a.status, NULL, NULL, NULL);
  RETURN a.id;
END $$;

-- Accepted visits that were not paid in time. A payment started in the last quarter of an hour is given the chance to arrive.
CREATE FUNCTION app.visits_cancel_unpaid() RETURNS SETOF uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r record;
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  FOR r IN SELECT a.id FROM app.appointments a WHERE a.status = 'CONFIRMED' AND a.pay_by <= now() AND a.payment_status IN ('UNPAID', 'PENDING', 'FAILED')
           AND NOT EXISTS (SELECT 1 FROM app.payments p WHERE p.appointment_id = a.id AND p.status = 'PENDING' AND p.created_at > now() - interval '15 minutes')
           FOR UPDATE SKIP LOCKED LOOP
    UPDATE app.appointments SET status = 'CANCELLED', cancelled_at = clock_timestamp(), cancelled_by = 'SYSTEM' WHERE id = r.id;
    PERFORM app.appointment_log(r.id, 'SYSTEM', 'UNPAID', 'CONFIRMED', 'CANCELLED', NULL, NULL, NULL);
    RETURN NEXT r.id;
  END LOOP;
END $$;

-- Paymob lookups know both subjects now; the test card has nothing to look up or to reconcile.
DROP FUNCTION app.payment_lookup(text);
CREATE FUNCTION app.payment_lookup(p_provider_order text) RETURNS TABLE (payment_id uuid, order_id uuid, appointment_id uuid, amount_piasters int, mode text,
  status app.payment_status, provider_order_id text, transaction_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT p.id, p.order_id, p.appointment_id, p.amount_piasters, p.mode, p.status, p.provider_order_id, p.transaction_id
    FROM app.payments p WHERE p.provider = 'PAYMOB' AND p.provider_order_id = p_provider_order;
END $$;
DROP FUNCTION app.payments_to_reconcile(int);
CREATE FUNCTION app.payments_to_reconcile(p_limit int) RETURNS TABLE (payment_id uuid, order_id uuid, appointment_id uuid, amount_piasters int, mode text,
  status app.payment_status, provider_order_id text, transaction_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF app.current_user_id() IS NOT NULL AND NOT app.has_permission('payments.read') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT p.id, p.order_id, p.appointment_id, p.amount_piasters, p.mode, p.status, p.provider_order_id, p.transaction_id
    FROM app.payments p
    WHERE p.provider = 'PAYMOB' AND p.provider_order_id IS NOT NULL AND (
      (p.status IN ('PENDING', 'AUTHORIZED', 'FAILED') AND p.created_at < now() - interval '10 minutes' AND p.created_at > now() - interval '3 days')
      OR (p.status IN ('PAID', 'PARTIALLY_REFUNDED') AND p.settled_at IS NULL AND p.created_at > now() - interval '30 days'))
    ORDER BY p.last_verified_at NULLS FIRST, p.created_at LIMIT least(greatest(p_limit, 1), 200);
END $$;
DROP FUNCTION app.payment_flag_mismatch(uuid, text);
CREATE FUNCTION app.payment_flag_mismatch(p_payment uuid, p_detail text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_kind text; v_id uuid; v_reference text;
BEGIN
  IF app.current_user_id() IS NOT NULL AND NOT app.has_permission('payments.refund') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT CASE WHEN p.order_id IS NULL THEN 'appointment' ELSE 'order' END, coalesce(p.order_id, p.appointment_id), coalesce(o.reference, a.reference)
    INTO v_kind, v_id, v_reference
    FROM app.payments p LEFT JOIN app.orders o ON o.id = p.order_id LEFT JOIN app.appointments a ON a.id = p.appointment_id WHERE p.id = p_payment;
  PERFORM app.open_incident('PAYMENT_MISMATCH', 'HIGH', 'COMMERCE', 'Payment does not match ' || coalesce(v_kind, '?') || ' ' || coalesce(v_reference, '?'), left(p_detail, 300), v_kind, v_id);
END $$;

-- Messages say until when the visit can be paid (as in 0031, with payBy).
CREATE OR REPLACE FUNCTION app.appointment_message_context(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  a app.appointments%ROWTYPE;
  v jsonb;
BEGIN
  SELECT * INTO a FROM app.appointments WHERE id = p_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF app.current_user_id() IS NOT NULL AND app.appointment_actor_role(a) IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'id', a.id, 'reference', a.reference, 'kind', a.kind, 'status', a.status, 'startsAt', a.starts_at, 'cancelledBy', a.cancelled_by, 'payBy', a.pay_by,
    'providerNameAr', a.provider_name_ar, 'providerNameEn', a.provider_name_en,
    'contacts', (
      SELECT coalesce(jsonb_agg(c), '[]'::jsonb) FROM (
        SELECT 'PATIENT' AS side, u.id AS "userId",
               CASE WHEN u.email LIKE '%@phone.ghayarly.invalid' OR u.email LIKE '%@deleted.invalid' THEN NULL ELSE u.email END AS email,
               coalesce(CASE WHEN u."phoneNumberVerified" THEN u."phoneNumber" END,
                        (SELECT pt.phone FROM app.patients pt JOIN app.patient_access pa ON pa.patient_id = pt.id
                          WHERE pa.user_id = u.id AND pa.relationship = 'SELF' AND pa.status = 'ACTIVE' LIMIT 1)) AS phone,
               coalesce(up.locale::text, 'ar') AS locale
        FROM auth."user" u LEFT JOIN app.user_profiles up ON up.user_id = u.id WHERE u.id = a.booked_by_user_id
        UNION ALL
        SELECT 'PROVIDER', u.id,
               CASE WHEN u.email LIKE '%@phone.ghayarly.invalid' OR u.email LIKE '%@deleted.invalid' THEN NULL ELSE u.email END,
               CASE WHEN u."phoneNumberVerified" THEN u."phoneNumber" END,
               coalesce(up.locale::text, 'ar')
        FROM auth."user" u LEFT JOIN app.user_profiles up ON up.user_id = u.id WHERE u.id = a.provider_user_id
      ) c))
  INTO v;
  RETURN v;
END $$;

-- ------------------------------------------------------------------ the demo's parcel
-- A test order paid with the test card moves on by itself, so the way to the door can be seen: prepared after 6 seconds,
-- on the road after 14, at the door after 4 minutes. Real orders move only when staff say so (app.order_fulfil).
CREATE FUNCTION app.demo_order_advance(p_order uuid) RETURNS app.order_status
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE o app.orders%ROWTYPE; v_age interval; v_step record;
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM app.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR NOT o.is_demo OR o.payment_status <> 'PAID' OR o.paid_at IS NULL
     OR NOT EXISTS (SELECT 1 FROM app.payments p WHERE p.order_id = o.id AND p.provider = 'DEMO' AND p.status = 'PAID') THEN RETURN o.status; END IF;
  v_age := now() - o.paid_at;
  FOR v_step IN SELECT * FROM (VALUES ('CONFIRMED', 'PROCESSING', interval '6 seconds'), ('PROCESSING', 'SHIPPED', interval '14 seconds'), ('SHIPPED', 'DELIVERED', interval '4 minutes')) s (f, t, after) LOOP
    IF o.status::text = v_step.f AND v_age >= v_step.after THEN
      UPDATE app.orders SET status = v_step.t::app.order_status,
        shipped_at = CASE WHEN v_step.t = 'SHIPPED' THEN o.paid_at + v_step.after ELSE shipped_at END,
        delivered_at = CASE WHEN v_step.t = 'DELIVERED' THEN o.paid_at + v_step.after ELSE delivered_at END
      WHERE id = p_order RETURNING * INTO o;
      PERFORM app.order_log(p_order, 'SYSTEM', v_step.t, 'Demo');
    END IF;
  END LOOP;
  RETURN o.status;
END $$;

REVOKE ALL ON FUNCTION app.payment_open(uuid, text, text, text, text), app.visit_payment_open(uuid, text, text, text, text), app.visit_refund_by_staff(uuid, text), app.visit_refunds_claim(int),
  app.visit_refund_settle(uuid, boolean, text, text), app.visits_cancel_unpaid(), app.payment_lookup(text), app.payments_to_reconcile(int),
  app.payment_flag_mismatch(uuid, text), app.demo_order_advance(uuid), app.visit_pay_by(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.payment_open(uuid, text, text, text, text), app.visit_payment_open(uuid, text, text, text, text), app.visit_refund_by_staff(uuid, text), app.visit_refunds_claim(int),
  app.visit_refund_settle(uuid, boolean, text, text), app.visits_cancel_unpaid(), app.payment_lookup(text), app.payments_to_reconcile(int),
  app.payment_flag_mismatch(uuid, text), app.demo_order_advance(uuid) TO ghayarly_app;
