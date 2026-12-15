-- REVIEW ONLY. Do not place in prisma/migrations.
-- Prerequisites: reviewed roles and Phase 6B.5 projection, approved bucket, and
-- a separately reviewed database-level TEMP policy. No shared ACLs changed here.
\set ON_ERROR_STOP on
BEGIN;
SELECT pg_catalog.set_config('heritej.review_public_bucket', :'public_bucket', true) IS NOT NULL;

DO $preflight$
DECLARE
    api oid := 'heritej_public_api'::regrole;
    reader oid := 'heritej_public_media_reader'::regrole;
BEGIN
    IF current_setting('heritej.review_public_bucket') !~ '^[a-z0-9][a-z0-9-]{0,62}$' THEN
        RAISE EXCEPTION 'Expected a configured public media bucket';
    END IF;
    IF EXISTS (
        SELECT FROM pg_catalog.pg_roles r WHERE r.oid IN (api, reader)
          AND (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
            OR r.rolbypassrls OR r.rolinherit OR (r.oid = reader AND r.rolcanlogin)
            OR pg_catalog.shobj_description(r.oid, 'pg_authid')
                IS DISTINCT FROM 'HeriTej public runtime provisioning draft v1')
    ) OR EXISTS (
        SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid = m.grantor
        WHERE m.member IN (api, reader)
          OR (m.roleid = api AND NOT (
              m.member = CURRENT_USER::regrole AND g.rolsuper
              AND m.admin_option AND NOT m.set_option AND NOT m.inherit_option
          ))
          OR (m.roleid = reader AND (m.member <> CURRENT_USER::regrole OR m.inherit_option))
    ) THEN
        RAISE EXCEPTION 'Unexpected role attributes or memberships';
    END IF;
    IF CURRENT_USER <> SESSION_USER OR NOT pg_has_role(CURRENT_USER, reader, 'SET') THEN
        RAISE EXCEPTION 'Run as the approved operator with SET access to the media reader';
    END IF;
    IF has_schema_privilege(reader, 'heritej', 'CREATE') THEN
        RAISE EXCEPTION 'The media reader already has schema CREATE';
    END IF;
    IF EXISTS (
        SELECT FROM pg_catalog.pg_proc p
        WHERE p.oid = to_regprocedure('heritej.public_asset_visible(uuid)')
          AND p.proowner <> reader
    ) THEN
        RAISE EXCEPTION 'The media visibility function already has an unexpected owner';
    END IF;
    IF has_database_privilege(api, current_database(), 'CREATE,TEMP')
       OR NOT has_database_privilege(api, current_database(), 'CONNECT')
       OR EXISTS (SELECT FROM pg_catalog.pg_namespace n WHERE has_schema_privilege(api, n.oid, 'CREATE'))
       OR EXISTS (SELECT FROM pg_catalog.pg_class c WHERE c.relowner IN (api, reader))
       OR EXISTS (SELECT FROM pg_catalog.pg_namespace n WHERE n.nspowner IN (api, reader))
       OR has_schema_privilege(api, 'auth', 'USAGE')
       OR has_schema_privilege(reader, 'auth', 'USAGE') THEN
        RAISE EXCEPTION 'Unexpected database CREATE, TEMP, object ownership, or Auth access';
    END IF;
    IF (SELECT count(*) FROM pg_catalog.pg_class c
        WHERE c.relnamespace = 'heritej'::regnamespace AND c.relkind = 'r'
          AND c.relname <> '_prisma_migrations' AND c.relrowsecurity) <> 13 THEN
        RAISE EXCEPTION 'Expected the 13 RLS-enabled application tables';
    END IF;
    IF (SELECT count(*) FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
        WHERE c.relnamespace = 'heritej'::regnamespace AND NOT a.attisdropped AND a.attgenerated = 's'
          AND (c.relname, a.attname) IN (
              ('content', 'public_document_v1'), ('content', 'public_search_vector_v1'),
              ('events', 'public_details_v1')
          )) <> 3
       OR has_schema_privilege(api, 'heritej_projection', 'USAGE')
       OR has_schema_privilege(reader, 'heritej_projection', 'USAGE') THEN
        RAISE EXCEPTION 'Expected an isolated Phase 6B.3 public projection';
    END IF;
END;
$preflight$;

