# Phase 6A controlled Supabase development migration

## Decision and authorization

**Conditional GO for the three reviewed development migrations. Execution is NO-GO until the dashboard confirms disk headroom and the user grants explicit approval.** The current review authorizes read-only inspection. Role provisioning, administrator bootstrap, content seeding, frontend work, and Vercel deployment each remain outside this approval.

## Final target preflight

Read-only repeatable-read snapshot taken on **10 December 2026 at 12:25:05 IST**. The configured HTTPS origin and project-qualified operator login matched **heritej-pulse-dev**, reference **bwzxffzzvjlncuxutffy**. The Mumbai Supavisor session pooler, `aws-1-ap-south-1.pooler.supabase.com:5432`, authenticated to database `postgres` as the `postgres` migration operator on PostgreSQL **17.12**. The pooler certificate and hostname verified under TLS 1.3 with the pinned Supabase Root 2021 CA. The installed Prisma 7 Schema Engine separately passed `BEGIN READ ONLY; SELECT 1; ROLLBACK;` on the same strictly verified target. The phase used the session pooler for operator work. Direct IPv6 was unreachable during Phase 5B-2.

| Check                  | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application state      | `heritej` exists and remains empty. The catalog found no relations, types, functions, constraints, or extensions in the application schema. `public` also has no tables. No `_prisma_migrations` relation was found in the inspected schemas. No content table exists, so an `archive` slug cannot collide.                                                                                                                                                                |
| Managed schemas        | Auth 27 tables, Storage 10, Realtime 3, Vault 1. Other non-system schemas present are `extensions`, `graphql`, `graphql_public` and `pgbouncer`. Names, owners and relation inventory match Phase 5B-2.                                                                                                                                                                                                                                                                    |
| Extensions             | `pg_stat_statements` 1.11, `pgcrypto` 1.3 and `uuid-ossp` 1.1 in `extensions`; `plpgsql` 1.0 in `pg_catalog`; `supabase_vault` 0.3.2 in `vault`. The chain creates no extension and uses PostgreSQL's built-in UUID generation.                                                                                                                                                                                                                                            |
| Migration privileges   | The operator has database CREATE and CREATE on `heritej`, plus Auth USAGE and REFERENCES on `auth.users.id`. A valid single-column UUID primary key backs the FK target. The operator is not a superuser and can bypass RLS. Browser roles and `authenticator` have neither USAGE nor CREATE on `heritej`.                                                                                                                                                                 |
| Capacity and activity  | Database size **11,130,547 bytes**. Five other client backends for this database were idle, and six client backends were visible server-wide including this inspection. `max_connections=60` with three superuser-reserved slots. Zero waiting database locks or prepared transactions. Server default transaction mode was writable, the server was not in recovery, and inspection transactions were explicitly read-only.                                               |
| Disk and pool headroom | **UNKNOWN.** Size in PostgreSQL does not reveal free disk, retained WAL, or plan limits. Before approving execution, check the project's **Observability → Database → Disk usage** and **Database size** views and confirm the database has write capacity and enough disk for migration WAL and indexes. Check pooler client capacity and rerun the activity/lock checks in the chosen window. The SQL counts cover a point in time and omit clients queued at Supavisor. |

