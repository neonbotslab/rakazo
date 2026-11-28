BEGIN;

ALTER POLICY owner_rules_versions_read ON "owner_rules_versions"
  USING ("userId" = NULLIF(current_setting('app.user_id', true), ''));

CREATE POLICY owner_rules_versions_system ON "owner_rules_versions" FOR SELECT
  USING ((SELECT app_rls_bypass()));

COMMIT;