-- Replace this draft's policies atomically and reject other applicable policies.
DROP POLICY IF EXISTS phase6b_categories ON heritej.content_categories;
DROP POLICY IF EXISTS phase6b_content ON heritej.content;
DROP POLICY IF EXISTS phase6b_events ON heritej.events;
DROP POLICY IF EXISTS phase6b_asset_reader ON heritej.content_media_assets;
DROP POLICY IF EXISTS phase6b_content_media_reader ON heritej.content_media;
DROP POLICY IF EXISTS phase6b_event_media_reader ON heritej.event_media;
DROP POLICY IF EXISTS phase6b_assets ON heritej.content_media_assets;
DROP POLICY IF EXISTS phase6b_content_media ON heritej.content_media;
DROP POLICY IF EXISTS phase6b_event_media ON heritej.event_media;
DROP POLICY IF EXISTS phase6b_sessions ON heritej.event_sessions;
DROP POLICY IF EXISTS phase6b_topics ON heritej.content_category_links;
DROP POLICY IF EXISTS phase6b_cross_links ON heritej.content_event_links;

DO $existing_policies$
BEGIN
    IF EXISTS (
        SELECT FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
        WHERE c.relnamespace = 'heritej'::regnamespace
          AND p.polroles && ARRAY[0::oid, 'heritej_public_api'::regrole::oid,
                                         'heritej_public_media_reader'::regrole::oid]
    ) THEN
        RAISE EXCEPTION 'Review existing PUBLIC or runtime RLS policies before provisioning';
    END IF;
END;
$existing_policies$;

GRANT USAGE ON SCHEMA heritej TO heritej_public_api, heritej_public_media_reader;
-- Remove obsolete Phase 6B direct column grants if present. Inherited grants
-- are checked before commit, since this role has no per-role deny ACL.
REVOKE SELECT (body, public_metadata, visual_sections, search_vector)
    ON heritej.content FROM heritej_public_api;
REVOKE SELECT (public_details) ON heritej.events FROM heritej_public_api;
GRANT SELECT (id, name, slug, description, display_order, is_active)
    ON heritej.content_categories TO heritej_public_api;
GRANT SELECT (id, type, presentation, title, slug, summary, author_name,
              category_id, cover_media_id, status, published_at, seo_title,
              seo_description, featured, subtitle, read_time_minutes, region_slug,
              public_document_v1, public_search_vector_v1)
    ON heritej.content TO heritej_public_api;
GRANT SELECT (id, slug, title, summary, public_details_v1, category_id, cover_media_id,
              status, published_at, restricted, lifecycle, featured, access, mode,
              venue_name, state_slug, state_name, city_slug, city_name, public_address,
              map_url, organizer_name, organizer_website)
    ON heritej.events TO heritej_public_api;
GRANT SELECT (id, bucket, object_path, mime_type, alt_text, caption, credit, width, height, is_public)
    ON heritej.content_media_assets TO heritej_public_api;
GRANT SELECT (content_id, media_id, role, position) ON heritej.content_media TO heritej_public_api;
GRANT SELECT (id, event_id, title, kind, starts_at, ends_at, time_zone)
    ON heritej.event_sessions TO heritej_public_api;
GRANT SELECT (event_id, media_id, position) ON heritej.event_media TO heritej_public_api;
GRANT SELECT (content_id, category_id) ON heritej.content_category_links TO heritej_public_api;
GRANT SELECT (content_id, event_id, position) ON heritej.content_event_links TO heritej_public_api;

-- The API reads the stored search vector. Neither existing search function needs EXECUTE.
GRANT SELECT (id, is_active) ON heritej.content_categories TO heritej_public_media_reader;
GRANT SELECT (id, category_id, cover_media_id, status, published_at)
    ON heritej.content TO heritej_public_media_reader;
GRANT SELECT (id, category_id, cover_media_id, status, published_at, restricted)
    ON heritej.events TO heritej_public_media_reader;
GRANT SELECT (id, is_public, bucket) ON heritej.content_media_assets TO heritej_public_media_reader;
GRANT SELECT (content_id, media_id) ON heritej.content_media TO heritej_public_media_reader;
GRANT SELECT (event_id, media_id) ON heritej.event_media TO heritej_public_media_reader;

CREATE POLICY phase6b_categories ON heritej.content_categories FOR SELECT
    TO heritej_public_api, heritej_public_media_reader USING (is_active);
CREATE POLICY phase6b_content ON heritej.content FOR SELECT
    TO heritej_public_api, heritej_public_media_reader USING (
        status = 'published' AND published_at <= CURRENT_TIMESTAMP
        AND EXISTS (SELECT FROM heritej.content_categories c WHERE c.id = content.category_id)
    );
