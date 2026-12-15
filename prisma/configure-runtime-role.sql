-- Run separately after approval as the migration owner. This script grants
-- permissions to an existing, dedicated LOGIN role. It does not create a role.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('heritej.runtime_role', :'runtime_role', true) IS NOT NULL;

DO $validate$
DECLARE
    runtime_name name := current_setting('heritej.runtime_role');
BEGIN
    IF runtime_name IN ('anon', 'authenticated', 'service_role')
        OR NOT EXISTS (
            SELECT FROM pg_roles WHERE rolname = runtime_name AND rolcanlogin
                AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb
                         OR rolreplication)
        )
        OR EXISTS (
            SELECT FROM pg_namespace WHERE nspname = 'heritej'
                AND pg_has_role(runtime_name, nspowner, 'MEMBER')
        )
        OR EXISTS (
            SELECT FROM pg_roles
            WHERE rolname IN ('anon', 'authenticated', 'service_role')
                AND pg_has_role(rolname, runtime_name, 'MEMBER')
        )
        OR EXISTS (
            SELECT FROM pg_auth_members
            WHERE member = (SELECT oid FROM pg_roles WHERE rolname = runtime_name)
        )
    THEN
        RAISE EXCEPTION 'Expected a dedicated, non-owner runtime role without elevated privileges or role memberships';
    END IF;
END;
$validate$;

GRANT USAGE ON SCHEMA heritej TO :"runtime_role";
GRANT SELECT, INSERT ON heritej.app_profiles TO :"runtime_role";
GRANT UPDATE (display_name, is_active, updated_at) ON heritej.app_profiles TO :"runtime_role";
GRANT SELECT ON heritej.roles TO :"runtime_role";
GRANT SELECT, INSERT ON heritej.role_grants TO :"runtime_role";
GRANT UPDATE (revoked_at) ON heritej.role_grants TO :"runtime_role";
GRANT SELECT, INSERT ON heritej.audit_entries TO :"runtime_role";

CREATE POLICY app_profiles_runtime ON heritej.app_profiles TO :"runtime_role"
    USING (true) WITH CHECK (true);
CREATE POLICY roles_runtime ON heritej.roles FOR SELECT TO :"runtime_role" USING (true);
CREATE POLICY role_grants_runtime ON heritej.role_grants TO :"runtime_role"
    USING (true) WITH CHECK (true);
CREATE POLICY audit_runtime_read ON heritej.audit_entries FOR SELECT TO :"runtime_role" USING (true);
CREATE POLICY audit_runtime_append ON heritej.audit_entries FOR INSERT TO :"runtime_role" WITH CHECK (true);
COMMIT;