Provider references for the capacity check and session-pooler boundary. [Supabase database reports](https://supabase.com/docs/guides/observability/reports) · [Database and disk limits](https://supabase.com/docs/guides/platform/database-size) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

## Reviewed file integrity

The three SQL hashes match the Phase 5B-2 record byte for byte, and the migrations directory contains the three expected migration directories and its lock file. The Prisma schema matches the independently staged Phase 5B-1 copy, SHA-256 `bc4ec7eba8837daa8466680fe7fa7b80263d0d33eacf4afea0ed5e13352a363d`. Prisma 7 validation passed. Each of the three provisioning scripts matched the previously captured Phase 5A reviewed contents after normalizing line endings. Phase 5B-2 did not edit the scripts. No difference was found in the reviewed inputs.

| Order | Migration name                  | SHA-256                                                            |
| ----- | ------------------------------- | ------------------------------------------------------------------ |
| 1     | `20261209000100_identity_rbac`  | `da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba` |
| 2     | `20261210000100_public_content` | `7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7` |
| 3     | `20261210000200_public_website` | `3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6` |

Reviewed provisioning script hashes are `fe97995595279ec66aa4d95bfa0f52998a7490b14dcf7ea699767d32e94779af` for `configure-runtime-role.sql`, `5a93cd567d77409b4ec2abfd2263a8bac51fb04080156434b63209183c985851` for `configure-content-runtime-role.sql`, and `7cb605c29ace8e697171bd6df93568a144181f5fd0e4e17ffa5b9d815df2b3d2` for `configure-public-website-runtime-role.sql`. Recheck all approved inputs immediately before execution. If any file differs, stop until the change is reviewed.

## Recovery and cleanup

Backup folder: `%LOCALAPPDATA%\HeriTejPulseBackups\supabase-dev-2026-12-10-61cb837e`. `heritej-pulse-dev-scoped.dump.dpapi` is 305,542 bytes, encrypted SHA-256 `f4c1b977141d42ae1d7ca636187bf5a94b4599c936e11206bef233e00bbb6a79`. CurrentUser DPAPI decryption succeeded in memory under the intended Windows account, recovered PostgreSQL custom-format header `PGDMP`, and reproduced the 305,313-byte archive SHA-256 `9dd82d84b10d3d779ee7ee6150b2f91ad414f59765f3e6ef989b9e39e82c360d`. No new plaintext file was created. The prior official 18.1 tooling recorded 438 archive entries and zero dump warnings.

The prior scoped restore matched 37 table counts, 136 constraints, 139 indexes, 83 routines and the expected extensions. A restored clone accepted the three migrations and produced 13 RLS-enabled tables. Today the five backed-up schemas match the archived catalog inventory and all 37 table counts. The comparison detects differences in the recorded inventory and counts. It did not compare every row byte for byte. Recheck before execution and refresh the backup if the compared state changes or new data is known to have arrived. The snapshot was taken at 06:35:08 IST on 10 December 2026.

The archive covers `auth`, `extensions`, `heritej`, `public` and `storage`. The original archive remains intact. The stock PostgreSQL 18.1 recovery projection omitted 366 unsupported `pg_attver` column options and source owner/ACL replay, and supplied the matching extension baseline. Hosted settings, role credentials, Storage binaries, excluded namespaces, and recovery onto another Windows account or onto hosted PostgreSQL 17 remain outside the verified recovery scope. Supabase Free requires a manual recovery path. [Phase 5B-2 backup evidence](phase5-backup-restore-verification.md) · [Supabase backup policy](https://supabase.com/docs/guides/platform/backups)

Sensitive leftovers verified outside both repositories under the backup folder above:

| Exact child path                                | Current state                                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `restore-roundtrip.dump`                        | Plaintext logical archive, 305,313 bytes.                                                        |
| `disposable-restore` and `disposable-restore-2` | Stopped disposable clusters from failed trials. Treat their data and temporary SQL as sensitive. |
| `disposable-restore-3`                          | Stopped disposable cluster containing the scoped restore and migration rehearsal clone.          |
| `connection.pgpass`                             | Absent after Phase 5B-2.                                                                         |

Folder ACLs and the listed file and directory ACLs allow only the current Windows account. No disposable cluster had a `data/postmaster.pid`. Prior automated removal was blocked by Windows execution policy. For separately authorized cleanup, open the exact backup folder, verify the four child paths are ordinary files/directories in that folder, and confirm each database is stopped. Remove only the plaintext dump and the three disposable directories. Keep the encrypted archive, checksums, table of contents, and evidence files. A user with access to the folder can perform this cleanup locally if the execution policy still blocks automation. This review deleted nothing.

## Proposed execution procedure after explicit approval

Working directory: `C:\Users\ntkr3\Downloads\heritej-pulse\heritej-pulse-backend`. Use Node.js 24.15.0 or a compatible installed patch and the locked Prisma CLI 7.10.1. Run the same identity/TLS probe, check the project reference and approved file hashes, inspect target disk/connection headroom, and reconfirm the scoped recovery evidence. Verify `DIRECT_URL` comes from that backend's local `.env`, targets the proved Mumbai session pooler on 5432, keeps the previously verified CA settings and uses `schema=heritej`. Prisma loads its operator URL in `prisma.config.ts`. Clear any inherited `DIRECT_URL` override and custom dotenv or Prisma debug settings before starting. Keep `DATABASE_URL` for the later runtime process.

Run each command separately and check its output and exit status before moving to the next. The commands shown here have not been executed as part of this review.

```powershell
Set-Location -LiteralPath 'C:\Users\ntkr3\Downloads\heritej-pulse\heritej-pulse-backend'
Remove-Item Env:DIRECT_URL,Env:DOTENV_CONFIG_PATH,Env:DOTENV_CONFIG_OVERRIDE,Env:DEBUG -ErrorAction SilentlyContinue

node node_modules/prisma/build/index.js migrate status
node node_modules/prisma/build/index.js migrate deploy
node node_modules/prisma/build/index.js migrate status
node node_modules/prisma/build/index.js migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

Before deploy, `migrate status` can exit 1 because the three approved migrations are pending and no history exists. Continue only if the sanitized output reports precisely the expected pending state. An authentication, connection, drift/history, or other unexpected status is a stop. Require deploy exit 0 before running the post-deploy commands. Require status exit 0, and require diff exit 0. Diff exit 2 indicates drift and stops the rollout. This diff uses the configured datasource and checked-in schema without a shadow database. Inspect RLS, ACLs and other SQL-only objects separately. [Prisma CLI reference](https://www.prisma.io/docs/orm/reference/prisma-cli-reference)

For each command use a local runner that captures stdout, stderr, start/end time and exit code without echoing raw child output. Read credentials from the backend `.env` in memory and scrub both connection variables, decoded and URL-encoded password forms, and any database URL with user info before writing a complete redacted per-command transcript to the protected operator evidence directory. If safe redaction cannot be established, stop before invoking deploy. Never pass the URL or password as an argument. Keep raw output out of terminal, files, chat, and deployment artifacts. Review errors before posting any summary.

Prisma should apply the three SQL files in table order and record exactly those names/checksums in `heritej._prisma_migrations`. Each history row should have non-null `finished_at`, null `rolled_back_at` and a successful step count. The app schema should contain 13 application tables with RLS enabled, apart from Prisma's separate metadata table. The only application seed from the chain is the four role definitions. Expect zero app profiles, grants, content and events before separately authorized provisioning or import.

### Failure handling

Each file has its own transaction. Earlier files may have committed when a later file fails. On any error or interrupted run, halt the sequence. Save the redacted transcript and inspect Prisma status, per-file history and the real catalog through read-only SQL. Confirm the failing file's effects and distinguish a recorded failure from a disconnected client with a successful commit. Do not rerun automatically, add a manual history row, mark a failed migration applied, use `db push`, use `migrate dev` on Supabase, or reset. An approved `migrate resolve --rolled-back` is appropriate only after confirming the relevant change rolled back and agreeing on a retry. Prefer an approved forward fix after committed DDL. Recovery begins with an isolated restore, and replacement of hosted data requires its own approval. [Existing migration runbook](migration-runbook.md)

## Read-only checks after migration approval and execution

Run against the proved migration endpoint. Use a read-only transaction and stop at the first missing or unexpected object. Compare the complete output with the reviewed SQL and the local migration rehearsal, including indexes, default expressions and SQL-only features. The table check below must return 13 rows with RLS true and no extra application table.

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;

SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count
FROM heritej._prisma_migrations
ORDER BY started_at;

SELECT c.relname AS application_table, c.relrowsecurity AS rls,
       pg_get_userbyid(c.relowner) AS owner
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'heritej' AND c.relkind IN ('r','p')
  AND c.relname <> '_prisma_migrations'
ORDER BY c.relname;

SELECT c.relname AS table_name, k.conname, k.contype, k.convalidated,
       pg_get_constraintdef(k.oid) AS definition
FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'heritej' AND c.relname <> '_prisma_migrations'
ORDER BY 1, 2;

SELECT t.relname AS table_name, i.relname AS index_name, x.indisvalid,
       x.indisready, pg_get_indexdef(i.oid) AS definition
FROM pg_index x JOIN pg_class t ON t.oid = x.indrelid
JOIN pg_class i ON i.oid = x.indexrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'heritej' AND t.relname <> '_prisma_migrations'
ORDER BY 1, 2;

SELECT a.attname, a.attgenerated, pg_get_expr(d.adbin, d.adrelid) AS expression
FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE a.attrelid = 'heritej.content'::regclass AND a.attname = 'search_vector';

SELECT p.oid::regprocedure AS function, p.prosecdef AS security_definer,
       p.provolatile AS volatility, p.proconfig AS settings
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'heritej'
ORDER BY 1;

SELECT c.relname, t.tgname, pg_get_triggerdef(t.oid)
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'heritej' AND NOT t.tgisinternal
ORDER BY 1, 2;

SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'heritej'
ORDER BY tablename, policyname;

SELECT r.rolname, r.rolsuper, r.rolbypassrls, r.rolcreaterole, r.rolcreatedb,
       has_schema_privilege(r.oid, 'heritej', 'USAGE') AS schema_usage,
       has_schema_privilege(r.oid, 'heritej', 'CREATE') AS schema_create,
       count(*) FILTER (WHERE has_table_privilege(r.oid, c.oid, 'SELECT')
                          OR has_any_column_privilege(r.oid, c.oid, 'SELECT')) AS readable_tables,
       count(*) FILTER (WHERE has_table_privilege(r.oid, c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
                          OR has_any_column_privilege(r.oid, c.oid, 'INSERT,UPDATE')) AS writable_tables
FROM pg_roles r CROSS JOIN pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE r.rolname IN ('postgres','anon','authenticated','service_role','authenticator')
  AND n.nspname = 'heritej' AND c.relkind IN ('r','p')
GROUP BY r.oid, r.rolname, r.rolsuper, r.rolbypassrls, r.rolcreaterole, r.rolcreatedb
ORDER BY 1;

SELECT code FROM heritej.roles ORDER BY code;
SELECT count(*) AS app_profiles FROM heritej.app_profiles;
SELECT count(*) AS role_grants FROM heritej.role_grants;
SELECT count(*) AS content FROM heritej.content;
SELECT count(*) AS events FROM heritej.events;

ROLLBACK;
```

Expected tables are `app_profiles`, `roles`, `role_grants`, `audit_entries`, `content_categories`, `content`, `content_media_assets`, `content_media`, `content_category_links`, `events`, `event_sessions`, `event_media`, and `content_event_links`. Verify each primary key and its foreign keys, unique indexes for slugs and asset paths, the active-role partial unique index, publication and event interval checks, the generated search vector and GIN index, and both invoker-rights `public_content_search` function signatures. The migrations declare no application trigger. An internal FK trigger on managed `auth.users` is expected as a consequence of the new restrictive FK. Investigate any other managed catalog difference. Before runtime provisioning, expect no runtime RLS policies and confirm that browser roles lack schema/table access, including migration metadata. The operator's access is expected for migration operations only.

Repeat the baseline catalog comparison for managed schemas, excluding `heritej` from that comparison. Check Auth schema and FK dependencies and compare account counts without printing identity rows. When an existing verified Auth session is available and its use is authorized, verify the project issuer and public JWKS plus the existing account's read-only Auth flow to confirm the service still works. These checks cannot establish a live signed-in flow without a pre-existing session. No new users, profiles, or grants should be created for verification.

## Dedicated runtime login and API validation

Runtime provisioning is a separate approval. The current port-6543 configuration still resolves to the operator `postgres` role, which can bypass RLS. Keep it out of the application runtime. Review a dedicated login with no ownership, inherited role memberships, CREATE, superuser or BYPASSRLS privileges. Keep schema access scoped and keep the credential in the approved secret store. Confirm that this project and its configured pooler accept the exact project-qualified database login through port 6543 with `verify-full`. Test using that actual credential, then verify its effective memberships and table-, column- and function-level privileges and confirm browser-role denial.

The existing provisioning scripts assume one runtime login. `configure-runtime-role.sql` grants Phase 2 profile changes, role grant/withdrawal writes and audit inserts. The two content scripts check for prior runtime policies and add SELECT-only grants to nine public-data tables. Using all three for the anonymous content process would also give that process the Phase 2 identity write privileges. For a public-only login, separately review a provisioning path whose policies grant only the public tables and required dependencies, and prove it has no identity table privileges. Keep Phase 2 private operations on a separately scoped credential or service and review NestJS dependency wiring before enabling both capabilities in one deployment. The existing single Prisma provider does not split those credentials. This is a deployment/provisioning decision that does not require changing the three migration files. Inspect effective ACLs after grants and fix any excess with separately approved changes.

After provisioning, test `GET /api/v1/health/live` and `GET /api/v1/health/ready`. The requested `GET /api/v1/health` has no route and should return 404. Readiness tests connectivity only. Exercise these anonymous routes with the intended runtime login and verify status, `no-store`, DTOs, arrays/nulls, error envelope and date/paging validation:

| Group                | Requests relative to `/api/v1`                                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content              | `/content`, `/content/featured`, `/content/latest`, `/content/archive?type=news&month=2026-12`, `/search?q=heritage`                                                                     |
| Taxonomy             | `/categories` and `/categories/:slug/content` when an approved category exists                                                                                                           |
| Events               | `/events`, `/events/metadata`, `/events/calendar?month=2026-12`                                                                                                                          |
| Home                 | `/home`                                                                                                                                                                                  |
| Details and security | `/content/:slug` and `/events/:slug` with existing approved published items, if present. Verify unknown slugs return 404, and unauthorized staff routes return 401 or 403 as applicable. |

Validate list, detail, search, archive and calendar eligibility against existing data. Database policies constrain what the restricted login can read. NestJS independently enforces publication, category and media allowlists and constructs response DTOs. An owner or BYPASSRLS login does not exercise database enforcement. Zero published items and empty collections are expected until approved data is available. Do not create seeds or administrators for the test. If negative visibility fixtures do not exist in this target, carry forward the recorded disposable PostgreSQL coverage and mark the hosted behavior unexercised.

Local Vercel artifact and CA verification remains documented. Preview or deployment, environment-variable configuration, artifact upload and frontend work require separate approval. [Deployment checklist](phase5-deployment-checklist.md) · [Security review](phase5-security-review.md)

## Explicit approval checkpoint

**Current decision is NO-GO for execution.** Confirm project disk/write headroom in the Supabase dashboard or obtain provider confirmation. Recheck target state, backup freshness, active work and hashes immediately before any approved run. Once those gates pass, request explicit authorization to apply only `20261209000100_identity_rbac`, `20261210000100_public_content` and `20261210000200_public_website` to **heritej-pulse-dev** (`bwzxffzzvjlncuxutffy`), Mumbai, in that order. Approval to review this plan grants no permission to execute it. Runtime-role changes and hosting remain separately gated.
