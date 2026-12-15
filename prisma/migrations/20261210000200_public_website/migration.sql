BEGIN;
SET LOCAL search_path = heritej, pg_catalog;

ALTER TYPE heritej.content_media_role ADD VALUE 'card';

-- CreateEnum
CREATE TYPE "content_presentation" AS ENUM ('article', 'visual_story');

-- CreateEnum
CREATE TYPE "event_lifecycle" AS ENUM ('confirmed', 'cancelled', 'postponed');

-- CreateEnum
CREATE TYPE "event_access" AS ENUM ('free', 'paid', 'unknown');

-- CreateEnum
CREATE TYPE "event_mode" AS ENUM ('in_person', 'online', 'hybrid');

-- CreateEnum
CREATE TYPE "event_session_kind" AS ENUM ('timed', 'all_day');

-- AlterTable
ALTER TABLE "content" ADD COLUMN     "presentation" "content_presentation" NOT NULL DEFAULT 'article',
ADD COLUMN     "public_metadata" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "read_time_minutes" INTEGER,
ADD COLUMN     "region_slug" VARCHAR(120),
ADD COLUMN     "subtitle" VARCHAR(240),
ADD COLUMN     "visual_sections" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "content_category_links" (
    "content_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "content_category_links_pkey" PRIMARY KEY ("content_id","category_id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR(120) NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "summary" VARCHAR(1000) NOT NULL,
    "public_details" JSONB NOT NULL DEFAULT '[]',
    "category_id" UUID NOT NULL,
    "cover_media_id" UUID,
    "status" "publication_status" NOT NULL DEFAULT 'draft',
    "published_at" TIMESTAMPTZ(3),
    "restricted" BOOLEAN NOT NULL DEFAULT false,
    "lifecycle" "event_lifecycle" NOT NULL DEFAULT 'confirmed',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "access" "event_access" NOT NULL DEFAULT 'unknown',
    "mode" "event_mode" NOT NULL,
    "venue_name" VARCHAR(240),
    "state_slug" VARCHAR(120),
    "state_name" VARCHAR(120),
    "city_slug" VARCHAR(120),
    "city_name" VARCHAR(120),
    "public_address" VARCHAR(500),
    "map_url" VARCHAR(1024),
    "organizer_name" VARCHAR(160),
    "organizer_website" VARCHAR(1024),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_id" UUID NOT NULL,
    "title" VARCHAR(160),
    "kind" "event_session_kind" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "time_zone" VARCHAR(64) NOT NULL,

    CONSTRAINT "event_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_media" (
    "event_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "event_media_pkey" PRIMARY KEY ("event_id","position")
);

-- CreateTable
CREATE TABLE "content_event_links" (
    "content_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "content_event_links_pkey" PRIMARY KEY ("content_id","event_id")
);

-- CreateIndex
CREATE INDEX "content_category_links_category_id_content_id_idx" ON "content_category_links"("category_id", "content_id");

-- CreateIndex
CREATE UNIQUE INDEX "events_slug_key" ON "events"("slug");

-- CreateIndex
CREATE INDEX "events_status_published_at_id_idx" ON "events"("status", "published_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "events_category_id_status_idx" ON "events"("category_id", "status");

-- CreateIndex
CREATE INDEX "events_state_slug_city_slug_status_idx" ON "events"("state_slug", "city_slug", "status");

-- CreateIndex
CREATE INDEX "events_cover_media_id_idx" ON "events"("cover_media_id");

-- CreateIndex
CREATE INDEX "event_sessions_event_id_starts_at_id_idx" ON "event_sessions"("event_id", "starts_at", "id");

-- CreateIndex
CREATE INDEX "event_sessions_starts_at_idx" ON "event_sessions"("starts_at");

-- CreateIndex
CREATE INDEX "event_media_media_id_idx" ON "event_media"("media_id");

-- CreateIndex
CREATE INDEX "content_event_links_event_id_position_content_id_idx" ON "content_event_links"("event_id", "position", "content_id");

-- AddForeignKey
ALTER TABLE "content_category_links" ADD CONSTRAINT "content_category_links_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_category_links" ADD CONSTRAINT "content_category_links_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "content_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "content_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "content_media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_sessions" ADD CONSTRAINT "event_sessions_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_media" ADD CONSTRAINT "event_media_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_media" ADD CONSTRAINT "event_media_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "content_media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_event_links" ADD CONSTRAINT "content_event_links_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_event_links" ADD CONSTRAINT "content_event_links_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE heritej.content DROP CONSTRAINT content_slug_check;
ALTER TABLE heritej.content ADD CONSTRAINT content_slug_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND slug NOT IN ('featured','latest','archive'));
ALTER TABLE heritej.content ADD CONSTRAINT content_public_presentation_check CHECK (
    (presentation <> 'visual_story' OR type = 'heritage_story')
    AND (read_time_minutes IS NULL OR read_time_minutes BETWEEN 1 AND 600)
    AND (region_slug IS NULL OR region_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
    AND jsonb_typeof(public_metadata) = 'object'
    AND octet_length(public_metadata::text) <= 32768
    AND CASE WHEN jsonb_typeof(visual_sections) = 'array'
      THEN jsonb_array_length(visual_sections) <= 60 AND octet_length(visual_sections::text) <= 262144
      ELSE false END
);
ALTER TABLE heritej.events ADD CONSTRAINT events_public_fields_check CHECK (
    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND slug NOT IN ('metadata','calendar')
    AND (status <> 'published' OR published_at IS NOT NULL)
    AND (published_at IS NULL OR isfinite(published_at))
    AND (state_slug IS NULL) = (state_name IS NULL)
    AND (city_slug IS NULL) = (city_name IS NULL)
    AND (state_slug IS NULL OR state_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
    AND (city_slug IS NULL OR (state_slug IS NOT NULL AND city_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'))
    AND CASE WHEN jsonb_typeof(public_details) = 'array'
      THEN jsonb_array_length(public_details) <= 80 AND octet_length(public_details::text) <= 131072
      ELSE false END
);
ALTER TABLE heritej.event_sessions ADD CONSTRAINT event_sessions_interval_check CHECK (
    time_zone IN ('Asia/Kolkata','UTC')
    AND starts_at >= '1969-12-31T18:30:00Z'::timestamptz
    AND starts_at < '2201-01-01T00:00:00Z'::timestamptz
    AND (ends_at IS NULL OR (ends_at > starts_at AND ends_at < '2201-01-01T00:00:00Z'::timestamptz))
    AND (kind <> 'all_day' OR (ends_at IS NOT NULL
        AND (starts_at AT TIME ZONE time_zone)::time = TIME '00:00'
        AND (ends_at AT TIME ZONE time_zone)::time = TIME '00:00'))
);
ALTER TABLE heritej.event_media ADD CONSTRAINT event_media_position_check CHECK (position >= 0);
ALTER TABLE heritej.content_event_links ADD CONSTRAINT content_event_links_position_check CHECK (position >= 0);

CREATE FUNCTION heritej.public_content_search(title text, summary text, body jsonb, subtitle text, byline text, metadata jsonb)
RETURNS tsvector
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog
AS $search$
    SELECT heritej.public_content_search(title, summary, body) ||
        to_tsvector('pg_catalog.simple'::regconfig,
            coalesce(subtitle, '') || ' ' || coalesce(byline, '') || ' ' || coalesce(CASE WHEN jsonb_typeof(metadata #> '{source,label}') = 'string'
              THEN left(metadata #>> '{source,label}', 160) END, ''));
$search$;

-- Keep the search calculation out of the public read path. Under RLS the
-- text-search comparison is not leakproof and cannot always use the GIN index.
ALTER TABLE heritej.content ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
    heritej.public_content_search(title, summary, body, subtitle, author_name, public_metadata)
) STORED;
DROP INDEX heritej.content_public_search_idx;
CREATE INDEX content_public_search_idx ON heritej.content
    USING GIN (search_vector)
    WHERE status = 'published' AND published_at IS NOT NULL;

ALTER TABLE heritej.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.event_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.event_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.content_category_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.content_event_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON heritej.events, heritej.event_sessions, heritej.event_media,
    heritej.content_category_links, heritej.content_event_links FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION heritej.public_content_search(text,text,jsonb,text,text,jsonb)
    FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
