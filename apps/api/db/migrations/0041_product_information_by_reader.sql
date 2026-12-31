-- 0041 — Product information written for its reader (ADR 0035).
--
-- The same approved-information workflow as before (two people, versions, evidence), with two additions: a statement
-- may be for patients, for doctors or for nurses only, and "recommended by doctors" is a kind of its own, so that it
-- can never be shown without the evidence it rests on. The brand also gets the address of its own site.

ALTER TABLE app.product_knowledge ADD COLUMN audience text CHECK (audience IN ('PATIENT', 'DOCTOR', 'NURSE'));
ALTER TABLE app.product_knowledge_versions ADD COLUMN audience text CHECK (audience IN ('PATIENT', 'DOCTOR', 'NURSE'));
COMMENT ON COLUMN app.product_knowledge.audience IS 'Who the text is written for; NULL is everyone.';
GRANT UPDATE (audience) ON app.product_knowledge TO ghayarly_app;

ALTER TABLE app.product_knowledge DROP CONSTRAINT product_knowledge_kind_check;
ALTER TABLE app.product_knowledge ADD CONSTRAINT product_knowledge_kind_check
  CHECK (kind IN ('RECOMMENDATION', 'INDICATION', 'CLAIM', 'CONTRAINDICATION', 'FAQ', 'EDUCATION'));

DO $do$
DECLARE
  v text := pg_get_functiondef('app.product_knowledge_guard()'::regprocedure);
  v_new text;
BEGIN
  -- A changed reader is a changed text: back to draft, to be approved again.
  v_new := replace(replace(v, '(NEW.topic, NEW.title_ar', '(NEW.audience, NEW.topic, NEW.title_ar'), '(OLD.topic, OLD.title_ar', '(OLD.audience, OLD.topic, OLD.title_ar');
  IF v_new = v THEN RAISE EXCEPTION 'product_knowledge_guard was not what this migration expects'; END IF;
  EXECUTE v_new;

  v := pg_get_functiondef('app.product_knowledge_approve(uuid, text)'::regprocedure);
  v_new := replace(replace(v, '(entry_id, product_id, version, kind, topic,', '(entry_id, product_id, version, kind, audience, topic,'), 'v_e.kind, v_e.topic,', 'v_e.kind, v_e.audience, v_e.topic,');
  IF v_new !~ 'kind, audience, topic' OR v_new !~ 'v_e.audience' THEN RAISE EXCEPTION 'product_knowledge_approve was not what this migration expects'; END IF;
  EXECUTE v_new;
END $do$;

ALTER TABLE app.product_brands ADD COLUMN website_url text CHECK (website_url ~ '^https://[a-z0-9.-]+(/[^\s]*)?$' AND length(website_url) <= 200);
UPDATE app.product_brands SET website_url = 'https://tetrasolusa.com' WHERE name = 'TetraSol';
