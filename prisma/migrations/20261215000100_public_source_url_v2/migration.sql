-- Local review candidate. Preserve the already rehearsed fourth migration.
BEGIN;

CREATE FUNCTION heritej_projection.url_v2(value jsonb)
RETURNS text
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
DECLARE
    link text;
    parts text[];
    authority text[];
    hostname text;
    path text;
    query text;
    fragment text;
    segment text;
    parameter text;
    parameter_name text;
    seen_parameters text[] := ARRAY[]::text[];
BEGIN
    IF jsonb_typeof(value) IS DISTINCT FROM 'string' THEN
        RETURN NULL;
    END IF;
    link := value #>> '{}';
    IF octet_length(link) NOT BETWEEN 1 AND 1024
       OR link COLLATE "C" !~ '^[!-~]+$' OR strpos(link, chr(92)) <> 0 THEN
        RETURN NULL;
    END IF;

    parts := regexp_match(link COLLATE "C", '^https://([^/?#]+)(/[^?#]*)?(?:\?([^#]+))?(?:#(.+))?$', 'i');
    IF parts IS NULL THEN
        RETURN NULL;
    END IF;
    -- ASCII DNS names only. All address literals, userinfo, Unicode and trailing dots fail here.
    authority := regexp_match(lower(parts[1] COLLATE "C"),
        '^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?::443)?$');
    IF authority IS NULL THEN
        RETURN NULL;
    END IF;
    hostname := authority[1];
    IF length(hostname) > 253
       OR hostname ~ '(^|\.)xn--'
       OR hostname ~ '(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$'
       OR hostname ~ '(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|vcap\.me|localho\.st|t\.co|bit\.ly|tinyurl\.com|goo\.gl|ow\.ly|is\.gd|cutt\.ly|rb\.gy|buff\.ly|lnkd\.in|youtu\.be|l\.facebook\.com|lm\.facebook\.com|r\.search\.yahoo\.com)$' THEN
        RETURN NULL;
    END IF;

    path := coalesce(parts[2], '');
    IF path COLLATE "C" !~ '^(/[A-Za-z0-9](?:[A-Za-z0-9._~-]|%20){0,159})*/?$' THEN
        RETURN NULL;
    END IF;
    -- Reject recognizable redirect, account and private-sharing routes. No path decoding is needed.
    FOREACH segment IN ARRAY string_to_array(path, '/') LOOP
        IF lower(segment COLLATE "C") ~ '^(redirects?|redirector|redir|forward|url|out|away|go|l\.php|login|log-in|signin|sign-in|sso|oauth2?|auth|authenticate|account|private|preview|share|signed|presign|reset-password|magic-link|token|session|signature|secret|credential|expires)([.]|$)'
           OR segment COLLATE "C" ~ '^[A-Za-z0-9_]{48,}$'
           OR segment COLLATE "C" ~ '^[A-Fa-f0-9]{24,}$'
           OR segment COLLATE "C" ~ '^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' THEN
            RETURN NULL;
        END IF;
    END LOOP;

    query := parts[3];
    IF query IS NOT NULL THEN
        -- Only official PIB press-release routing parameters with canonical names.
        IF hostname NOT IN ('pib.gov.in','www.pib.gov.in')
           OR path NOT IN ('/PressReleasePage.aspx','/PressReleseDetailm.aspx') THEN
            RETURN NULL;
        END IF;
        FOREACH parameter IN ARRAY string_to_array(query, '&') LOOP
            IF parameter COLLATE "C" !~ '^(PRID=[1-9][0-9]{0,9}|(lang|reg)=[1-9][0-9]?)$' THEN
                RETURN NULL;
            END IF;
            parameter_name := lower(split_part(parameter, '=', 1) COLLATE "C");
            IF parameter_name = ANY(seen_parameters) THEN
                RETURN NULL;
            END IF;
            seen_parameters := array_append(seen_parameters, parameter_name);
        END LOOP;
        IF NOT ('prid' = ANY(seen_parameters)) THEN
            RETURN NULL;
        END IF;
    END IF;

    fragment := parts[4];
    IF fragment IS NOT NULL AND (
        fragment COLLATE "C" !~ '^[A-Za-z][A-Za-z0-9-]{0,47}$'
        OR lower(fragment COLLATE "C") ~ '(^|-)(auth|token|session|secret|sig|signature|key|apikey|password|credential|redirect|return|expires|private)(-|$)'
    ) THEN
        RETURN NULL;
    END IF;

    RETURN 'https://' || hostname || path
        || coalesce('?' || query, '') || coalesce('#' || fragment, '');
END;
$fn$;

CREATE FUNCTION heritej_projection.document_v2(
    body jsonb, metadata jsonb, sections jsonb, is_visual_story boolean, is_editorial boolean
)
RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
AS $fn$
    SELECT CASE WHEN original #> '{metadata,source}' IS NULL THEN original
        WHEN source_url IS NULL THEN original #- '{metadata,source,url}'
        ELSE jsonb_set(original, '{metadata,source,url}', to_jsonb(source_url))
    END
    FROM (SELECT heritej_projection.document_v1(body, metadata, sections, is_visual_story, is_editorial) AS original,
                 heritej_projection.url_v2(metadata #> '{source,url}') AS source_url) AS projection;
$fn$;

REVOKE ALL ON FUNCTION heritej_projection.url_v2(jsonb),
    heritej_projection.document_v2(jsonb,jsonb,jsonb,boolean,boolean)
    FROM PUBLIC, anon, authenticated, service_role;

DO $projection_acl$
BEGIN
    IF EXISTS (
        SELECT FROM pg_catalog.pg_proc f
        CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(f.proacl,pg_catalog.acldefault('f',f.proowner))) a
        WHERE f.pronamespace = 'heritej_projection'::pg_catalog.regnamespace
          AND a.grantee <> f.proowner
    ) THEN
        RAISE EXCEPTION 'Unexpected effective ACL on private projection objects';
    END IF;
END;
$projection_acl$;

-- PostgreSQL 17+ rewrites the stored column and rebuilds affected table indexes.
-- The original public search vector expression still uses the unchanged source label.
ALTER TABLE heritej.content ALTER COLUMN public_document_v1 SET EXPRESSION AS (
    heritej_projection.document_v2(
        body, public_metadata, visual_sections, presentation = 'visual_story', type = 'editorial'
    )
);

COMMIT;
