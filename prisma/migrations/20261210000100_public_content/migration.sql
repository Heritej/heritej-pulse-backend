BEGIN;

-- CreateEnum
CREATE TYPE "heritej"."content_type" AS ENUM ('article', 'news', 'editorial', 'heritage_story');

-- CreateEnum
CREATE TYPE "heritej"."publication_status" AS ENUM ('draft', 'review', 'scheduled', 'published', 'archived', 'unpublished');

-- CreateEnum
CREATE TYPE "heritej"."content_media_role" AS ENUM ('inline', 'gallery');

-- CreateTable
CREATE TABLE "heritej"."content_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "content_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "heritej"."content" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" "heritej"."content_type" NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "summary" VARCHAR(1000) NOT NULL,
    "body" JSONB NOT NULL DEFAULT '[]',
    "author_name" VARCHAR(120),
    "category_id" UUID NOT NULL,
    "cover_media_id" UUID,
    "status" "heritej"."publication_status" NOT NULL DEFAULT 'draft',
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seo_title" VARCHAR(120),
    "seo_description" VARCHAR(320),
    "featured" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "content_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "heritej"."content_media_assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bucket" VARCHAR(63) NOT NULL,
    "object_path" VARCHAR(1024) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "alt_text" VARCHAR(300),
    "caption" VARCHAR(500),
    "credit" VARCHAR(300),
    "width" INTEGER,
    "height" INTEGER,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "heritej"."content_media" (
    "content_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "role" "heritej"."content_media_role" NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "content_media_pkey" PRIMARY KEY ("content_id","role","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "content_categories_slug_key" ON "heritej"."content_categories"("slug");

-- CreateIndex
CREATE INDEX "content_categories_is_active_display_order_slug_idx" ON "heritej"."content_categories"("is_active", "display_order", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "content_slug_key" ON "heritej"."content"("slug");

-- CreateIndex
CREATE INDEX "content_status_published_at_id_idx" ON "heritej"."content"("status", "published_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "content_status_type_published_at_id_idx" ON "heritej"."content"("status", "type", "published_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "content_category_id_status_published_at_id_idx" ON "heritej"."content"("category_id", "status", "published_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "content_status_featured_published_at_id_idx" ON "heritej"."content"("status", "featured", "published_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "content_cover_media_id_idx" ON "heritej"."content"("cover_media_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_media_assets_bucket_object_path_key" ON "heritej"."content_media_assets"("bucket", "object_path");

-- CreateIndex
CREATE INDEX "content_media_media_id_idx" ON "heritej"."content_media"("media_id");

-- AddForeignKey
ALTER TABLE "heritej"."content" ADD CONSTRAINT "content_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "heritej"."content_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heritej"."content" ADD CONSTRAINT "content_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "heritej"."content_media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heritej"."content_media" ADD CONSTRAINT "content_media_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "heritej"."content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heritej"."content_media" ADD CONSTRAINT "content_media_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "heritej"."content_media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Publication rules and a private schema shared with Phase 2.
ALTER TABLE heritej.content ADD CONSTRAINT content_publication_timestamp_check CHECK (
    (status <> 'published' OR published_at IS NOT NULL)
    AND (published_at IS NULL OR isfinite(published_at))
);
ALTER TABLE heritej.content ADD CONSTRAINT content_slug_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND slug NOT IN ('featured', 'latest'));
ALTER TABLE heritej.content_categories ADD CONSTRAINT content_categories_slug_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE heritej.content ADD CONSTRAINT content_body_check CHECK (
    CASE WHEN jsonb_typeof(body) = 'array'
      THEN jsonb_array_length(body) <= 300 AND octet_length(body::text) <= 1048576
      ELSE false END
);
ALTER TABLE heritej.content_media ADD CONSTRAINT content_media_position_check CHECK (position >= 0);
ALTER TABLE heritej.content_media_assets ADD CONSTRAINT content_media_dimensions_check
    CHECK ((width IS NULL OR width > 0) AND (height IS NULL OR height > 0));

-- Index only fields the public response can display. Do not index arbitrary JSON keys,
-- images, captions, or editor-specific blocks. Keep the function and projection aligned.
CREATE FUNCTION heritej.public_content_search(title text, summary text, body jsonb)
RETURNS tsvector
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog
AS $search$
    SELECT to_tsvector('pg_catalog.simple'::regconfig, title || ' ' || summary || ' ' ||
        COALESCE((
            SELECT string_agg(block ->> 'text', ' ' ORDER BY position)
            FROM jsonb_array_elements(body) WITH ORDINALITY AS body_block(block, position)
            WHERE jsonb_typeof(block) = 'object'
                AND block ->> 'type' IN ('paragraph', 'heading', 'quote')
                AND jsonb_typeof(block -> 'text') = 'string'
        ), ''));
$search$;

CREATE INDEX content_public_search_idx ON heritej.content
    USING GIN (heritej.public_content_search(title, summary, body))
    WHERE status = 'published' AND published_at IS NOT NULL;

ALTER TABLE heritej.content ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.content_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.content_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.content_media_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON heritej.content, heritej.content_categories, heritej.content_media,
    heritej.content_media_assets FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION heritej.public_content_search(text, text, jsonb)
    FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
