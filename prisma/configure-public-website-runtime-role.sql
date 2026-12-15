-- After all three migrations and the existing identity/content grants.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('heritej.runtime_role', :'runtime_role', true) IS NOT NULL;

DO $validate$
BEGIN
    IF current_setting('heritej.runtime_role') IN ('anon','authenticated','service_role')
       OR NOT EXISTS (
         SELECT FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_roles r ON r.oid = ANY(p.polroles)
         WHERE p.polrelid = 'heritej.content'::regclass AND p.polname = 'content_runtime_read'
           AND r.rolname = current_setting('heritej.runtime_role')
           AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls)
       ) THEN
        RAISE EXCEPTION 'Expected the dedicated public-content runtime role';
    END IF;
END;
$validate$;

GRANT SELECT ON heritej.events, heritej.event_sessions, heritej.event_media,
    heritej.content_category_links, heritej.content_event_links TO :"runtime_role";

CREATE POLICY events_runtime_read ON heritej.events FOR SELECT TO :"runtime_role"
    USING (NOT restricted AND status = 'published' AND published_at <= CURRENT_TIMESTAMP AND EXISTS (
      SELECT FROM heritej.content_categories category WHERE category.id = category_id AND category.is_active
    ));
CREATE POLICY event_sessions_runtime_read ON heritej.event_sessions FOR SELECT TO :"runtime_role"
    USING (EXISTS (SELECT FROM heritej.events event WHERE event.id = event_id));
CREATE POLICY event_media_runtime_read ON heritej.event_media FOR SELECT TO :"runtime_role"
    USING (EXISTS (SELECT FROM heritej.events event WHERE event.id = event_id)
      AND EXISTS (SELECT FROM heritej.content_media_assets asset WHERE asset.id = media_id AND asset.is_public));
CREATE POLICY content_category_links_runtime_read ON heritej.content_category_links FOR SELECT TO :"runtime_role"
    USING (EXISTS (SELECT FROM heritej.content item WHERE item.id = content_id)
      AND EXISTS (SELECT FROM heritej.content_categories category WHERE category.id = category_id AND category.is_active));
CREATE POLICY content_event_links_runtime_read ON heritej.content_event_links FOR SELECT TO :"runtime_role"
    USING (EXISTS (SELECT FROM heritej.content item WHERE item.id = content_id)
      AND EXISTS (SELECT FROM heritej.events event WHERE event.id = event_id));
COMMIT;
