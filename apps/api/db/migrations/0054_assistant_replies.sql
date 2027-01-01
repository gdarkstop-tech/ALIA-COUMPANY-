-- Replies the app's team writes for the assistant (ADR 0045): somebody says one of these words, and the assistant answers the
-- way the console says. Exact words need no model at all. Looked up after the emergency rule, before the library and any model.

-- A phrase has to leave something to look for once marks and punctuation are gone: an empty one would match every message.
CREATE FUNCTION app.assistant_phrases_ok(p text[]) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = app, pg_temp AS $$
  SELECT cardinality(p) BETWEEN 1 AND 20 AND bool_and(x IS NOT NULL AND length(x) <= 60 AND length(app.search_normalize(x)) >= 2) FROM unnest(p) AS x
$$;

CREATE TABLE app.assistant_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phrases text[] NOT NULL CHECK (app.assistant_phrases_ok(phrases)),
  -- EXACT: these words, as they are. GUIDE: how the model should answer; does nothing while no model is on.
  mode text NOT NULL DEFAULT 'EXACT' CHECK (mode IN ('EXACT', 'GUIDE')),
  reply_ar text CHECK (length(btrim(reply_ar)) BETWEEN 2 AND 1500),
  reply_en text CHECK (length(btrim(reply_en)) BETWEEN 2 AND 1500),
  guidance text CHECK (length(btrim(guidance)) BETWEEN 2 AND 600),
  -- A page of the app offered under the reply.
  action text CHECK (action IN ('BOOK_DOCTOR', 'BOOK_NURSE', 'APPOINTMENTS', 'READINGS', 'RECORD', 'WOUNDS', 'STORE', 'ORDERS', 'SHARES', 'FAMILY', 'PLANS')),
  active boolean NOT NULL DEFAULT true,
  -- The clinician who read it, asked for when the words speak of treatment.
  reviewed_by text CHECK (length(btrim(reviewed_by)) BETWEEN 3 AND 120),
  uses int NOT NULL DEFAULT 0,
  last_used_at timestamptz,
  updated_by_user_id text REFERENCES auth."user" ("id") ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assistant_reply_has_words CHECK (CASE mode WHEN 'EXACT' THEN reply_ar IS NOT NULL AND guidance IS NULL ELSE guidance IS NOT NULL AND reply_ar IS NULL AND reply_en IS NULL AND action IS NULL END)
);

ALTER TABLE app.assistant_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistant_replies_live ON app.assistant_replies FOR SELECT TO ghayarly_app USING (app.current_user_id() IS NOT NULL AND active);
CREATE POLICY assistant_replies_staff ON app.assistant_replies FOR ALL TO ghayarly_app
  USING (app.has_permission('ai.config.manage')) WITH CHECK (app.has_permission('ai.config.manage') AND updated_by_user_id = app.current_user_id());
GRANT SELECT, DELETE ON app.assistant_replies TO ghayarly_app;
GRANT INSERT (phrases, mode, reply_ar, reply_en, guidance, action, active, reviewed_by, updated_by_user_id) ON app.assistant_replies TO ghayarly_app;
GRANT UPDATE (phrases, mode, reply_ar, reply_en, guidance, action, active, reviewed_by, updated_by_user_id, updated_at) ON app.assistant_replies TO ghayarly_app;

-- The reply for a message: whole words only, with "the" and a joined "and / in / with / for / as" allowed in front. When several
-- fit, the longest phrase knows most about the question; then the oldest.
CREATE FUNCTION app.assistant_reply_for(p_message text)
RETURNS TABLE (id uuid, phrase text, mode text, reply_ar text, reply_en text, guidance text, action text)
LANGUAGE sql STABLE SET search_path = app, pg_temp AS $$
  SELECT r.id, p.phrase, r.mode, r.reply_ar, r.reply_en, r.guidance, r.action
  FROM app.assistant_replies r, unnest(r.phrases) AS p(phrase), LATERAL (SELECT app.search_normalize(p.phrase) AS words) n
  WHERE r.active AND app.search_normalize(p_message) ~ ('(^| )[وفبلك]?' || n.words || '( |$)')
  ORDER BY length(n.words) DESC, r.created_at, r.id LIMIT 1
$$;
REVOKE ALL ON FUNCTION app.assistant_phrases_ok(text[]), app.assistant_reply_for(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.assistant_phrases_ok(text[]), app.assistant_reply_for(text) TO ghayarly_app;

ALTER TABLE app.ai_messages DROP CONSTRAINT ai_messages_kind_check;
ALTER TABLE app.ai_messages ADD CONSTRAINT ai_messages_kind_check CHECK (kind IN ('MESSAGE', 'EMERGENCY_GUIDANCE', 'REFUSAL', 'SIMULATED', 'LIBRARY', 'TEAM_REPLY'));
ALTER TABLE app.ai_messages DROP CONSTRAINT ai_messages_check;
ALTER TABLE app.ai_messages ADD CONSTRAINT ai_messages_actions_check CHECK (cardinality(actions) <= 3 AND (kind IN ('LIBRARY', 'TEAM_REPLY') OR actions = '{}'));

-- The words come from the table, never from the caller. p_care is the fixed advice to see somebody, added when the message shows signs.
CREATE FUNCTION app.ai_record_reply(p_conversation uuid, p_reply uuid, p_locale text, p_care text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_msg uuid; r app.assistant_replies%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.ai_conversations WHERE id = p_conversation AND user_id = app.current_user_id()) THEN
    RAISE EXCEPTION 'AI_CONVERSATION_INVALID' USING ERRCODE = 'P0001';
  END IF;
  UPDATE app.assistant_replies SET uses = uses + 1, last_used_at = clock_timestamp() WHERE id = p_reply AND active AND mode = 'EXACT' RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'ASSISTANT_REPLY_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO app.ai_messages (conversation_id, user_id, role, kind, content, actions)
  VALUES (p_conversation, app.current_user_id(), 'assistant', 'TEAM_REPLY',
          concat_ws(E'\n\n', p_care, CASE WHEN p_locale = 'en' THEN coalesce(r.reply_en, r.reply_ar) ELSE r.reply_ar END),
          CASE WHEN r.action IS NULL THEN '{}'::text[] ELSE ARRAY[r.action] END)
  RETURNING id INTO v_msg;
  RETURN v_msg;
END $$;
REVOKE ALL ON FUNCTION app.ai_record_reply(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.ai_record_reply(uuid, uuid, text, text) TO ghayarly_app;

-- Google's terms for the Gemini API rule out medical advice and clinical practice, paid or not. Its models may only talk in the
-- assistant, where the server keeps health and private details away from them (modules/ai/scope.ts); never read a document,
-- write a summary or help with a clinical note. The router's table says the same as the code.
DELETE FROM app.ai_route_candidates c USING app.ai_models m WHERE m.id = c.model AND m.provider = 'GEMINI' AND c.route_key <> 'patient.chat';
CREATE FUNCTION app.ai_candidate_may_see_health() RETURNS trigger LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
BEGIN
  IF NEW.route_key <> 'patient.chat' AND EXISTS (SELECT 1 FROM app.ai_models WHERE id = NEW.model AND provider = 'GEMINI') THEN
    RAISE EXCEPTION 'PROVIDER_NOT_FOR_HEALTH' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_candidate_may_see_health BEFORE INSERT OR UPDATE OF route_key, model ON app.ai_route_candidates FOR EACH ROW EXECUTE FUNCTION app.ai_candidate_may_see_health();
