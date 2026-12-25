-- One platform owner (ADR 0026).
--
-- ADMIN is the highest role and belongs to one person. It is given only on the server
-- (`owner:set`, src/ops/set-owner.ts, with the schema-owner connection). Nothing that runs through
-- the API can give it, take it away or add a second one, not even an administrator's own session.

DO $$ BEGIN
  IF (SELECT count(*) FROM app.user_roles WHERE role = 'ADMIN' AND revoked_at IS NULL) > 1 THEN
    RAISE EXCEPTION 'More than one active ADMIN: revoke all but the owner before this migration';
  END IF;
END $$;

CREATE UNIQUE INDEX user_roles_one_owner ON app.user_roles (role) WHERE role = 'ADMIN' AND revoked_at IS NULL;

DROP POLICY user_roles_insert ON app.user_roles;
CREATE POLICY user_roles_insert ON app.user_roles FOR INSERT TO ghayarly_app
  WITH CHECK (
    (user_id = app.current_user_id() AND granted_by_user_id = app.current_user_id()
      AND role IN ('PATIENT', 'DOCTOR', 'NURSE') AND revoked_at IS NULL)
    OR (role <> 'ADMIN' AND app.has_permission('users.roles.grant') AND granted_by_user_id = app.current_user_id())
  );

DROP POLICY user_roles_update ON app.user_roles;
CREATE POLICY user_roles_update ON app.user_roles FOR UPDATE TO ghayarly_app
  USING (role <> 'ADMIN' AND app.has_permission('users.roles.grant'))
  WITH CHECK (role <> 'ADMIN' AND app.has_permission('users.roles.grant'));
