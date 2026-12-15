-- Read-only, fail-closed verifier for the exact Phase 6A and fourth-migration states.
-- A four-entry history with any unmatched SQL-only object is a failure.
\set ON_ERROR_STOP on
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;
SET LOCAL search_path = pg_catalog;
\ir ../phase6b-sql-review/public-runtime-privilege-check.sql

WITH expected AS (
    SELECT $review$
{
  "index": "CREATE INDEX content_public_search_v1_idx ON heritej.content USING gin (public_search_vector_v1) WHERE ((status = 'published'::heritej.publication_status) AND (published_at IS NOT NULL))",
  "columns": [
    {
      "name": "public_document_v1",
      "type": "jsonb",
      "table": "content",
      "generated": "s",
      "definition": "heritej_projection.document_v1(body, public_metadata, visual_sections, (presentation = 'visual_story'::heritej.content_presentation), (type = 'editorial'::heritej.content_type))"
    },
    {
      "name": "public_search_vector_v1",
      "type": "tsvector",
      "table": "content",
      "generated": "s",
      "definition": "heritej.public_content_search((title)::text, (summary)::text, heritej_projection.body_v1(body), (subtitle)::text, (author_name)::text, heritej_projection.metadata_v1(public_metadata))"
    },
    {
      "name": "public_details_v1",
      "type": "jsonb",
      "table": "events",
      "generated": "s",
      "definition": "heritej_projection.event_details_v1(public_details)"
    }
  ],
  "functions": [
    {
      "args": "value jsonb",
      "name": "anchor_v1",
      "source": "1cf965afaedb1ec9df75370e63117e8fb5245e8b1fe5fee9c946a574fbd396fc",
      "returns": "text"
    },
    {
      "args": "value jsonb",
      "name": "body_v1",
      "source": "ab9a4f3ca29ced4cf701dc9bb316b2891d2e776c618e49fa4d8f4fcdd25aa35a",
      "returns": "jsonb"
    },
    {
      "args": "body jsonb, metadata jsonb, sections jsonb, is_visual_story boolean, is_editorial boolean",
      "name": "document_v1",
      "source": "7066b704927f40c2c7d57135c36522d48137b74e82be2f48237d016c1ca02e4a",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "elements_v1",
      "source": "54f65e46fb6c3ae6e4002fe2f6bb3746d0eb9b3bdc5acf8bf02f911e8c5b8835",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "event_details_v1",
      "source": "b2de472b26923097b4aa7e2f96e8d65ba08c016a9485f703fba048164d596326",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "media_ref_v1",
      "source": "efb94a814ab358d0dd17b360eb5b832cb1d90d510c1472bbdfa35d943c42f8ed",
      "returns": "text"
    },
    {
      "args": "value jsonb",
      "name": "metadata_v1",
      "source": "ebdd7c90e7336689f1822ea874381c87719b262e64ab684d94c0d4e0071928d9",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "percent_v1",
      "source": "78258f2524319e043b898cbff22c9a3295deb00d0c9bbaf48ec6525c346ca3db",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb, max_items integer, max_length integer",
      "name": "text_list_v1",
      "source": "63a29b54b3c63e73a808fcbccd99da72f0d9a5511e48ae6bd866345c9b1ba912",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb, max_length integer",
      "name": "text_v1",
      "source": "1c26c4d904eed466b98b81c72c2076e0f1243cfb68df21cf8ec2bdcf598f2f7b",
      "returns": "text"
    },
    {
      "args": "value jsonb",
      "name": "url_v1",
      "source": "4307ea977a5e6055d9800091095aee4cdecd5d1c9d975257386463757d355b36",
      "returns": "text"
    },
    {
      "args": "value jsonb, kind text",
      "name": "visual_entries_v1",
      "source": "a5da85915c245f2b284a0575c08b5af1087a50e017f1e9f91971f6402d951ec0",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "visual_sections_v1",
      "source": "26fb19e7d918750dd68dbf1a751c4920ba9e993e34f1ac446e6dd907532f851a",
      "returns": "jsonb"
    }
  ],
  "constraints": [
    {
      "name": "content_public_document_v1_check",
      "table": "content",
      "definition": "CHECK (((status <> ALL (ARRAY['published'::heritej.publication_status, 'scheduled'::heritej.publication_status])) OR (((jsonb_typeof(public_document_v1) = 'object'::text) AND (jsonb_typeof((public_document_v1 -> 'body'::text)) = 'array'::text) AND (jsonb_typeof((public_document_v1 -> 'metadata'::text)) = 'object'::text) AND (jsonb_typeof((public_document_v1 -> 'visualSections'::text)) = 'array'::text) AND (public_search_vector_v1 IS NOT NULL)) IS TRUE)))"
    },
    {
      "name": "events_public_details_v1_check",
      "table": "events",
      "definition": "CHECK (((status <> ALL (ARRAY['published'::heritej.publication_status, 'scheduled'::heritej.publication_status])) OR ((jsonb_typeof(public_details_v1) = 'array'::text) IS TRUE)))"
    }
  ],
  "originalSearch": [
    {
      "args": "title text, summary text, body jsonb",
      "name": "public_content_search",
      "source": "88b66d9bfa1cc3d57860b218eacc80ec8fdc1e06686b6a8c5bb238e17f1510dd",
      "strict": true,
      "returns": "tsvector"
    },
    {
      "args": "title text, summary text, body jsonb, subtitle text, byline text, metadata jsonb",
      "name": "public_content_search",
      "source": "2f09cc5b960fd39096a799280f9d8ae052f9a9e116544b3324c17f199cd4c439",
      "strict": false,
      "returns": "tsvector"
    }
  ],
  "baselineHistory": [
    [
      "20261209000100_identity_rbac",
      "da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba"
    ],
    [
      "20261210000100_public_content",
      "7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7"
    ],
    [
      "20261210000200_public_website",
      "3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6"
    ]
  ],
  "candidateHistory": [
    [
      "20261209000100_identity_rbac",
      "da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba"
    ],
    [
      "20261210000100_public_content",
      "7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7"
    ],
    [
      "20261210000200_public_website",
      "3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6"
    ],
    [
      "20261214000100_public_projection_v1",
      "22957a92e04344840737c158483a3435c8dd9e8ef3944640b1b48cae359fe0eb"
    ]
  ],
  "upgradedHistory": [
    [
      "20261209000100_identity_rbac",
      "da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba"
    ],
    [
      "20261210000100_public_content",
      "7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7"
    ],
    [
      "20261210000200_public_website",
      "3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6"
    ],
    [
      "20261214000100_public_projection_v1",
      "22957a92e04344840737c158483a3435c8dd9e8ef3944640b1b48cae359fe0eb"
    ],
    [
      "20261215000100_public_source_url_v2",
      "3d355491644aed386905c77354477d07d1cc6f4d01fe9276e422c189715c752e"
    ]
  ],
  "upgradedColumns": [
    {
      "name": "public_document_v1",
      "type": "jsonb",
      "table": "content",
      "generated": "s",
      "definition": "heritej_projection.document_v2(body, public_metadata, visual_sections, (presentation = 'visual_story'::heritej.content_presentation), (type = 'editorial'::heritej.content_type))"
    },
    {
      "name": "public_search_vector_v1",
      "type": "tsvector",
      "table": "content",
      "generated": "s",
      "definition": "heritej.public_content_search((title)::text, (summary)::text, heritej_projection.body_v1(body), (subtitle)::text, (author_name)::text, heritej_projection.metadata_v1(public_metadata))"
    },
    {
      "name": "public_details_v1",
      "type": "jsonb",
      "table": "events",
      "generated": "s",
      "definition": "heritej_projection.event_details_v1(public_details)"
    }
  ],
  "upgradedFunctions": [
    {
      "args": "value jsonb",
      "name": "anchor_v1",
      "source": "1cf965afaedb1ec9df75370e63117e8fb5245e8b1fe5fee9c946a574fbd396fc",
      "returns": "text"
    },
    {
      "args": "value jsonb",
      "name": "body_v1",
      "source": "ab9a4f3ca29ced4cf701dc9bb316b2891d2e776c618e49fa4d8f4fcdd25aa35a",
      "returns": "jsonb"
    },
    {
      "args": "body jsonb, metadata jsonb, sections jsonb, is_visual_story boolean, is_editorial boolean",
      "name": "document_v1",
      "source": "7066b704927f40c2c7d57135c36522d48137b74e82be2f48237d016c1ca02e4a",
      "returns": "jsonb"
    },
    {
      "args": "body jsonb, metadata jsonb, sections jsonb, is_visual_story boolean, is_editorial boolean",
      "name": "document_v2",
      "source": "e1a83044bf205015ca878af8530ba337a05f46ae7bf074ca24b7fb33ebef815d",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "elements_v1",
      "source": "54f65e46fb6c3ae6e4002fe2f6bb3746d0eb9b3bdc5acf8bf02f911e8c5b8835",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "event_details_v1",
      "source": "b2de472b26923097b4aa7e2f96e8d65ba08c016a9485f703fba048164d596326",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "media_ref_v1",
      "source": "efb94a814ab358d0dd17b360eb5b832cb1d90d510c1472bbdfa35d943c42f8ed",
      "returns": "text"
    },
    {
      "args": "value jsonb",
      "name": "metadata_v1",
      "source": "ebdd7c90e7336689f1822ea874381c87719b262e64ab684d94c0d4e0071928d9",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "percent_v1",
      "source": "78258f2524319e043b898cbff22c9a3295deb00d0c9bbaf48ec6525c346ca3db",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb, max_items integer, max_length integer",
      "name": "text_list_v1",
      "source": "63a29b54b3c63e73a808fcbccd99da72f0d9a5511e48ae6bd866345c9b1ba912",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb, max_length integer",
      "name": "text_v1",
      "source": "1c26c4d904eed466b98b81c72c2076e0f1243cfb68df21cf8ec2bdcf598f2f7b",
      "returns": "text"
    },
    {
      "args": "value jsonb",
      "name": "url_v1",
      "source": "4307ea977a5e6055d9800091095aee4cdecd5d1c9d975257386463757d355b36",
      "returns": "text"
    },
    {
      "args": "value jsonb",
      "name": "url_v2",
      "source": "564d2ab62d1e60911b0d73e726f0e498109c9f9b2784fd8294cb8234a5c4d321",
      "returns": "text"
    },
    {
      "args": "value jsonb, kind text",
      "name": "visual_entries_v1",
      "source": "a5da85915c245f2b284a0575c08b5af1087a50e017f1e9f91971f6402d951ec0",
      "returns": "jsonb"
    },
    {
      "args": "value jsonb",
      "name": "visual_sections_v1",
      "source": "26fb19e7d918750dd68dbf1a751c4920ba9e993e34f1ac446e6dd907532f851a",
      "returns": "jsonb"
    }
  ]
}
$review$::jsonb AS catalog
), application AS (
    SELECT c.* FROM pg_class c
    WHERE c.relnamespace = 'heritej'::regnamespace
      AND c.relkind IN ('r','p','m','v','f')
), runtime_expected AS (
    SELECT $runtime_review$
{
  "helper": {
    "config": [
      "search_path=pg_catalog, pg_temp",
      "row_security=on"
    ],
    "source": "48c5ce2e57879b9bd72a02731c826db71b025fc2ca2ca085509a6ef5aada761e",
    "strict": true,
    "language": "sql",
    "volatility": "s"
  },
  "policies": [
    {
      "name": "phase6b_asset_reader",
      "check": null,
      "roles": [
        "heritej_public_media_reader"
      ],
      "table": "content_media_assets",
      "command": "r",
      "predicate": "(is_public AND ((bucket)::text = '<approved-bucket>'::text))",
      "permissive": true
    },
    {
      "name": "phase6b_assets",
      "check": null,
      "roles": [
        "heritej_public_api"
      ],
      "table": "content_media_assets",
      "command": "r",
      "predicate": "(is_public AND ((bucket)::text = '<approved-bucket>'::text) AND heritej.public_asset_visible(id))",
      "permissive": true
    },
    {
      "name": "phase6b_categories",
      "check": null,
      "roles": [
        "heritej_public_api",
        "heritej_public_media_reader"
      ],
      "table": "content_categories",
      "command": "r",
      "predicate": "is_active",
      "permissive": true
    },
    {
      "name": "phase6b_content",
      "check": null,
      "roles": [
        "heritej_public_api",
        "heritej_public_media_reader"
      ],
      "table": "content",
      "command": "r",
      "predicate": "((status = 'published'::heritej.publication_status) AND (published_at <= CURRENT_TIMESTAMP) AND (EXISTS ( SELECT FROM heritej.content_categories c WHERE (c.id = content.category_id))))",
      "permissive": true
    },
    {
      "name": "phase6b_content_media",
      "check": null,
      "roles": [
        "heritej_public_api"
      ],
      "table": "content_media",
      "command": "r",
      "predicate": "((EXISTS ( SELECT FROM heritej.content c WHERE (c.id = content_media.content_id))) AND (EXISTS ( SELECT FROM heritej.content_media_assets a WHERE (a.id = content_media.media_id))))",
      "permissive": true
    },
    {
      "name": "phase6b_content_media_reader",
      "check": null,
      "roles": [
        "heritej_public_media_reader"
      ],
      "table": "content_media",
      "command": "r",
      "predicate": "(EXISTS ( SELECT FROM heritej.content c WHERE (c.id = content_media.content_id)))",
      "permissive": true
    },
    {
      "name": "phase6b_cross_links",
      "check": null,
      "roles": [
        "heritej_public_api"
      ],
      "table": "content_event_links",
      "command": "r",
      "predicate": "((EXISTS ( SELECT FROM heritej.content c WHERE (c.id = content_event_links.content_id))) AND (EXISTS ( SELECT FROM heritej.events e WHERE (e.id = content_event_links.event_id))))",
      "permissive": true
    },
    {
      "name": "phase6b_event_media",
      "check": null,
      "roles": [
        "heritej_public_api"
      ],
      "table": "event_media",
      "command": "r",
      "predicate": "((EXISTS ( SELECT FROM heritej.events e WHERE (e.id = event_media.event_id))) AND (EXISTS ( SELECT FROM heritej.content_media_assets a WHERE (a.id = event_media.media_id))))",
      "permissive": true
    },
    {
      "name": "phase6b_event_media_reader",
      "check": null,
      "roles": [
        "heritej_public_media_reader"
      ],
      "table": "event_media",
      "command": "r",
      "predicate": "(EXISTS ( SELECT FROM heritej.events e WHERE (e.id = event_media.event_id)))",
      "permissive": true
    },
    {
      "name": "phase6b_events",
      "check": null,
      "roles": [
        "heritej_public_api",
        "heritej_public_media_reader"
      ],
      "table": "events",
      "command": "r",
      "predicate": "((status = 'published'::heritej.publication_status) AND (published_at <= CURRENT_TIMESTAMP) AND (NOT restricted) AND (EXISTS ( SELECT FROM heritej.content_categories c WHERE (c.id = events.category_id))))",
      "permissive": true
    },
    {
      "name": "phase6b_sessions",
      "check": null,
      "roles": [
        "heritej_public_api"
      ],
      "table": "event_sessions",
      "command": "r",
      "predicate": "(EXISTS ( SELECT FROM heritej.events e WHERE (e.id = event_sessions.event_id)))",
      "permissive": true
    },
    {
      "name": "phase6b_topics",
      "check": null,
      "roles": [
        "heritej_public_api"
      ],
      "table": "content_category_links",
      "command": "r",
      "predicate": "((EXISTS ( SELECT FROM heritej.content c WHERE (c.id = content_category_links.content_id))) AND (EXISTS ( SELECT FROM heritej.content_categories c WHERE (c.id = content_category_links.category_id))))",
      "permissive": true
    }
  ]
}
$runtime_review$::jsonb AS catalog
), policy_rows AS (
    SELECT p.*,c.relname AS table_name,
           regexp_replace(pg_get_expr(p.polqual,p.polrelid),'[[:space:]]+',' ','g') AS predicate,
           CASE WHEN p.polname IN ('phase6b_asset_reader','phase6b_assets') THEN
               substring(pg_get_expr(p.polqual,p.polrelid)
                         FROM $bucket$bucket\)::text = '([a-z0-9][a-z0-9-]{0,62})'::text$bucket$)
           END AS media_bucket
    FROM pg_policy p JOIN application c ON c.oid=p.polrelid
), projection_schema AS (
    SELECT * FROM pg_namespace WHERE nspname = 'heritej_projection'
), projection_functions AS (
    SELECT p.*, l.lanname FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
    WHERE p.pronamespace = (SELECT oid FROM projection_schema)
), legacy_search AS (
    SELECT p.*, l.lanname FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
    WHERE p.pronamespace = 'heritej'::regnamespace AND p.proname = 'public_content_search'
), observed AS (
    SELECT
      (SELECT coalesce(jsonb_agg(jsonb_build_array(migration_name,checksum) ORDER BY started_at,id), '[]')
       FROM heritej._prisma_migrations) AS history,
      NOT EXISTS (
          SELECT FROM heritej._prisma_migrations
          WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL OR applied_steps_count <> 1
      ) AS history_completed,
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'table',c.relname,'name',a.attname,'type',format_type(a.atttypid,a.atttypmod),
          'generated',a.attgenerated,'definition',pg_get_expr(d.adbin,d.adrelid)
      ) ORDER BY c.relname,a.attname),'[]')
       FROM pg_attribute a JOIN application c ON c.oid = a.attrelid
       LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
       WHERE NOT a.attisdropped AND a.attname IN ('public_document_v1','public_search_vector_v1','public_details_v1')) AS columns,
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
          'returns',pg_get_function_result(p.oid),'source',encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')
      ) ORDER BY p.proname),'[]') FROM projection_functions p) AS functions,
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
          'returns',pg_get_function_result(p.oid),'strict',p.proisstrict,
          'source',encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')
      ) ORDER BY p.pronargs),'[]') FROM legacy_search p) AS original_search,
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'table',c.relname,'name',k.conname,'definition',pg_get_constraintdef(k.oid)
      ) ORDER BY k.conname),'[]')
       FROM pg_constraint k JOIN application c ON c.oid = k.conrelid
       WHERE k.conname IN ('content_public_document_v1_check','events_public_details_v1_check')) AS constraints,
      (SELECT pg_get_indexdef(i.indexrelid) FROM pg_index i
       WHERE i.indexrelid = to_regclass('heritej.content_public_search_v1_idx')) AS index_definition,
      EXISTS(SELECT FROM projection_schema) AS has_private_schema
), checks AS (
    SELECT
      o.*,
      (SELECT count(*) = 13 AND bool_and(relrowsecurity) FROM application
       WHERE relkind IN ('r','p') AND relname <> '_prisma_migrations') AS app_rls,
      o.original_search = e.catalog -> 'originalSearch'
        AND NOT EXISTS (
            SELECT FROM legacy_search p WHERE p.lanname <> 'sql' OR p.provolatile <> 'i'
              OR p.proparallel <> 's' OR p.prosecdef
              OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
        ) AS legacy_search_valid,
      o.history_completed AND o.history = e.catalog -> 'baselineHistory' AS baseline_history,
      o.history_completed AND o.history = e.catalog -> 'candidateHistory' AS v1_history,
      o.history_completed AND o.history = e.catalog -> 'upgradedHistory' AS candidate_history,
      o.columns = CASE WHEN o.history=e.catalog -> 'candidateHistory'
          THEN e.catalog -> 'columns' ELSE e.catalog -> 'upgradedColumns' END AS columns_match,
      o.functions = CASE WHEN o.history=e.catalog -> 'candidateHistory'
          THEN e.catalog -> 'functions' ELSE e.catalog -> 'upgradedFunctions' END AND NOT EXISTS (
          SELECT FROM projection_functions p
          WHERE p.lanname <> CASE WHEN p.proname='url_v2' THEN 'plpgsql' ELSE 'sql' END
             OR p.provolatile <> 'i' OR p.proparallel <> 's' OR p.prosecdef
             OR p.proisstrict OR p.proleakproof OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
             OR p.proowner <> (SELECT nspowner FROM projection_schema)
      ) AS functions_match,
      o.constraints = e.catalog -> 'constraints' AND NOT EXISTS (
          SELECT FROM pg_constraint k JOIN application c ON c.oid=k.conrelid
          WHERE k.conname IN ('content_public_document_v1_check','events_public_details_v1_check')
            AND (NOT k.convalidated OR k.contype <> 'c')
      ) AS constraints_valid,
      o.index_definition = e.catalog ->> 'index' AND EXISTS (
          SELECT FROM pg_index i WHERE i.indexrelid=to_regclass('heritej.content_public_search_v1_idx')
             AND i.indisvalid AND i.indisready AND i.indislive
      ) AS index_valid,
      o.has_private_schema AND EXISTS (
          SELECT FROM projection_schema s JOIN application c ON c.relname='content' AND c.relowner=s.nspowner
      ) AND NOT EXISTS (
          SELECT FROM projection_schema n
          CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
          WHERE a.grantee<>n.nspowner
      ) AND NOT EXISTS (
          SELECT FROM projection_functions p
          CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
          WHERE a.grantee<>p.proowner
      ) AS private_acl,
      (SELECT count(*) FROM pg_roles WHERE rolname IN ('heritej_public_api','heritej_public_media_reader')) AS principals,
      (SELECT count(*) FROM policy_rows) AS policy_count,
      (SELECT count(media_bucket)=2 AND count(DISTINCT media_bucket)=1 FROM policy_rows)
        AND (SELECT jsonb_agg(jsonb_build_object(
            'name',p.polname,'table',p.table_name,'command',p.polcmd,'permissive',p.polpermissive,
            'roles',ARRAY(SELECT pg_get_userbyid(unnest(p.polroles)) ORDER BY 1),
            'predicate',CASE WHEN p.media_bucket IS NULL THEN p.predicate
              ELSE replace(p.predicate,quote_literal(p.media_bucket),quote_literal('<approved-bucket>')) END,
            'check',pg_get_expr(p.polwithcheck,p.polrelid)
        ) ORDER BY p.polname) FROM policy_rows p) = re.catalog -> 'policies' AS runtime_policies_valid,
      (SELECT min(media_bucket) FROM policy_rows) AS media_bucket,
      current_setting('heritej_review.runtime_acl_exact',true) = 'true' AS runtime_acl
    FROM observed o CROSS JOIN expected e CROSS JOIN runtime_expected re
), classification AS (
    SELECT checks.*, CASE
        WHEN app_rls AND legacy_search_valid AND baseline_history
             AND NOT has_private_schema AND columns='[]'::jsonb AND functions='[]'::jsonb
             AND constraints='[]'::jsonb AND index_definition IS NULL
             AND principals=0 AND policy_count=0 THEN 'verified_phase6a_baseline'
        WHEN app_rls AND legacy_search_valid AND v1_history AND columns_match
             AND functions_match AND constraints_valid AND index_valid AND private_acl
             AND principals=0 AND policy_count=0 THEN 'verified_v1_candidate_without_runtime_roles'
        WHEN app_rls AND legacy_search_valid AND candidate_history AND columns_match
             AND functions_match AND constraints_valid AND index_valid AND private_acl
             AND principals=0 AND policy_count=0 THEN 'verified_candidate_without_runtime_roles'
        WHEN app_rls AND legacy_search_valid AND candidate_history AND columns_match
             AND functions_match AND constraints_valid AND index_valid AND private_acl
             AND principals=2 AND runtime_acl AND policy_count=12
             AND runtime_policies_valid THEN 'verified_candidate_with_runtime_acl'
        ELSE 'mismatch'
    END AS state
    FROM checks
)
SELECT jsonb_build_object(
    'state',state,'read_only',current_setting('transaction_read_only'),
    'history_complete',history_completed,'baseline_history',baseline_history,'v1_history',v1_history,'candidate_history',candidate_history,
    'application_rls',app_rls,'legacy_search_valid',legacy_search_valid,
    'columns_match',columns_match,'functions_match',functions_match,'constraints_valid',constraints_valid,
    'index_valid',index_valid,'private_acl',private_acl,'runtime_acl',runtime_acl,
    'runtime_principals',principals,'app_policy_count',policy_count,
    'runtime_policies_valid',runtime_policies_valid,'media_bucket',media_bucket
) AS projection_verification,
set_config('heritej_review.projection_ok',(state <> 'mismatch')::text,true) AS catalog_passed
FROM classification;

DO $verify$
BEGIN
    IF current_setting('heritej_review.projection_ok',true) IS DISTINCT FROM 'true'
        OR current_setting('transaction_read_only') <> 'on' THEN
        RAISE EXCEPTION 'Public projection catalog states differ from the reviewed fingerprints';
    END IF;
END;
$verify$;
ROLLBACK;
