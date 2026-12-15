# Phase 6A-Fix — Prisma P3005 root cause and local verification

## Finding

**The fix is verified locally against the restored Supabase Auth catalog.** The existing Prisma 7.10.1 CLI returned `P3005` with the original configuration. The revised configuration allowed the same CLI to apply the three existing migration files in order. This phase made no connection to the remote Supabase database.

The installed Schema Engine identifies itself as `d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`. Its PostgreSQL connector enumerates ordinary tables in the configured namespaces plus the connection's default schema. It filters tables whose qualified names are in `tables.external`. With no migration metadata, the persistence initializer checks the remaining tables before creating `_prisma_migrations`. Any remaining table that Prisma considers managed triggers `P3005`. The datasource included `auth` and `heritej`. The original list exempted `auth.users` alone, so 26 other managed Auth tables remained in scope even with an empty `heritej`. The error was reproduced before a history table or app objects were created. [Prisma engine table selection](https://github.com/prisma/prisma-engines/blob/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/schema-engine/connectors/sql-schema-connector/src/flavour/postgres.rs#L361-L399) · [Migration persistence initialization](https://github.com/prisma/prisma-engines/blob/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/schema-engine/connectors/sql-schema-connector/src/sql_migration_persistence.rs#L15-L39)

## Configuration and alternatives

`prisma.config.ts` now lists all **27** reviewed Supabase Auth tables under `tables.external` and all **nine** restored Auth enums under `enums.external`, using fully qualified names. The table list addresses the first-deploy check. The enum list also excludes managed Auth types from schema comparison. The inventory came from the previously verified, scoped Supabase backup. The list is static so a future Auth catalog change can be reviewed explicitly.

The configuration retains `experimental.externalTables`, the `auth.users` shadow primary-key fixture, the existing `DIRECT_URL` setting, and the runtime Prisma schema and relations. Keeping `auth.users` mapped preserves the Prisma relation and the app-owned FK to the managed primary key. Supabase continues to own the managed Auth catalog. [Prisma externally managed tables and relationships](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/externally-managed-tables)

| Approach reviewed                                                          | Result                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Declare reviewed external tables and enums, keeping both mapped namespaces | Selected. This uses the supported Prisma 7 mechanism and passed deployment and drift checks.                                                                                                                            |
| Set the connection schema to `heritej` only                                | Already set for migration metadata. The engine also scans the Prisma schema's configured namespaces, so this cannot exclude other Auth tables.                                                                          |
| Remove `auth` from the shared datasource schema                            | The Auth model explicitly maps to `auth` and participates in the app profile relation. Removing the namespace would require a runtime model change or a separate migration datamodel and additional consistency checks. |
| Change mappings or maintain a second migration schema                      | Would add another schema source and require reviewing how it represents the FK, migration generation, and drift. The existing mappings work with the explicit external catalog.                                         |

## Local reproduction and migration results

Restored the verified backup into disposable stock PostgreSQL 18.1 on loopback with certificate and hostname verification. The restore matched the prior scoped comparison of 37 table counts, 136 constraints and 139 indexes. The same local compatibility projection described in Phase 5B-2 was used for Supabase-specific column options and owner/ACL replay. Before invoking Prisma, the test separately assigned Auth to a local provider role and used a distinct migration login with app schema creation rights and Auth REFERENCES access. Before each fresh deployment, there were 27 Auth tables, an empty `heritej` schema, and no migration history. The local URL was supplied to child processes through their environment. The remote `.env` was excluded from migration tests. [Scoped restore evidence](phase5-backup-restore-verification.md)

| Test                                                                                 | Exit | Observed result                                                                                                |
| ------------------------------------------------------------------------------------ | ---: | -------------------------------------------------------------------------------------------------------------- |
| Original `migrate deploy`                                                            |    1 | Reproduced `P3005`. No app tables or history.                                                                  |
| Fixed `migrate status` before deploy                                                 |    1 | Precisely the three reviewed migrations pending.                                                               |
| Fixed `migrate deploy`                                                               |    0 | Applied `20261209000100_identity_rbac`, `20261210000100_public_content`, then `20261210000200_public_website`. |
| Fixed `migrate status` after deploy                                                  |    0 | Database schema up to date.                                                                                    |
| `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` |    0 | No difference detected.                                                                                        |

All three history rows had matching original SQL checksums, a completion timestamp, one successful step, and no rollback timestamp. The 13 application tables all had RLS enabled. Verification matched **44 named primary-key, foreign-key and check constraints**, **41 valid and ready indexes**, and both public search function signatures. The FK from `heritej.app_profiles.user_id` to `auth.users.id` retained its restrictive actions.

The before/after Auth comparison matched tables, columns and defaults, enum labels, names, owners, ACLs, row counts, indexes, constraints, RLS flags, and existing triggers. PostgreSQL added the two expected internal enforcement triggers on `auth.users` for the app-owned FK. The catalog comparison explicitly accounted for these triggers separately.

## Compatibility checks and changed files

- `prisma.config.ts` adds the reviewed external catalog. New config SHA-256 `942ee75eaa5954d767e7424e84e941075ecf85124bdba6e2ffe18f5a6387d19b`.
- `test/postgres/fixtures.sql` adds a second managed Auth table and an Auth enum to the minimal local regression fixture so future fresh deploys exercise external catalog handling.
- `docs/migration-runbook.md` records the P3005 preflight and stop condition, and this document records the experiment. The runtime schema, reviewed migration files, provisioning scripts, application code and frontend were unchanged. The encrypted backup was preserved.
- Node.js 24.15.0 verification passed Prisma generation and validation, NestJS build, TypeScript, ESLint and the complete backend suite (**46 unit, 73 HTTP integration, 16 PostgreSQL tests**). Coverage includes JWT validation, staff authorization, adapter access, public content, events, and homepage. The compiled production-mode smoke test exercised verified loopback PostgreSQL TLS and checked readiness and all 13 public reads.
- The official Vercel NestJS builder produced a clean local 1,811-file function artifact. It included the Supabase Root 2021 CA, and the packaged adapter loaded that certificate with strict verification enabled. The function file list excluded dotenv, environment files, and the Prisma migration config. No upload occurred.

The PostgreSQL suite emitted an existing node-postgres concurrent-query deprecation warning. A first local test process exited with a Windows process failure. A fresh fixture rerun passed the suite and the compiled smoke test.

## Recommendation and approval boundary

**Ready to request separate approval for a remote retry.** The hosted target is PostgreSQL 17.12 and the local restored verification used PostgreSQL 18.1. The explicit declarations cover the captured Auth catalog. Before any retry, compare the actual Auth tables and enums against the configuration, reconfirm strict session-pooler TLS, check capacity and locks, verify the recovery evidence, and recheck the original migration and revised config hashes. Stop if the target or reviewed migration scope has changed. Use the approved Prisma status/deploy/status/diff sequence after renewed authorization. Hosted runtime provisioning, Auth/admin activity, frontend integration, and Vercel deployment remain separate. [Phase 6A execution plan](phase6a-migration-execution-plan.md)
