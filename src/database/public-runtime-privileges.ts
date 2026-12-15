import { Prisma } from '../generated/prisma/client.js';

// Mirror the reviewed SQL verifier. The PostgreSQL regressions exercise both.
const approvedColumnGrants = [
  {
    role: 'heritej_public_api',
    table: 'content_categories',
    columns: [
      'id',
      'name',
      'slug',
      'description',
      'display_order',
      'is_active',
    ],
  },
  {
    role: 'heritej_public_api',
    table: 'content',
    columns: [
      'id',
      'type',
      'presentation',
      'title',
      'slug',
      'summary',
      'author_name',
      'category_id',
      'cover_media_id',
      'status',
      'published_at',
      'seo_title',
      'seo_description',
      'featured',
      'subtitle',
      'read_time_minutes',
      'region_slug',
      'public_document_v1',
      'public_search_vector_v1',
    ],
  },
  {
    role: 'heritej_public_api',
    table: 'events',
    columns: [
      'id',
      'slug',
      'title',
      'summary',
      'public_details_v1',
      'category_id',
      'cover_media_id',
      'status',
      'published_at',
      'restricted',
      'lifecycle',
      'featured',
      'access',
      'mode',
      'venue_name',
      'state_slug',
      'state_name',
      'city_slug',
      'city_name',
      'public_address',
      'map_url',
      'organizer_name',
      'organizer_website',
    ],
  },
  {
    role: 'heritej_public_api',
    table: 'content_media_assets',
    columns: [
      'id',
      'bucket',
      'object_path',
      'mime_type',
      'alt_text',
      'caption',
      'credit',
      'width',
      'height',
      'is_public',
    ],
  },
  {
    role: 'heritej_public_api',
    table: 'content_media',
    columns: ['content_id', 'media_id', 'role', 'position'],
  },
  {
    role: 'heritej_public_api',
    table: 'event_sessions',
    columns: [
      'id',
      'event_id',
      'title',
      'kind',
      'starts_at',
      'ends_at',
      'time_zone',
    ],
  },
  {
    role: 'heritej_public_api',
    table: 'event_media',
    columns: ['event_id', 'media_id', 'position'],
  },
  {
    role: 'heritej_public_api',
    table: 'content_category_links',
    columns: ['content_id', 'category_id'],
  },
  {
    role: 'heritej_public_api',
    table: 'content_event_links',
    columns: ['content_id', 'event_id', 'position'],
  },
  {
    role: 'heritej_public_media_reader',
    table: 'content_categories',
    columns: ['id', 'is_active'],
  },
  {
    role: 'heritej_public_media_reader',
    table: 'content',
    columns: ['id', 'category_id', 'cover_media_id', 'status', 'published_at'],
  },
  {
    role: 'heritej_public_media_reader',
    table: 'events',
    columns: [
      'id',
      'category_id',
      'cover_media_id',
      'status',
      'published_at',
      'restricted',
    ],
  },
  {
    role: 'heritej_public_media_reader',
    table: 'content_media_assets',
    columns: ['id', 'is_public', 'bucket'],
  },
  {
    role: 'heritej_public_media_reader',
    table: 'content_media',
    columns: ['content_id', 'media_id'],
  },
  {
    role: 'heritej_public_media_reader',
    table: 'event_media',
    columns: ['event_id', 'media_id'],
  },
];

