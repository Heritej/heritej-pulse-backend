-- Explicit one-time operator action. Run only after separately approved migration
-- and selection of an existing, verified Supabase Auth user UUID.
\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(291164, 2);
SELECT set_config('heritej.bootstrap_user_id', :'bootstrap_user_id', true) IS NOT NULL;
SELECT set_config('heritej.bootstrap_display_name', :'bootstrap_display_name', true) IS NOT NULL;

DO $bootstrap$
DECLARE
    target_id uuid := current_setting('heritej.bootstrap_user_id')::uuid;
    target_name text := btrim(current_setting('heritej.bootstrap_display_name'));
BEGIN
    IF EXISTS (SELECT FROM heritej.role_grants WHERE role_code = 'admin') THEN
        RAISE EXCEPTION 'An administrator grant already exists in history';
    END IF;
    IF target_name = '' OR char_length(target_name) > 100 OR target_name ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'Invalid bootstrap display name';
    END IF;
    IF NOT EXISTS (SELECT FROM auth.users WHERE id = target_id) THEN
        RAISE EXCEPTION 'Requested Auth identity does not exist';
    END IF;

    INSERT INTO heritej.app_profiles (user_id, display_name)
    VALUES (target_id, target_name)
    ON CONFLICT (user_id) DO UPDATE
    SET is_active = true, updated_at = CURRENT_TIMESTAMP;

    INSERT INTO heritej.role_grants (user_id, role_code)
    VALUES (target_id, 'admin');

    INSERT INTO heritej.audit_entries (action, resource_type, resource_id, "after", request_id)
    VALUES ('role.bootstrapped', 'app_profile', target_id,
        jsonb_build_object('roleCode', 'admin', 'isActive', true), gen_random_uuid());
END;
$bootstrap$;
COMMIT;
