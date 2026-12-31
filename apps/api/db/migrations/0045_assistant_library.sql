-- The assistant without a model (ADR 0038): answers put together by fixed rules from the person's own record, approved
-- articles, approved product information and a guide to the app. Its messages are marked LIBRARY, never as AI.

INSERT INTO app.feature_flags (key, enabled, risk, requires_regulatory_evidence, description) VALUES
  ('assistant.library', false, 'MEDIUM', false, 'Assistant answers without a model: the person''s own next visit, readings, orders and wound size, approved articles with their source, approved product information, and how to use the app. Used when no AI model can answer; nothing leaves the server.');

ALTER TABLE app.ai_messages DROP CONSTRAINT ai_messages_kind_check;
ALTER TABLE app.ai_messages ADD CONSTRAINT ai_messages_kind_check CHECK (kind IN ('MESSAGE', 'EMERGENCY_GUIDANCE', 'REFUSAL', 'SIMULATED', 'LIBRARY'));
-- Pages of the app offered under the answer (names, not addresses: the app knows where they are).
ALTER TABLE app.ai_messages ADD COLUMN actions text[] NOT NULL DEFAULT '{}' CHECK (cardinality(actions) <= 3 AND (kind = 'LIBRARY' OR actions = '{}'));

CREATE FUNCTION app.ai_record_library(p_conversation uuid, p_content text, p_actions text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_msg uuid;
BEGIN
  IF NOT coalesce((SELECT enabled FROM app.feature_flags WHERE key = 'assistant.library'), false) THEN
    RAISE EXCEPTION 'FEATURE_DISABLED' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.ai_conversations WHERE id = p_conversation AND user_id = app.current_user_id()) THEN
    RAISE EXCEPTION 'AI_CONVERSATION_INVALID' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO app.ai_messages (conversation_id, user_id, role, kind, content, actions)
  VALUES (p_conversation, app.current_user_id(), 'assistant', 'LIBRARY', p_content, p_actions) RETURNING id INTO v_msg;
  RETURN v_msg;
END $$;
REVOKE ALL ON FUNCTION app.ai_record_library(uuid, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.ai_record_library(uuid, text, text[]) TO ghayarly_app;

-- An article with a link to its source could never be saved: PostgreSQL allows at most 255 in {m,n}, so the old check
-- failed on every address (found while adding sourced articles).
ALTER TABLE app.knowledge_articles DROP CONSTRAINT knowledge_articles_source_url_check;
ALTER TABLE app.knowledge_articles ADD CONSTRAINT knowledge_articles_source_url_check CHECK (source_url IS NULL OR (source_url ~ '^https://[^ ]{4,}$' AND length(source_url) <= 508));
