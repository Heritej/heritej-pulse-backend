-- For an empty, isolated local Phase 2 test database only.
DO $fixture_roles$
DECLARE
    role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
        END IF;
    END LOOP;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'heritej_phase2_runtime_fixture') THEN
        CREATE ROLE heritej_phase2_runtime_fixture LOGIN;
    END IF;
END;
$fixture_roles$;
CREATE SCHEMA auth;
-- Keep another provider-managed table and enum in the fixture so a
-- fresh Prisma deploy exercises external Auth catalog handling.
CREATE TYPE auth.aal_level AS ENUM ('aal1', 'aal2', 'aal3');
CREATE TABLE auth.instances (id uuid PRIMARY KEY);
CREATE TABLE auth.users (id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES
    ('a0000000-0000-4000-8000-000000000001'),
    ('b0000000-0000-4000-8000-000000000002'),
    ('c0000000-0000-4000-8000-000000000003'),
    ('d0000000-0000-4000-8000-000000000004');
