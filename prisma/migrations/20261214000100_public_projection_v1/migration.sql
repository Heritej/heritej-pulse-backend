-- Phase 6B.4 additive public projection candidate. Hosted execution requires separate approval.
-- The public role must never receive USAGE here or EXECUTE on the sanitizers.
BEGIN;

CREATE SCHEMA heritej_projection;
REVOKE ALL ON SCHEMA heritej_projection FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION heritej_projection.elements_v1(value jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT CASE WHEN jsonb_typeof(value) = 'array' THEN value ELSE '[]'::jsonb END;
$fn$;

CREATE FUNCTION heritej_projection.text_v1(value jsonb, max_length integer)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT CASE WHEN jsonb_typeof(value) = 'string'
        AND regexp_replace(value #>> '{}', E'[\r\n\t]', '', 'g') !~ '[[:cntrl:]]'
        THEN nullif(left(regexp_replace(value #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g'), max_length), '')
    END;
$fn$;

CREATE FUNCTION heritej_projection.anchor_v1(value jsonb)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT CASE WHEN jsonb_typeof(value) = 'string'
        AND length(value #>> '{}') <= 80 AND (value #>> '{}') ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        THEN value #>> '{}'
    END;
$fn$;

CREATE FUNCTION heritej_projection.media_ref_v1(value jsonb)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT CASE WHEN jsonb_typeof(value) = 'string' AND (value #>> '{}')
        ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
        THEN value #>> '{}'
    END;
$fn$;

CREATE FUNCTION heritej_projection.url_v1(value jsonb)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    -- Publication links are HTTPS public paths. Signed links and userinfo are excluded.
    SELECT CASE WHEN jsonb_typeof(value) = 'string' AND length(value #>> '{}') <= 1024
        AND (value #>> '{}') ~* '^https://[a-z0-9.-]+(:[0-9]{1,5})?(/[^?#[:space:][:cntrl:]]*)?$'
        AND strpos(value #>> '{}', chr(92)) = 0
        THEN value #>> '{}'
    END;
$fn$;

CREATE FUNCTION heritej_projection.text_list_v1(value jsonb, max_items integer, max_length integer)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT coalesce(jsonb_agg(item.text ORDER BY ordinality)
                    FILTER (WHERE item.text IS NOT NULL), '[]'::jsonb)
    FROM jsonb_array_elements(heritej_projection.elements_v1(value)) WITH ORDINALITY AS entry
    CROSS JOIN LATERAL (SELECT heritej_projection.text_v1(entry.value, max_length) AS text) AS item
    WHERE ordinality <= max_items;
$fn$;

CREATE FUNCTION heritej_projection.body_v1(value jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT coalesce(jsonb_agg(item.block ORDER BY ordinality)
                    FILTER (WHERE item.block IS NOT NULL), '[]'::jsonb)
    FROM jsonb_array_elements(heritej_projection.elements_v1(value)) WITH ORDINALITY AS entry
    CROSS JOIN LATERAL (
        SELECT entry.value ->> 'type' AS kind,
               CASE WHEN jsonb_typeof(entry.value -> 'text') = 'string'
                 AND regexp_replace(entry.value ->> 'text', E'[\r\n\t]', '', 'g') !~ '[[:cntrl:]]'
                 THEN entry.value ->> 'text' END AS text,
               heritej_projection.media_ref_v1(entry.value -> 'mediaId') AS media_id
    ) AS field
    CROSS JOIN LATERAL (
        SELECT CASE
            WHEN kind IN ('paragraph', 'quote') AND text IS NOT NULL
                THEN jsonb_build_object('type', kind, 'text', text)
            WHEN kind = 'heading' AND text IS NOT NULL
                THEN jsonb_strip_nulls(jsonb_build_object(
                    'type', kind, 'text', text,
                    'level', CASE entry.value -> 'level' WHEN '3'::jsonb THEN 3 WHEN '4'::jsonb THEN 4 ELSE 2 END,
                    'id', heritej_projection.anchor_v1(entry.value -> 'id')))
            WHEN kind IN ('image', 'figure') AND media_id IS NOT NULL
                THEN jsonb_build_object('type', kind, 'mediaId', media_id)
        END AS block
    ) AS item;
$fn$;

CREATE FUNCTION heritej_projection.metadata_v1(value jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'locationLabel', heritej_projection.text_v1(value -> 'locationLabel', 160),
        'issue', CASE WHEN jsonb_typeof(value -> 'issue') = 'object' THEN jsonb_build_object(
            'label', heritej_projection.text_v1(value #> '{issue,label}', 100),
            'month', CASE WHEN jsonb_typeof(value #> '{issue,month}') = 'string'
                AND (value #>> '{issue,month}') ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
                THEN value #>> '{issue,month}' END) END,
        'author', CASE WHEN jsonb_typeof(value -> 'author') = 'object' THEN jsonb_build_object(
            'bio', heritej_projection.text_v1(value #> '{author,bio}', 1500),
            'portraitMediaId', heritej_projection.media_ref_v1(value #> '{author,portraitMediaId}')) END,
        'source', CASE WHEN heritej_projection.text_v1(value #> '{source,label}', 160) IS NOT NULL
            THEN jsonb_build_object(
                'label', heritej_projection.text_v1(value #> '{source,label}', 160),
                'url', heritej_projection.url_v1(value #> '{source,url}')) END,
        'tags', heritej_projection.text_list_v1(value -> 'tags', 20, 60),
        'takeaways', heritej_projection.text_list_v1(value -> 'takeaways', 8, 400),
        'homeHeroVideoMediaId', heritej_projection.media_ref_v1(value -> 'homeHeroVideoMediaId')
    ));
$fn$;

CREATE FUNCTION heritej_projection.percent_v1(value jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN
        CASE WHEN (value #>> '{}')::numeric BETWEEN 0 AND 100 THEN value END
    END;
$fn$;

CREATE FUNCTION heritej_projection.visual_entries_v1(value jsonb, kind text)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT coalesce(jsonb_agg(jsonb_strip_nulls(item.entry) ORDER BY ordinality)
                    FILTER (WHERE item.entry IS NOT NULL), '[]'::jsonb)
    FROM jsonb_array_elements(heritej_projection.elements_v1(value)) WITH ORDINALITY AS src
    CROSS JOIN LATERAL (
        SELECT heritej_projection.anchor_v1(src.value -> 'id') AS id,
               heritej_projection.text_v1(src.value -> 'title', 200) AS title,
               heritej_projection.text_v1(src.value -> 'text', 3000) AS text,
               heritej_projection.media_ref_v1(src.value -> 'mediaId') AS media_id,
               heritej_projection.text_v1(src.value -> 'era', 80) AS era,
               heritej_projection.percent_v1(src.value -> 'x') AS x,
               heritej_projection.percent_v1(src.value -> 'y') AS y,
               heritej_projection.text_v1(src.value -> 'question', 200) AS question,
               heritej_projection.text_v1(src.value -> 'answer', 3000) AS answer
    ) AS f
    CROSS JOIN LATERAL (
        SELECT CASE
            WHEN kind = 'faq' AND question IS NOT NULL AND answer IS NOT NULL
                THEN jsonb_build_object('id', id, 'question', question, 'answer', answer)
            WHEN kind = 'hotspots' AND x IS NOT NULL AND y IS NOT NULL
                THEN jsonb_build_object('id', id, 'title', title, 'text', text, 'x', x, 'y', y)
            WHEN (kind = 'gallery' AND media_id IS NOT NULL)
                OR (kind = 'process' AND coalesce(media_id, title, text) IS NOT NULL)
                OR (kind = 'timeline' AND era IS NOT NULL AND coalesce(media_id, title, text) IS NOT NULL)
                THEN jsonb_build_object('id', id, 'title', title, 'text', text, 'mediaId', media_id,
                                        'era', CASE WHEN kind = 'timeline' THEN era END)
        END AS entry
    ) AS item
    WHERE ordinality <= 40 AND f.id IS NOT NULL;
$fn$;

CREATE FUNCTION heritej_projection.visual_sections_v1(value jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT coalesce(jsonb_agg(jsonb_strip_nulls(item.section) ORDER BY ordinality)
                    FILTER (WHERE item.section IS NOT NULL), '[]'::jsonb)
    FROM jsonb_array_elements(heritej_projection.elements_v1(value)) WITH ORDINALITY AS src
    CROSS JOIN LATERAL (
        SELECT heritej_projection.anchor_v1(src.value -> 'id') AS id,
               src.value ->> 'type' AS kind,
               heritej_projection.text_v1(src.value -> 'title', 200) AS title,
               heritej_projection.text_v1(src.value -> 'text', 6000) AS text,
               heritej_projection.media_ref_v1(src.value -> 'mediaId') AS media_id
    ) AS f
    CROSS JOIN LATERAL (
        SELECT heritej_projection.visual_entries_v1(src.value -> 'entries', kind) AS entries
    ) AS nested
    CROSS JOIN LATERAL (
        SELECT CASE
            WHEN kind IN ('text', 'quote', 'fact') AND text IS NOT NULL
                THEN jsonb_build_object('id', id, 'type', kind, 'title', title, 'text', text)
            WHEN jsonb_array_length(nested.entries) > 0 AND (
                kind IN ('gallery', 'process', 'timeline', 'faq')
                OR (kind = 'hotspots' AND media_id IS NOT NULL)
            )
                THEN jsonb_build_object('id', id, 'type', kind, 'title', title,
                    'mediaId', CASE WHEN kind = 'hotspots' THEN media_id END,
                    'entries', nested.entries)
        END AS section
    ) AS item
    WHERE ordinality <= 60 AND f.id IS NOT NULL;
$fn$;

CREATE FUNCTION heritej_projection.event_details_v1(value jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT coalesce(jsonb_agg(item.block ORDER BY ordinality)
                    FILTER (WHERE item.block IS NOT NULL), '[]'::jsonb)
    FROM jsonb_array_elements(heritej_projection.elements_v1(value)) WITH ORDINALITY AS src
    CROSS JOIN LATERAL (
        SELECT src.value ->> 'type' AS kind,
               heritej_projection.text_v1(src.value -> 'text', 4000) AS text,
               heritej_projection.text_v1(src.value -> 'title', 160) AS title,
               heritej_projection.text_v1(src.value -> 'question', 240) AS question,
               heritej_projection.text_v1(src.value -> 'answer', 4000) AS answer
    ) AS f
    CROSS JOIN LATERAL (
        SELECT CASE
            WHEN kind IN ('heading', 'paragraph') AND text IS NOT NULL
                THEN jsonb_build_object('type', kind, 'text', text)
            WHEN kind = 'faq' AND question IS NOT NULL AND answer IS NOT NULL
                THEN jsonb_build_object('type', kind, 'question', question, 'answer', answer)
            WHEN kind = 'schedule_note' AND title IS NOT NULL AND text IS NOT NULL
                THEN jsonb_build_object('type', kind, 'title', title, 'text', text)
        END AS block
    ) AS item
    WHERE ordinality <= 80;
$fn$;

CREATE FUNCTION heritej_projection.document_v1(
    body jsonb, metadata jsonb, sections jsonb, is_visual_story boolean, is_editorial boolean
)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT jsonb_build_object(
        'body', heritej_projection.body_v1(body),
        'metadata', heritej_projection.metadata_v1(metadata) - array_remove(ARRAY[
            CASE WHEN NOT is_visual_story THEN 'homeHeroVideoMediaId' END,
            CASE WHEN NOT is_editorial THEN 'takeaways' END
        ]::text[], NULL),
        'visualSections', CASE WHEN is_visual_story
            THEN heritej_projection.visual_sections_v1(sections) ELSE '[]'::jsonb END
    );
$fn$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA heritej_projection FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE heritej.content
    ADD COLUMN public_document_v1 jsonb GENERATED ALWAYS AS (
        heritej_projection.document_v1(
            body, public_metadata, visual_sections, presentation = 'visual_story', type = 'editorial'
        )
    ) STORED,
    ADD COLUMN public_search_vector_v1 tsvector GENERATED ALWAYS AS (
        heritej.public_content_search(
            title, summary, heritej_projection.body_v1(body), subtitle, author_name,
            heritej_projection.metadata_v1(public_metadata)
        )
    ) STORED;

ALTER TABLE heritej.events
    ADD COLUMN public_details_v1 jsonb GENERATED ALWAYS AS (
        heritej_projection.event_details_v1(public_details)
    ) STORED;

-- Validate the public envelope on each scheduled/published write. The versioned
-- projection functions validate individual fields and discard rejected inputs.
ALTER TABLE heritej.content ADD CONSTRAINT content_public_document_v1_check CHECK (
    status NOT IN ('published', 'scheduled') OR (
        jsonb_typeof(public_document_v1) = 'object'
        AND jsonb_typeof(public_document_v1 -> 'body') = 'array'
        AND jsonb_typeof(public_document_v1 -> 'metadata') = 'object'
        AND jsonb_typeof(public_document_v1 -> 'visualSections') = 'array'
        AND public_search_vector_v1 IS NOT NULL
    ) IS TRUE
);
ALTER TABLE heritej.events ADD CONSTRAINT events_public_details_v1_check CHECK (
    status NOT IN ('published', 'scheduled') OR (
        jsonb_typeof(public_details_v1) = 'array'
    ) IS TRUE
);

CREATE INDEX content_public_search_v1_idx ON heritej.content
    USING gin (public_search_vector_v1)
    WHERE status = 'published' AND published_at IS NOT NULL;

-- Fail the transaction if platform defaults grant access to new private objects.
DO $projection_acl$
BEGIN
    IF EXISTS (
        SELECT FROM pg_catalog.pg_namespace n
        CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(n.nspacl,pg_catalog.acldefault('n',n.nspowner))) a
        WHERE n.nspname = 'heritej_projection' AND a.grantee <> n.nspowner
    ) OR EXISTS (
        SELECT FROM pg_catalog.pg_proc f
        CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(f.proacl,pg_catalog.acldefault('f',f.proowner))) a
        WHERE f.pronamespace = 'heritej_projection'::pg_catalog.regnamespace AND a.grantee <> f.proowner
    ) THEN
        RAISE EXCEPTION 'Unexpected effective ACL on private projection objects';
    END IF;
END;
$projection_acl$;

COMMIT;