export const PUBLIC_RUNTIME_PRIVILEGES = Prisma.sql`
WITH principals AS (
    SELECT * FROM pg_catalog.pg_roles
    WHERE rolname IN ('heritej_public_api','heritej_public_media_reader')
), namespaces AS (
    SELECT * FROM pg_catalog.pg_namespace
    WHERE nspname NOT IN ('pg_catalog','information_schema','pg_toast')
      AND nspname !~ '^pg_(toast_)?temp_'
), relations AS (
    SELECT c.*, n.nspname AS schema_name
    FROM pg_catalog.pg_class c JOIN namespaces n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('heritej','public','heritej_projection')
      AND c.relkind IN ('r','p','v','m','f')
), approved AS (
    SELECT grants.role AS role_name, 'heritej'::text AS schema_name,
           grants."table" AS table_name, jsonb_array_elements_text(grants.columns) AS column_name
    FROM jsonb_to_recordset(${JSON.stringify(approvedColumnGrants)}::jsonb) AS grants(role text, "table" text, columns jsonb)
), effective AS (
    SELECT r.rolname::text AS role_name, c.schema_name::text AS schema_name,
           c.relname::text AS table_name, a.attname::text AS column_name
    FROM principals r CROSS JOIN relations c
    JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
    WHERE a.attnum>0 AND NOT a.attisdropped
      AND has_column_privilege(r.oid,c.oid,a.attnum,'SELECT')
), column_discrepancies AS (
    (SELECT * FROM effective EXCEPT SELECT * FROM approved)
    UNION ALL
    (SELECT * FROM approved EXCEPT SELECT * FROM effective)
), media_helper AS (
    SELECT f.* FROM pg_catalog.pg_proc f JOIN pg_catalog.pg_namespace n ON n.oid=f.pronamespace
    WHERE n.nspname='heritej' AND f.proname='public_asset_visible'
      AND f.pronargs=1 AND f.proargtypes[0]='pg_catalog.uuid'::regtype
), definer_owner AS (
    SELECT r.oid FROM principals r WHERE r.rolname='heritej_public_media_reader'
), application_owner AS (
    SELECT nspowner FROM namespaces WHERE nspname='heritej'
)
SELECT (
    (SELECT count(*) FROM principals)=2
    AND NOT EXISTS (SELECT FROM column_discrepancies)
    AND NOT EXISTS (
        SELECT FROM principals r WHERE r.rolsuper OR r.rolbypassrls OR r.rolinherit
          OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication
          OR (r.rolname='heritej_public_media_reader' AND r.rolcanlogin)
          OR NOT has_database_privilege(r.oid,current_database(),'CONNECT')
          OR has_database_privilege(r.oid,current_database(),'CREATE,TEMP,CONNECT WITH GRANT OPTION')
          OR EXISTS (SELECT FROM pg_catalog.pg_database d WHERE d.datdba=r.oid)
          OR EXISTS (SELECT FROM pg_catalog.pg_class c WHERE c.relowner=r.oid)
    )
    AND NOT EXISTS (
        SELECT FROM principals r CROSS JOIN pg_catalog.pg_namespace n
        WHERE n.nspowner=r.oid OR has_schema_privilege(r.oid,n.oid,'CREATE')
          OR (n.nspname IN ('heritej','public') AND has_schema_privilege(r.oid,n.oid,'USAGE WITH GRANT OPTION'))
          OR (n.nspname NOT IN ('heritej','public','pg_catalog','information_schema')
              AND has_schema_privilege(r.oid,n.oid,'USAGE'))
    )
    AND NOT EXISTS (
        SELECT FROM principals r CROSS JOIN namespaces n
        WHERE n.nspname='heritej' AND NOT has_schema_privilege(r.oid,n.oid,'USAGE')
    )
    AND NOT EXISTS (
        SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles grantor ON grantor.oid=m.grantor
        WHERE m.member IN (SELECT oid FROM principals)
           OR (m.roleid=(SELECT oid FROM principals WHERE rolname='heritej_public_api')
               AND NOT (m.member=(SELECT nspowner FROM application_owner) AND grantor.rolsuper
                        AND m.admin_option AND NOT m.set_option AND NOT m.inherit_option))
           OR (m.roleid=(SELECT oid FROM definer_owner)
               AND (m.member IS DISTINCT FROM (SELECT nspowner FROM application_owner) OR m.inherit_option))
    )
    AND NOT EXISTS (
        SELECT FROM principals r CROSS JOIN relations c
        WHERE has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
           OR has_any_column_privilege(r.oid,c.oid,'SELECT WITH GRANT OPTION,INSERT,UPDATE,REFERENCES')
           OR (NOT c.relrowsecurity AND has_any_column_privilege(r.oid,c.oid,'SELECT'))
    )
    AND NOT EXISTS (
        SELECT FROM principals r CROSS JOIN pg_catalog.pg_class c
        JOIN namespaces n ON n.oid=c.relnamespace
        WHERE n.nspname IN ('heritej','public','heritej_projection') AND c.relkind='S'
          AND has_sequence_privilege(r.oid,c.oid,'SELECT,USAGE,UPDATE')
    )
    AND (SELECT count(*) FROM media_helper)=1
    AND EXISTS (
        SELECT FROM media_helper f WHERE f.proowner=(SELECT oid FROM definer_owner)
          AND f.prosecdef AND f.proisstrict AND f.provolatile='s'
          AND f.proconfig=ARRAY['search_path=pg_catalog, pg_temp','row_security=on']
          AND encode(sha256(convert_to(f.prosrc,'UTF8')),'hex')='48c5ce2e57879b9bd72a02731c826db71b025fc2ca2ca085509a6ef5aada761e'
    )
    AND NOT EXISTS (
        SELECT FROM media_helper f
        CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(f.proacl,pg_catalog.acldefault('f',f.proowner))) a
        WHERE a.grantee NOT IN (SELECT oid FROM principals)
           OR (a.grantee<>f.proowner AND a.is_grantable)
    )
    AND NOT EXISTS (
        SELECT FROM principals r CROSS JOIN pg_catalog.pg_proc f JOIN namespaces n ON n.oid=f.pronamespace
        WHERE f.oid IS DISTINCT FROM (SELECT oid FROM media_helper)
          AND (f.proowner=r.oid OR (n.nspname IN ('heritej','public','heritej_projection')
            AND (f.prosecdef OR has_function_privilege(r.oid,f.oid,'EXECUTE'))))
    )
    AND NOT EXISTS (
        SELECT FROM principals r CROSS JOIN media_helper f
        WHERE NOT has_function_privilege(r.oid,f.oid,'EXECUTE')
    )
    AND EXISTS (
        SELECT FROM relations c JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
        JOIN pg_catalog.pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
        JOIN pg_catalog.pg_depend dep ON dep.classid='pg_catalog.pg_attrdef'::regclass AND dep.objid=d.oid
          AND dep.refclassid='pg_catalog.pg_proc'::regclass
        JOIN pg_catalog.pg_proc f ON f.oid=dep.refobjid
        JOIN pg_catalog.pg_namespace n ON n.oid=f.pronamespace
        WHERE c.schema_name='heritej' AND c.relname='content' AND a.attname='public_document_v1'
          AND NOT a.attisdropped AND a.attgenerated='s'
          AND n.nspname='heritej_projection' AND f.proname='document_v2'
    )
) AS allowed
`;
