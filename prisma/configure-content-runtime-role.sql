-- Separately authorized after both migrations and the Phase 2 runtime-role setup.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('heritej.runtime_role', :'runtime_role', true) IS NOT NULL;

DO $validate$
DECLARE
    runtime_name name := current_setting('heritej.runtime_role');
BEGIN
    IF runtime_name IN ('anon', 'authenticated', 'service_role')
       OR NOT EXISTS (
          SELECT FROM pg_catalog.pg_policy p
          JOIN pg_catalog.pg_roles r ON r.oid = ANY(p.polroles)
          WHERE p.polrelid = 'heritej.app_profiles'::regclass
            AND p.polname = 'app_profiles_runtime'
            AND r.rolname = runtime_name
            AND NOT (r.rolsuper OR r.rolbypassrls)
       )
    THEN
        RAISE EXCEPTION 'Expected the dedicated Phase 2 application runtime role';
    END IF;
END;
$validate$;

GRANT SELECT ON heritej.content, heritej.content_categories,
    heritej.content_media_assets, heritej.content_media TO :"runtime_role";
GRANT EXECUTE ON FUNCTION heritej.public_content_search(text, text, jsonb) TO :"runtime_role";

CREATE POLICY content_categories_runtime_read
    ON heritej.content_categories FOR SELECT TO :"runtime_role"
    USING (is_active);
CREATE POLICY content_runtime_read
    ON heritej.content FOR SELECT TO :"runtime_role"
    USING (status = 'published' AND published_at <= CURRENT_TIMESTAMP AND EXISTS (
        SELECT FROM heritej.content_categories category WHERE category.id = category_id AND category.is_active
    ));
CREATE POLICY content_media_assets_runtime_read
    ON heritej.content_media_assets FOR SELECT TO :"runtime_role"
    USING (is_public);
CREATE POLICY content_media_runtime_read
    ON heritej.content_media FOR SELECT TO :"runtime_role"
    USING (EXISTS (
        SELECT FROM heritej.content item WHERE item.id = content_id
    ) AND EXISTS (
        SELECT FROM heritej.content_media_assets asset WHERE asset.id = media_id AND asset.is_public
    ));
COMMIT;
