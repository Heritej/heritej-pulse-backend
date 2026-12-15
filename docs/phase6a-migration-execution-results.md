# Phase 6A migration execution results

## Successful retry on 14 December 2026

**SUCCESS.** The three approved migrations were applied in order to **heritej-pulse-dev** and verified. The single deployment command ran from **16:06:19 to 16:06:21 IST** using Node.js **24.15.0**, locked Prisma **7.10.1** and the reviewed P3005 fix.

### Refreshed preflight

| Check | Evidence |
| --- | --- |
| Identity and TLS | Project reference `bwzxffzzvjlncuxutffy`, Mumbai session pooler on port 5432, database `postgres`, PostgreSQL **17.12**, session and effective role `postgres`. Strict certificate-chain and hostname verification passed using the pinned Supabase Root 2021 CA with TLS 1.3. The wrapper verified `DIRECT_URL` points at this migration endpoint with `schema=heritej` and cleared inherited connection and debug settings from the Prisma subprocess environment. |
| Dashboard | The project owner supplied screenshot observations for **15:04–16:04 IST on 14 December**. Provisioned disk was **2 GB**, database size **0.02 GB**, and the disk tooltip showed **288.89 MB / 14.6%** at about **15:19 IST**. Connections were about six with a later increase. Memory was **337.53 MB** and CPU **13.67%**. The owner saw no disk-capacity or read-only warning. The scheduled maintenance notice was for **15 December, 19:45–20:45 IST**. These observations support disk headroom for the migration window. Exact host free bytes were unmeasured. [Supabase database and disk size](https://supabase.com/docs/guides/platform/database-size) |
| Live SQL at 16:05:27 IST | The database was **11,138,739 bytes**, with **100,663,663 WAL bytes** in the separate read-only probe. There were seven server client backends including the probe, six other idle target clients, zero waiting database locks and zero prepared transactions. Default read-only mode was off and the server was out of recovery. All inspection transactions were read-only. |
| Empty target and dependencies | The `heritej` schema existed with no relations, types, routines, constraints or extensions. No Prisma history or slug collision was present. The operator had database CREATE, schema CREATE, Auth USAGE and REFERENCES on the valid UUID primary key `auth.users.id`. |
| Auth external declarations | All **27** live Auth tables and **nine** enums matched the reviewed fully qualified declarations. The approved migrations depend on `auth.users.id` through an app-owned foreign key. A read-only fingerprint of the managed catalog was captured immediately before the execution sequence. |
| Recovery | The encrypted archive and the recovered 305,313-byte `PGDMP` both matched the two SHA-256 hashes recorded below. CurrentUser DPAPI revalidated the archive in memory under the intended Windows account. The archived scoped restore evidence passed. The backed-up catalog and all **37** table counts matched the refreshed database inventory. The comparison covered catalog and counts. The scoped restore excludes hosted settings, role credentials and Storage binaries. [Scoped restore verification](phase5-backup-restore-verification.md) |

### Reviewed integrity

The wrapper verified exactly the three approved migration directories and the PostgreSQL migration lock file. The migration SQL, fixed config and runtime schema matched the reviewed SHA-256 values.

| File | SHA-256 |
| --- | --- |
| `20261209000100_identity_rbac/migration.sql` | `da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba` |
| `20261210000100_public_content/migration.sql` | `7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7` |
| `20261210000200_public_website/migration.sql` | `3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6` |
| `prisma.config.ts` | `942ee75eaa5954d767e7424e84e941075ecf85124bdba6e2ffe18f5a6387d19b` |
| `prisma/schema.prisma` | `bc4ec7eba8837daa8466680fe7fa7b80263d0d33eacf4afea0ed5e13352a363d` |

Encrypted archive SHA-256 was `f4c1b977141d42ae1d7ca636187bf5a94b4599c936e11206bef233e00bbb6a79`. The in-memory archive SHA-256 was `9dd82d84b10d3d779ee7ee6150b2f91ad414f59765f3e6ef989b9e39e82c360d`.

### Command results

The wrapper captured Prisma output, redacted credentials and wrote each receipt to the account-restricted evidence folder.

| Command | Time (IST) | Prisma exit | Result |
| --- | --- | ---: | --- |
| `migrate status` | 16:05:58–16:06:13 | 1 | Expected initial state. Exactly the three approved migrations were pending. |
| `migrate deploy` | 16:06:19–16:06:21 | 0 | Applied all three in order in one invocation. |
| `migrate status` | 16:06:25–16:06:27 | 0 | Database schema up to date. |
| `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | 16:06:30–16:06:32 | 0 | No Prisma schema drift detected. |

### Post-migration read-only verification

Exactly three rows were present in `heritej._prisma_migrations`. Each checksum matched the reviewed SQL, each row recorded one applied step, and all rollback timestamps were NULL. There were zero failed or unexpected entries.

| Migration | Finished (IST) |
| --- | --- |
| `20261209000100_identity_rbac` | 16:06:21.095 |
| `20261210000100_public_content` | 16:06:21.329 |
| `20261210000200_public_website` | 16:06:21.690 |

- **Tables and RLS.** All 13 application tables were owned by `postgres` and had RLS enabled. The inventory was `app_profiles`, `audit_entries`, `content`, `content_categories`, `content_category_links`, `content_event_links`, `content_media`, `content_media_assets`, `event_media`, `event_sessions`, `events`, `role_grants` and `roles`. Prisma history was counted separately. No app RLS policies or custom app triggers existed.
- **Constraints and indexes.** All **44** reviewed named constraints were validated, including 13 primary keys, 18 foreign keys and 13 checks. The inventory included the publication, event fields and session interval checks. All **41** indexes were valid and ready. The 18 unique indexes included the primary-key indexes, slug and asset-path uniqueness, and the active-grant partial index.
- **Search.** The stored `content.search_vector` expression and the partial GIN `content_public_search_idx` matched the reviewed structure. Both `public_content_search` overloads were immutable, invoker-rights functions with `search_path=pg_catalog`. The read-only search probe matched the public fields and excluded the test's private payload and image text.
- **Managed Auth.** Managed catalog fingerprints and the recovery inventory matched after accounting for the two expected internal FK enforcement triggers on `auth.users`. The comparison covered Auth columns and defaults, enum labels, constraints, index definitions, schema ACL, relation ACLs, existing triggers and backed-up table counts. The app-owned FK to `auth.users.id` had ON UPDATE RESTRICT and ON DELETE RESTRICT. The verification covered the database catalog. An authenticated Auth session test was outside the supplied evidence.
- **Effective access.** `anon`, `authenticated`, `authenticator` and `service_role` had zero schema USAGE or CREATE, zero readable or writable application or history tables, and EXECUTE denied on both app search functions.
- **Initial data.** The migration inserted the four definitions `admin`, `editor`, `publisher` and `writer`. All 12 other app tables were empty, including profiles, role grants, content and events.

### Local evidence and deployment status

The repository change for this execution is this report. The account-restricted backup folder houses the refreshed preflight record, managed baseline, four sanitized Prisma receipts and detailed post-migration inventory under the `phase6a-retry-20261214-` prefix. The private catalog verifier `phase6a-retry-catalog-20261214.mjs` uses the reviewed verification queries and adds Auth column/default, enum-label, constraint, index and namespace fingerprints.

Migration scope is complete. Hosted API activation still requires an approved dedicated least-privilege runtime login and grant verification, plus separate Vercel deployment approval. No standalone role provisioning, administrator bootstrap, content seeding, frontend work or deployment occurred. [Reviewed execution plan](phase6a-migration-execution-plan.md)

## Earlier preflight stop on 14 December 2026

**FAILURE — preflight stopped before migration execution.** Fresh evidence of Supabase disk headroom was unavailable. The retry applied **0 of 3** migrations. The last read-only snapshot at **16:01:15 IST** found zero application tables and no Prisma migration history.

### Target and preflight

| Check | Result |
| --- | --- |
| Target | `heritej-pulse-dev`, project ref `bwzxffzzvjlncuxutffy`, Mumbai. The project-qualified operator reached database `postgres` on PostgreSQL **17.12** via the verified session pooler on port **5432**. The session and effective roles were both `postgres`. |
| TLS and configuration | The probe verified the chain against the pinned Supabase Root 2021 CA, checked the pooler hostname and negotiated TLS 1.3. The leaf issuer was Supabase Intermediate 2021 CA. The retry wrapper verified the local migration URL and `schema=heritej`, validated redaction in memory and is configured to isolate the Prisma subprocess from inherited connection and debug settings. It selects the migration URL from the backend environment file. |
| Application schema and privileges | `heritej` existed and had zero relations, types, routines, constraints or extensions. There was no `_prisma_migrations` relation and no content slug collision. The operator had database CREATE, `heritej` CREATE, Auth USAGE and REFERENCES on the valid UUID primary key `auth.users.id`. |
| Activity and write indicators | Eight server client backends were visible, including the probe. The other seven target client backends were idle. No database lock waits or prepared transactions were visible. The server was out of recovery and its default transaction read-only setting was off. Inspection used explicitly read-only transactions. |
| Managed Auth | All 27 live Auth tables and nine enums exactly matched the fully qualified external declarations. `auth.users` was available. The managed relation, schema and extension inventories matched the recorded baseline. The reviewed SQL's Auth dependency is the app-owned FK, which would add two internal enforcement triggers. |
| Browser access | `anon`, `authenticated`, `authenticator` and `service_role` lacked both USAGE and CREATE on `heritej` at preflight. |
| Capacity | Current SQL totals were **11,138,739 database bytes** and **100,663,663 WAL bytes**. These totals and the write-mode indicators give a partial view. The SQL connection did not expose host disk utilization, and the backend environment file contained no supported Metrics API credential. The owner's **10 December 2026, 11:34 AM–12:34 PM IST** dashboard observation of 2 GB provisioned and 288.81 MB used is historical. The reviewed execution plan requires current disk-headroom evidence. [Supabase database and disk size](https://supabase.com/docs/guides/platform/database-size) · [Supabase Metrics API](https://supabase.com/docs/guides/observability/metrics) |

### Integrity and recovery

The retry wrapper passed its local checks with Node.js **24.15.0** and Prisma **7.10.1**. The migration directory contained exactly the three approved migration folders and the PostgreSQL lock file. Each of these SHA-256 hashes matched its reviewed value.

| File | SHA-256 |
| --- | --- |
| `20261209000100_identity_rbac/migration.sql` | `da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba` |
| `20261210000100_public_content/migration.sql` | `7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7` |
| `20261210000200_public_website/migration.sql` | `3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6` |
| `prisma.config.ts` | `942ee75eaa5954d767e7424e84e941075ecf85124bdba6e2ffe18f5a6387d19b` |
| `prisma/schema.prisma` | `bc4ec7eba8837daa8466680fe7fa7b80263d0d33eacf4afea0ed5e13352a363d` |

The 305,542-byte owner-restricted backup matched encrypted SHA-256 `f4c1b977141d42ae1d7ca636187bf5a94b4599c936e11206bef233e00bbb6a79`. Windows CurrentUser DPAPI decrypted it in memory and reproduced the 305,313-byte PostgreSQL archive with SHA-256 `9dd82d84b10d3d779ee7ee6150b2f91ad414f59765f3e6ef989b9e39e82c360d`. The archived scoped restore passed with zero recorded differences. The live backed-up catalog and all 37 table counts matched the recovery baseline. This comparison covers the captured metadata and counts. The scoped recovery excludes hosted settings, role credentials and Storage binaries. [Scoped restore verification](phase5-backup-restore-verification.md)

### Execution and remaining gate

| Command | Exit | Result |
| --- | --- | --- |
| Retry wrapper local verification | 0 | Target configuration, reviewed files, locked CLI and credential redaction checks passed. |
| `migrate status` before deployment | — | Skipped at the preflight stop. |
| `migrate deploy` | — | Skipped at the preflight stop. |
| `migrate status` and `migrate diff` after deployment | — | Post-deployment checks were inapplicable. |

The read-only inventory is the recorded remote state for this retry. The application RLS, constraints, indexes, search functions, initial staff roles and post-migration drift checks remain pending a successful deploy. The retry made zero remote database writes.

The local changes are this report and three operator files in the existing account-restricted backup folder. The files are `phase6a-retry-auth-20261214.mjs`, `phase6a-retry-exec-20261214.mjs` and `phase6a-retry-20261214-preflight.json`. The wrapper copy pins the reviewed corrected configuration hash, writes retry receipts under a new prefix and has a local verification step that exits before spawning Prisma.

To clear the migration gate, obtain current disk and write-restriction observations from Supabase **Observability → Database** and refresh the read-only preflight in the execution window. Existing approval covers the three reviewed migrations subject to those checks. A dedicated least-privilege runtime login and separately approved deployment remain prerequisites for launching the hosted API. The current port-6543 login is the migration operator. [Reviewed execution plan](phase6a-migration-execution-plan.md)

## Initial attempt on 10 December 2026


**FAILURE. Prisma refused deployment with P3005 before applying any of the three migrations.** Read-only follow-up found no Prisma history table, no application tables, and no changes to the verified managed catalog. The authorized execution was attempted once and stopped.

### Target and preflight

- **Target:** HeriTej Pulse development project `heritej-pulse-dev`, reference `bwzxffzzvjlncuxutffy`, Mumbai, database `postgres`, PostgreSQL **17.12**. Connected through the strict-TLS session pooler at `aws-1-ap-south-1.pooler.supabase.com:5432` as the migration operator.
- **Fresh SQL check:** 10 December 2026 at **12:50:55 IST**. The application schema existed with no relations, types, functions, constraints or extensions. No migration history or reserved-content-slug collision was present. The operator held the reviewed schema creation privileges. `auth.users.id` had a valid UUID primary key and the operator had REFERENCES permission. Six client backends were visible including the probe. Five other target connections were idle. There were no waiting database locks or prepared transactions.
- **Capacity:** The owner's dashboard window, **11:34 AM–12:34 PM IST**, reported 2 GB provisioned, 0.02 GB of database space, 288.81 MB disk usage, six connections, 1.87% CPU, and no visible disk or read-only warning. SQL independently reported **11,130,547 database bytes**, **100,663,660 WAL bytes**, default read-only mode off, and no recovery mode. The dashboard and SQL observations supported proceeding within the owner's conditions. They did not measure exact current free bytes or prove write success.
- **Backup:** The 305,542-byte DPAPI archive in the account-restricted Phase 5B-2 backup folder matched encrypted SHA-256 `f4c1b977141d42ae1d7ca636187bf5a94b4599c936e11206bef233e00bbb6a79`. In-memory decryption reproduced custom archive SHA-256 `9dd82d84b10d3d779ee7ee6150b2f91ad414f59765f3e6ef989b9e39e82c360d` without a new plaintext file. Prior restore evidence passed, and the fresh scoped catalog and 37 table counts matched the backup baseline. See [backup and recovery scope](phase5-backup-restore-verification.md).

### Approved order and integrity

Prisma 7.10.1 ran on Node.js 24.15.0. The three migration hashes, Prisma schema and configuration matched the reviewed values. The directory contained the three approved migrations and its lock file.

| Order | Reviewed migration              | SHA-256                                                            | Applied |
| ----- | ------------------------------- | ------------------------------------------------------------------ | ------- |
| 1     | `20261209000100_identity_rbac`  | `da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba` | No      |
| 2     | `20261210000100_public_content` | `7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7` | No      |
| 3     | `20261210000200_public_website` | `3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6` | No      |

### Execution and stop

| Command          | Timestamp (IST)   | Exit | Result                                                                                                      |
| ---------------- | ----------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| `migrate status` | 12:52:12–12:52:14 | 1    | Expected preflight state. Exactly the three approved files were pending.                                    |
| `migrate deploy` | 12:53:30–12:53:32 | 1    | **P3005**, database schema not empty. Exit before any migration was recorded or any HeriTej table appeared. |
| `migrate status` | 12:53:44–12:53:45 | 1    | Read-only failure follow-up. All three remained pending.                                                    |
| `migrate diff`   | —                 | —    | Post-success check was skipped after the failed deploy.                                                     |

The Prisma error occurred before the first migration. The reviewed Prisma schema includes `auth` and `heritej`, while the config declares only `auth.users` external to migrations. The fresh inventory found **27 managed Auth tables** and **zero HeriTej tables**, consistent with the emptiness check seeing other managed Auth tables in scope. Prisma did not name an individual blocking object. Its maintainers document that external-table declarations exempt the specified tables from this check. [Prisma P3005 reference](https://www.prisma.io/docs/orm/v7/reference/error-reference#p3005) · [Prisma multi-schema and external table behavior](https://github.com/prisma/orm/issues/23327#issuecomment-3130533758)

### Read-only verification after the failure

- The 12:53:56 IST catalog recheck found schema `heritej` still empty, zero application tables, and no `_prisma_migrations` relation. There were zero applied or rolled-back history entries because no history table exists.
- There are no HeriTej RLS policies, constraints, indexes, generated search vectors, functions, or predefined role rows to verify. The post-success schema and drift checks were inapplicable.
- Managed relation, catalog ACL, trigger, and extension comparisons matched the immediate pre-deploy capture. The scoped catalog and all 37 source table counts still matched the backup baseline. No application FK trigger was added to `auth.users`. Browser-role schema denial remained in place.
- No retries, resets, history writes, manual repair SQL, grants, role provisioning, Auth users, admin bootstrap, content seeding, Storage changes or Vercel work followed the attempt.

### Evidence and recovery boundary

The local backend change is this report. Sanitized per-command JSON logs and read-only catalog receipts remain in `%LOCALAPPDATA%\HeriTejPulseBackups\supabase-dev-2026-12-10-61cb837e` with the prefix `phase6a-execution-20261210-`. Verification helpers were stored in the same account-restricted folder. The frontend, migration SQL, Prisma config, and Prisma schema were left unchanged.

No rollback or remote repair is indicated by the verified state. A separately reviewed next step is to reproduce this failure on the restored Auth baseline using the exact Prisma CLI, then verify an approach that keeps Supabase-managed objects outside migration ownership and applies all three files through Prisma tracking. The earlier SQL-only rehearsal did not exercise Prisma's hosted-schema emptiness check. Recheck the target and backup and obtain fresh authorization for a retry or any recovery write. The hosted API still needs a dedicated least-privilege runtime login and separate deployment approval.
