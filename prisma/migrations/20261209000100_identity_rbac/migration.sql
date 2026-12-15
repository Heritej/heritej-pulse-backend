BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "heritej";

-- CreateTable
CREATE TABLE "heritej"."app_profiles" (
    "user_id" UUID NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "heritej"."roles" (
    "code" VARCHAR(32) NOT NULL,
    "display_name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(255) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "heritej"."role_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "role_code" VARCHAR(32) NOT NULL,
    "granted_by" UUID,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "role_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "heritej"."audit_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "action" VARCHAR(64) NOT NULL,
    "resource_type" VARCHAR(32) NOT NULL,
    "resource_id" UUID NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "request_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "audit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "role_grants_role_code_revoked_at_user_id_idx" ON "heritej"."role_grants"("role_code", "revoked_at", "user_id");

-- CreateIndex
CREATE INDEX "role_grants_user_id_granted_at_idx" ON "heritej"."role_grants"("user_id", "granted_at");

-- CreateIndex
CREATE INDEX "role_grants_granted_by_idx" ON "heritej"."role_grants"("granted_by");

-- CreateIndex
CREATE UNIQUE INDEX "role_grants_one_active_key" ON "heritej"."role_grants"("user_id", "role_code") WHERE ("revoked_at" IS NULL);

-- CreateIndex
CREATE INDEX "audit_entries_created_at_id_idx" ON "heritej"."audit_entries"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "audit_entries_actor_user_id_idx" ON "heritej"."audit_entries"("actor_user_id");

-- CreateIndex
CREATE INDEX "audit_entries_resource_type_resource_id_created_at_idx" ON "heritej"."audit_entries"("resource_type", "resource_id", "created_at");

-- AddForeignKey
ALTER TABLE "heritej"."role_grants" ADD CONSTRAINT "role_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "heritej"."app_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heritej"."role_grants" ADD CONSTRAINT "role_grants_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "heritej"."app_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heritej"."role_grants" ADD CONSTRAINT "role_grants_role_code_fkey" FOREIGN KEY ("role_code") REFERENCES "heritej"."roles"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "heritej"."audit_entries" ADD CONSTRAINT "audit_entries_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "heritej"."app_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep the Supabase-managed Auth schema outside Prisma ownership. This FK
-- prevents orphaned profiles and blocks Auth hard-deletion before explicit offboarding.
ALTER TABLE heritej.app_profiles ADD CONSTRAINT app_profiles_auth_users_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE heritej.app_profiles ADD CONSTRAINT app_profiles_display_name_check
    CHECK (btrim(display_name) <> '' AND display_name !~ '[[:cntrl:]]');

ALTER TABLE heritej.role_grants ADD CONSTRAINT role_grants_revocation_order_check
    CHECK (revoked_at IS NULL OR revoked_at >= granted_at);

INSERT INTO heritej.roles (code, display_name, description) VALUES
    ('admin', 'Administrator', 'Manages application profiles, role grants, and audit access.'),
    ('editor', 'Editor', 'Editorial review role reserved for future workflows.'),
    ('writer', 'Writer', 'Article drafting role reserved for future workflows.'),
    ('publisher', 'Publisher', 'Publication role reserved for future workflows.');

REVOKE ALL ON SCHEMA heritej FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA heritej FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE heritej.app_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.role_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE heritej.audit_entries ENABLE ROW LEVEL SECURITY;

COMMIT;
