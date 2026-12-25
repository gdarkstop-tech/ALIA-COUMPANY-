-- 0037 — Advertisements inside the app (ADR 0030).
--
-- An ad belongs to a place (patient home, store, list of clinicians), never to a person: nothing about the viewer is
-- read to choose one, health data least of all. It leads to a verified clinician, a product that is on sale, or a
-- screen of the app. Commerce staff write ads; the text goes live only after someone who may approve medical product
-- text has approved it, and any change to it needs a new approval.

-- ------------------------------------------------------------------ permission
CREATE OR REPLACE FUNCTION app.role_has_permission(p_role app.role, p_permission text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE p_role
    WHEN 'ADMIN' THEN p_permission = ANY (ARRAY[
      'provider.verification.review', 'provider.verification.decide', 'provider.capacity.manage_any',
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

-- ------------------------------------------------------------------ ads
CREATE TYPE app.promotion_placement AS ENUM ('PATIENT_HOME', 'STORE', 'CARE');
CREATE TYPE app.promotion_kind AS ENUM ('PROVIDER', 'PRODUCT', 'PAGE');
CREATE TYPE app.promotion_page AS ENUM ('STORE', 'DOCTORS', 'NURSES', 'HEALTH_FILE');

CREATE TABLE app.promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  placement app.promotion_placement NOT NULL,
  kind app.promotion_kind NOT NULL,
  provider_user_id text REFERENCES app.provider_profiles (user_id) ON DELETE CASCADE,
  product_id uuid REFERENCES app.products (id) ON DELETE CASCADE,
  page app.promotion_page,
  -- Optional for a clinician or a product: their own name is the title then.
  title_ar text CHECK (title_ar IS NULL OR length(btrim(title_ar)) BETWEEN 3 AND 60),
  title_en text CHECK (title_en IS NULL OR length(btrim(title_en)) BETWEEN 3 AND 60),
  body_ar text NOT NULL CHECK (length(btrim(body_ar)) BETWEEN 3 AND 110),
  body_en text NOT NULL CHECK (length(btrim(body_en)) BETWEEN 3 AND 110),
  priority int NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 100),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  active boolean NOT NULL DEFAULT false,
  approved_at timestamptz,
  approved_by_user_id text REFERENCES auth."user" ("id") ON DELETE SET NULL,
  is_demo boolean NOT NULL DEFAULT false,
  created_by_user_id text REFERENCES auth."user" ("id") ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT promotion_target CHECK (
    (kind = 'PROVIDER') = (provider_user_id IS NOT NULL) AND (kind = 'PRODUCT') = (product_id IS NOT NULL) AND (kind = 'PAGE') = (page IS NOT NULL)),
  CONSTRAINT promotion_title CHECK ((title_ar IS NULL) = (title_en IS NULL) AND (kind <> 'PAGE' OR title_ar IS NOT NULL)),
  CONSTRAINT promotion_window CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX promotions_live_idx ON app.promotions (placement, priority DESC) WHERE active AND approved_at IS NOT NULL;
CREATE INDEX promotions_provider_idx ON app.promotions (provider_user_id) WHERE provider_user_id IS NOT NULL;
CREATE INDEX promotions_product_idx ON app.promotions (product_id) WHERE product_id IS NOT NULL;
CREATE TRIGGER promotions_touch BEFORE UPDATE ON app.promotions FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

/** What an approver saw is what is shown: changed words or a changed target need a new approval. */
CREATE FUNCTION app.promotion_reset_approval() RETURNS trigger LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
BEGIN
  IF (NEW.kind, NEW.provider_user_id, NEW.product_id, NEW.page, NEW.title_ar, NEW.title_en, NEW.body_ar, NEW.body_en)
     IS DISTINCT FROM (OLD.kind, OLD.provider_user_id, OLD.product_id, OLD.page, OLD.title_ar, OLD.title_en, OLD.body_ar, OLD.body_en) THEN
    NEW.approved_at := NULL;
    NEW.approved_by_user_id := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER promotions_reset_approval BEFORE UPDATE ON app.promotions FOR EACH ROW EXECUTE FUNCTION app.promotion_reset_approval();

ALTER TABLE app.promotions ENABLE ROW LEVEL SECURITY;
-- The target decides too: provider_profiles and products are read with the viewer's own rights, so a clinician who
-- is suspended, away or fully booked, or a product taken off sale, takes the ad down by itself.
CREATE POLICY promotions_live ON app.promotions FOR SELECT TO ghayarly_app
  USING (app.current_user_id() IS NOT NULL AND active AND approved_at IS NOT NULL AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())
         AND app.catalog_visible(is_demo)
         AND (kind <> 'PROVIDER' OR EXISTS (
               SELECT 1 FROM app.provider_profiles p
               WHERE p.user_id = provider_user_id AND p.verification_status = 'APPROVED' AND NOT p.temporarily_unavailable
                 AND p.availability_status IN ('ACCEPTING_NEW_PATIENTS', 'AVAILABLE_NOW', 'AVAILABLE_TODAY', 'LIMITED_AVAILABILITY', 'SCHEDULED_ONLY')))
         AND (kind <> 'PRODUCT' OR app.product_visible(product_id)));
CREATE POLICY promotions_staff ON app.promotions FOR SELECT TO ghayarly_app
  USING (app.has_permission('ads.manage') OR app.has_permission('catalog.content.approve'));
CREATE POLICY promotions_insert ON app.promotions FOR INSERT TO ghayarly_app
  WITH CHECK (app.has_permission('ads.manage') AND created_by_user_id = app.current_user_id() AND NOT is_demo AND approved_at IS NULL);
CREATE POLICY promotions_update ON app.promotions FOR UPDATE TO ghayarly_app
  USING (app.has_permission('ads.manage')) WITH CHECK (app.has_permission('ads.manage'));
CREATE POLICY promotions_delete ON app.promotions FOR DELETE TO ghayarly_app USING (app.has_permission('ads.manage'));
GRANT SELECT, DELETE ON app.promotions TO ghayarly_app;
-- Approval and the demo mark cannot be written by the application.
GRANT INSERT (placement, kind, provider_user_id, product_id, page, title_ar, title_en, body_ar, body_en, priority, starts_at, ends_at, active, created_by_user_id) ON app.promotions TO ghayarly_app;
GRANT UPDATE (placement, kind, provider_user_id, product_id, page, title_ar, title_en, body_ar, body_en, priority, starts_at, ends_at, active) ON app.promotions TO ghayarly_app;

CREATE FUNCTION app.promotion_approve(p_promotion uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r app.promotions%ROWTYPE;
BEGIN
  IF NOT app.has_permission('catalog.content.approve') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM app.promotions WHERE id = p_promotion FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROMOTION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  UPDATE app.promotions SET approved_at = clock_timestamp(), approved_by_user_id = app.current_user_id() WHERE id = p_promotion;
  PERFORM app.write_audit('promotion.approved', 'promotion', p_promotion::text, NULL,
                          jsonb_build_object('titleAr', r.title_ar, 'bodyAr', r.body_ar, 'bodyEn', r.body_en));
END $$;
REVOKE ALL ON FUNCTION app.promotion_approve(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.promotion_approve(uuid) TO ghayarly_app;
