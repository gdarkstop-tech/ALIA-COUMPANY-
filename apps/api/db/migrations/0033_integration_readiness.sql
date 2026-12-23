-- 0033 — Owner Setup Center (ADR 0024): integration connection checks and configuration-change
-- tracking for every non-AI integration (AI providers keep app.ai_provider_checks, ADR 0019).
-- Secrets never reach the database: a check stores a 12-hex HMAC fingerprint of the credentials,
-- configuration tracking stores only which variable *names* are set.

-- ------------------------------------------------------------------ permissions
-- integrations.manage — the Owner Setup Center (administrators only).
CREATE OR REPLACE FUNCTION app.role_has_permission(p_role app.role, p_permission text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE p_role
    WHEN 'ADMIN' THEN p_permission = ANY (ARRAY[
      'provider.verification.review', 'provider.verification.decide', 'provider.capacity.manage_any',
      'catalog.tetrasol.manage', 'catalog.services.manage', 'audit.read', 'users.read', 'users.roles.grant',
      'catalog.content.approve', 'catalog.brands.manage', 'users.status.manage', 'users.appeals.decide',
      'ai.config.manage', 'ai.usage.read', 'ai.eval.manage', 'ai.data.approve', 'knowledge.manage',
      'wound.registry.read', 'finance.read', 'finance.manage',
      'ops.read', 'ops.manage', 'orders.manage', 'payments.read', 'payments.refund', 'integrations.manage'])
    WHEN 'CLINICAL_REVIEWER' THEN p_permission = ANY (ARRAY['provider.verification.review', 'provider.verification.decide', 'catalog.content.approve', 'ai.clinical.review', 'ai.safety.review', 'knowledge.manage',
      'wound.registry.read', 'wound.research.review'])
    WHEN 'SUPPORT' THEN p_permission = ANY (ARRAY['users.read', 'provider.verification.review'])
    WHEN 'TRUST_AND_SAFETY' THEN p_permission = ANY (ARRAY['audit.read', 'safety.reports.read', 'users.read', 'users.status.manage', 'users.appeals.decide', 'ai.safety.review'])
    -- Commerce staff fulfil orders and see payment states — never appointments or clinical records.
    WHEN 'COMMERCE_MANAGER' THEN p_permission = ANY (ARRAY['catalog.tetrasol.manage', 'orders.manage', 'payments.read'])
    WHEN 'WOUND_RESEARCHER' THEN p_permission = ANY (ARRAY['wound.registry.read', 'wound.research.access'])
    WHEN 'PRESENTATION_APPROVER' THEN p_permission = ANY (ARRAY['wound.registry.read', 'wound.presentation.manage'])
    ELSE false
  END
$$;

-- ------------------------------------------------------------------ connection checks
CREATE TABLE app.integration_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration text NOT NULL CHECK (integration IN ('PAYMOB', 'EMAIL', 'SMS_TWILIO', 'SMS_VONAGE', 'OBJECT_STORAGE', 'APPLE_STOREKIT', 'GOOGLE_PLAY', 'PUSH')),
  -- CONNECTION: read-only call to the provider; LOCAL: configuration validated on the server only
  -- (never counts as VERIFIED); TEST_MESSAGE: a synthetic message to an allow-listed company recipient.
  kind text NOT NULL CHECK (kind IN ('CONNECTION', 'LOCAL', 'TEST_MESSAGE')),
  ok boolean NOT NULL,
  detail text NOT NULL CHECK (length(detail) <= 200),
  key_fingerprint text CHECK (key_fingerprint IS NULL OR key_fingerprint ~ '^[0-9a-f]{12}$'),
  environment text NOT NULL CHECK (environment IN ('development', 'test', 'production')),
  checked_by_user_id text REFERENCES auth."user" ("id") ON DELETE SET NULL,
  checked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX integration_checks_latest_idx ON app.integration_checks (integration, checked_at DESC);
CREATE TRIGGER integration_checks_append_only BEFORE UPDATE OR DELETE ON app.integration_checks FOR EACH ROW EXECUTE FUNCTION app.forbid_mutation();
ALTER TABLE app.integration_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY integration_checks_read ON app.integration_checks FOR SELECT TO ghayarly_app
  USING (app.has_permission('integrations.manage'));
CREATE POLICY integration_checks_insert ON app.integration_checks FOR INSERT TO ghayarly_app
  WITH CHECK (app.has_permission('integrations.manage') AND checked_by_user_id = app.current_user_id());
GRANT SELECT, INSERT ON app.integration_checks TO ghayarly_app;

-- ------------------------------------------------------------------ configuration tracking
-- What the running server saw at start-up, per integration: a fingerprint of the credential values
-- and the names of the variables that were set. Changes are written to the audit log by the server
-- itself (actor = system) — nobody can edit secrets through the application.
CREATE TABLE app.integration_config_state (
  integration text PRIMARY KEY CHECK (integration ~ '^[A-Z_]{2,30}$'),
  fingerprint text CHECK (fingerprint IS NULL OR fingerprint ~ '^[0-9a-f]{12}$'),
  vars_set text[] NOT NULL DEFAULT '{}',
  environment text NOT NULL CHECK (environment IN ('development', 'test', 'production')),
  observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE app.integration_config_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY integration_config_state_read ON app.integration_config_state FOR SELECT TO ghayarly_app
  USING (app.has_permission('integrations.manage'));
GRANT SELECT ON app.integration_config_state TO ghayarly_app;

-- p_items: [{ "integration": "PAYMOB", "fingerprint": "abc123def456" | null, "varsSet": ["PAYMOB_SECRET_KEY", …] }]
-- Only callable without a signed-in user (the server's start-up), so a request cannot forge it.
CREATE FUNCTION app.integration_config_observe(p_items jsonb, p_environment text) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  i jsonb;
  v_prev app.integration_config_state;
  v_vars text[];
  v_changed int := 0;
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RAISE EXCEPTION 'SYSTEM_ONLY' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 40 THEN RAISE EXCEPTION 'INVALID_ITEMS' USING ERRCODE = 'P0001'; END IF;
  FOR i IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_vars := ARRAY(SELECT jsonb_array_elements_text(coalesce(i->'varsSet', '[]'::jsonb)) ORDER BY 1);
    IF EXISTS (SELECT 1 FROM unnest(v_vars) v WHERE v !~ '^[A-Z][A-Z0-9_]{1,60}$') THEN RAISE EXCEPTION 'INVALID_VAR_NAME' USING ERRCODE = 'P0001'; END IF;
    SELECT * INTO v_prev FROM app.integration_config_state WHERE integration = i->>'integration';
    IF NOT FOUND OR v_prev.fingerprint IS DISTINCT FROM (i->>'fingerprint') OR v_prev.vars_set IS DISTINCT FROM v_vars THEN
      INSERT INTO app.audit_log (actor_user_id, action, entity_type, entity_id, metadata)
      VALUES (NULL, 'integration.config_changed', 'integration', i->>'integration', jsonb_build_object(
        'environment', p_environment,
        'firstSeen', NOT FOUND,
        'credentialsChanged', FOUND AND v_prev.fingerprint IS DISTINCT FROM (i->>'fingerprint'),
        'varsSet', to_jsonb(v_vars),
        'varsAdded', to_jsonb(ARRAY(SELECT unnest(v_vars) EXCEPT SELECT unnest(coalesce(v_prev.vars_set, '{}')))),
        'varsRemoved', to_jsonb(ARRAY(SELECT unnest(coalesce(v_prev.vars_set, '{}')) EXCEPT SELECT unnest(v_vars)))));
      INSERT INTO app.integration_config_state (integration, fingerprint, vars_set, environment, observed_at)
      VALUES (i->>'integration', i->>'fingerprint', v_vars, p_environment, clock_timestamp())
      ON CONFLICT (integration) DO UPDATE SET fingerprint = EXCLUDED.fingerprint, vars_set = EXCLUDED.vars_set, environment = EXCLUDED.environment, observed_at = EXCLUDED.observed_at;
      v_changed := v_changed + 1;
    END IF;
  END LOOP;
  RETURN v_changed;
END $$;
REVOKE ALL ON FUNCTION app.integration_config_observe(jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.integration_config_observe(jsonb, text) TO ghayarly_app;
