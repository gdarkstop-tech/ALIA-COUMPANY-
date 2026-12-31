-- Wound scan (ADR 0037): the size of a wound measured on one of its photos.
-- The person (or the nurse / doctor) confirms a line around the wound and an object of known size next to it; the API
-- works the figures out from those two. It measures; it never names a wound, judges it or says whether it heals.

INSERT INTO app.feature_flags (key, enabled, risk, requires_regulatory_evidence, description) VALUES
  ('wound.scan', false, 'HIGH', true, 'Measuring a wound on its photo: the app proposes the edge by colour, the person confirms it, and the size is worked out from a coin, a card or a ruler in the photo. Needs an accuracy check against a nurse''s ruler on real patients before it is used outside tests. It does not diagnose: ai.wound_assessment stays separate.');

CREATE TABLE app.wound_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The size is also a normal entry of the record, so that everything that reads measurements sees it.
  observation_id uuid NOT NULL UNIQUE REFERENCES app.wound_observations (id) ON DELETE CASCADE,
  case_id uuid NOT NULL REFERENCES app.wound_cases (id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES app.patients (id) ON DELETE CASCADE,
  image_id uuid NOT NULL REFERENCES app.wound_images (id) ON DELETE CASCADE,
  -- Places on the photo, 0–1 from its left and top edges.
  outline jsonb NOT NULL CHECK (jsonb_typeof(outline) = 'array' AND jsonb_array_length(outline) BETWEEN 6 AND 40),
  line text NOT NULL CHECK (line IN ('SUGGESTED', 'ADJUSTED', 'DRAWN')),
  scale_kind text NOT NULL CHECK (scale_kind IN ('COIN', 'CARD', 'RULER')),
  scale_mm numeric(6, 1) NOT NULL CHECK (scale_mm BETWEEN 2 AND 300),
  scale_line jsonb NOT NULL,
  length_mm numeric(6, 1) NOT NULL CHECK (length_mm BETWEEN 0.1 AND 1000),
  width_mm numeric(6, 1) NOT NULL CHECK (width_mm BETWEEN 0.1 AND 1000),
  area_mm2 numeric(9, 1) NOT NULL CHECK (area_mm2 > 0),
  perimeter_mm numeric(7, 1) NOT NULL CHECK (perimeter_mm > 0),
  colours jsonb,
  method text NOT NULL,
  recorded_by_user_id text NOT NULL REFERENCES auth."user" ("id"),
  recorder_role text NOT NULL CHECK (recorder_role IN ('PATIENT', 'CAREGIVER', 'CLINICIAN')),
  provenance app.provenance NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wound_scans_case_idx ON app.wound_scans (case_id, created_at);
CREATE INDEX wound_scans_image_idx ON app.wound_scans (image_id);

ALTER TABLE app.wound_scans ENABLE ROW LEVEL SECURITY;
-- Whoever sees the photo sees what was measured on it: the photo's own rule decides (family access, or a live share that covers the photo's day).
CREATE POLICY wound_scans_select ON app.wound_scans FOR SELECT TO ghayarly_app
  USING (EXISTS (SELECT 1 FROM app.wound_images i WHERE i.id = image_id));
CREATE POLICY wound_scans_insert ON app.wound_scans FOR INSERT TO ghayarly_app
  WITH CHECK ((app.can_edit_patient(patient_id) OR app.has_care_wound_access(patient_id))
              AND EXISTS (SELECT 1 FROM app.wound_images i WHERE i.id = image_id AND i.case_id = wound_scans.case_id AND i.patient_id = wound_scans.patient_id)
              AND EXISTS (SELECT 1 FROM app.wound_observations o WHERE o.id = observation_id AND o.case_id = wound_scans.case_id AND o.image_id = wound_scans.image_id
                            AND o.author_user_id = app.current_user_id()));
-- No update and no delete of its own: a scan goes with its entry (app.wound_observations) or with its photo.
GRANT SELECT, INSERT ON app.wound_scans TO ghayarly_app;

-- Who measured, in which role and with what standing are facts set by the database (the same guard as notes and treatments).
CREATE TRIGGER wound_scans_guard BEFORE INSERT ON app.wound_scans FOR EACH ROW EXECUTE FUNCTION app.wound_entry_guard();
CREATE FUNCTION app.wound_scans_flag_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NOT app.wound_feature_available('wound.scan', (SELECT test_data FROM app.wound_cases WHERE id = NEW.case_id)) THEN
    RAISE EXCEPTION 'FEATURE_DISABLED' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER wound_scans_flag BEFORE INSERT ON app.wound_scans FOR EACH ROW EXECUTE FUNCTION app.wound_scans_flag_guard();

CREATE FUNCTION app.wound_scans_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM app.write_audit('wound.scan.record', 'wound_scan', NEW.id::text, NEW.patient_id, jsonb_build_object('case', NEW.case_id, 'image', NEW.image_id, 'line', NEW.line, 'scale', NEW.scale_kind, 'method', NEW.method));
    RETURN NEW;
  END IF;
  PERFORM app.write_audit('wound.scan.delete', 'wound_scan', OLD.id::text, OLD.patient_id, jsonb_build_object('case', OLD.case_id, 'image', OLD.image_id));
  RETURN OLD;
END $$;
CREATE TRIGGER wound_scans_audit AFTER INSERT OR DELETE ON app.wound_scans FOR EACH ROW EXECUTE FUNCTION app.wound_scans_audit();
REVOKE ALL ON FUNCTION app.wound_scans_flag_guard(), app.wound_scans_audit() FROM PUBLIC;