CREATE POLICY phase6b_events ON heritej.events FOR SELECT
    TO heritej_public_api, heritej_public_media_reader USING (
        status = 'published' AND published_at <= CURRENT_TIMESTAMP AND NOT restricted
        AND EXISTS (SELECT FROM heritej.content_categories c WHERE c.id = events.category_id)
    );

-- The non-login function owner can traverse these relations without recursing
-- through the API's link/asset policies. Its own RLS still filters the parents.
CREATE POLICY phase6b_asset_reader ON heritej.content_media_assets FOR SELECT
    TO heritej_public_media_reader USING (is_public AND bucket = :'public_bucket');
CREATE POLICY phase6b_content_media_reader ON heritej.content_media FOR SELECT
    TO heritej_public_media_reader USING (
        EXISTS (SELECT FROM heritej.content c WHERE c.id = content_media.content_id)
    );
CREATE POLICY phase6b_event_media_reader ON heritej.event_media FOR SELECT
    TO heritej_public_media_reader USING (
        EXISTS (SELECT FROM heritej.events e WHERE e.id = event_media.event_id)
    );

-- The approved operator must be able to SET ROLE to the isolated function owner.
-- Temporary CREATE remains inside this transaction and is removed before commit.
GRANT CREATE ON SCHEMA heritej TO heritej_public_media_reader;
SET LOCAL ROLE heritej_public_media_reader;
CREATE OR REPLACE FUNCTION heritej.public_asset_visible(asset_id uuid) RETURNS boolean
LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET row_security = on
AS $visibility$
    SELECT EXISTS (SELECT FROM heritej.content_media_assets a WHERE a.id = asset_id)
       AND (
           EXISTS (SELECT FROM heritej.content c WHERE c.cover_media_id = asset_id)
           OR EXISTS (SELECT FROM heritej.events e WHERE e.cover_media_id = asset_id)
           OR EXISTS (SELECT FROM heritej.content_media cm WHERE cm.media_id = asset_id)
           OR EXISTS (SELECT FROM heritej.event_media em WHERE em.media_id = asset_id)
       );
$visibility$;
REVOKE ALL ON FUNCTION heritej.public_asset_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION heritej.public_asset_visible(uuid) TO heritej_public_api;
RESET ROLE;
REVOKE CREATE ON SCHEMA heritej FROM heritej_public_media_reader;

CREATE POLICY phase6b_assets ON heritej.content_media_assets FOR SELECT
    TO heritej_public_api USING (
        is_public AND bucket = :'public_bucket' AND heritej.public_asset_visible(id)
    );
CREATE POLICY phase6b_content_media ON heritej.content_media FOR SELECT
    TO heritej_public_api USING (
        EXISTS (SELECT FROM heritej.content c WHERE c.id = content_media.content_id)
        AND EXISTS (SELECT FROM heritej.content_media_assets a WHERE a.id = content_media.media_id)
    );
CREATE POLICY phase6b_event_media ON heritej.event_media FOR SELECT
    TO heritej_public_api USING (
        EXISTS (SELECT FROM heritej.events e WHERE e.id = event_media.event_id)
        AND EXISTS (SELECT FROM heritej.content_media_assets a WHERE a.id = event_media.media_id)
    );
CREATE POLICY phase6b_sessions ON heritej.event_sessions FOR SELECT
    TO heritej_public_api USING (
        EXISTS (SELECT FROM heritej.events e WHERE e.id = event_sessions.event_id)
    );
CREATE POLICY phase6b_topics ON heritej.content_category_links FOR SELECT
    TO heritej_public_api USING (
        EXISTS (SELECT FROM heritej.content c WHERE c.id = content_category_links.content_id)
        AND EXISTS (SELECT FROM heritej.content_categories c WHERE c.id = content_category_links.category_id)
    );
CREATE POLICY phase6b_cross_links ON heritej.content_event_links FOR SELECT
    TO heritej_public_api USING (
        EXISTS (SELECT FROM heritej.content c WHERE c.id = content_event_links.content_id)
        AND EXISTS (SELECT FROM heritej.events e WHERE e.id = content_event_links.event_id)
    );

-- Compare exact effective privileges after staging the reviewed grants and policies.
\ir public-runtime-privilege-check.sql
DO $verify$
BEGIN
    IF current_setting('heritej_review.runtime_acl_exact', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Unexpected effective public runtime access';
    END IF;
END;
$verify$;
COMMIT;
