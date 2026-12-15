-- REVIEW ONLY. This is outside the migration chain and Vercel inputs.
-- Run as an authorized role operator only after separate approval.
-- Set a password with an approved secret channel (for example psql \password).
-- The API role starts with NOLOGIN. Enable LOGIN only after access verification.
\set ON_ERROR_STOP on
BEGIN;

DO $roles$
DECLARE
    marker CONSTANT text := 'HeriTej public runtime provisioning draft v1';
BEGIN
    IF CURRENT_USER <> SESSION_USER THEN
        RAISE EXCEPTION 'Run as the approved role operator';
    END IF;
    IF EXISTS (
        SELECT FROM pg_catalog.pg_roles r
        WHERE r.rolname IN ('heritej_public_api', 'heritej_public_media_reader')
          AND pg_catalog.shobj_description(r.oid, 'pg_authid') IS DISTINCT FROM marker
    ) THEN
        RAISE EXCEPTION 'An unrecognized role already uses a planned runtime name';
    END IF;
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'heritej_public_api') THEN
        CREATE ROLE heritej_public_api NOLOGIN NOINHERIT NOSUPERUSER
            NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
        COMMENT ON ROLE heritej_public_api IS 'HeriTej public runtime provisioning draft v1';
    END IF;
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'heritej_public_media_reader') THEN
        CREATE ROLE heritej_public_media_reader NOLOGIN NOINHERIT NOSUPERUSER
            NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
        COMMENT ON ROLE heritej_public_media_reader IS 'HeriTej public runtime provisioning draft v1';
    END IF;
    IF EXISTS (
        SELECT FROM pg_catalog.pg_roles r
        WHERE r.rolname IN ('heritej_public_api', 'heritej_public_media_reader')
          AND (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
               OR r.rolbypassrls OR r.rolinherit
               OR (r.rolname = 'heritej_public_media_reader' AND r.rolcanlogin)
               OR EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid))
    ) OR EXISTS (
        SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid = m.grantor
        -- PostgreSQL 17 automatically gives a non-superuser role creator an admin-only edge.
        WHERE (m.roleid = 'heritej_public_api'::regrole
               AND NOT (m.member = CURRENT_USER::regrole AND g.rolsuper
                        AND m.admin_option AND NOT m.set_option AND NOT m.inherit_option))
           OR (m.roleid = 'heritej_public_media_reader'::regrole
               AND (m.member <> CURRENT_USER::regrole OR m.inherit_option))
    ) THEN
        RAISE EXCEPTION 'Expected isolated, unprivileged public runtime principals';
    END IF;
END;
$roles$;
COMMIT;
