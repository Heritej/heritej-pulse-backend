# Phase 6B.4 final migration and Supabase privilege impact review

**15 December 2026 IST — PARTIAL. Remote provisioning — NO-GO.** The fourth migration passed clean, empty-upgrade and populated-upgrade Prisma rehearsals. Modeled drift and independent catalog verification passed. The hosted development target still matches Phase 6A. A PUBLIC TEMP revoke would remove effective TEMP from **27 of 30 observed roles**, including **seven LOGIN roles**. The available telemetry cannot establish that the affected Supabase services can operate without it. Hosted work stayed read-only.

## Reviewed design and hashes

Public NestJS callers use the stored projections within the existing Prisma snapshot and search the new vector. The startup gate denies raw JSON, the original vector and effective TEMP. The fourth migration preserves the projector bodies and adds fail-closed ACL and envelope verification. The legacy development/staff path still works against the three-migration fixture. [Phase 6B.3 design](phase6b3-security-blocker-resolution.md) · [Phase 6A execution evidence](phase6a-migration-execution-results.md)

| Migration directory | SHA-256 | Result |
| --- | --- | --- |
| `20261209000100_identity_rbac` | `da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba` | Original bytes and hosted history match. |
| `20261210000100_public_content` | `7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7` | Original bytes and hosted history match. |
| `20261210000200_public_website` | `3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6` | Original bytes and hosted history match. |
| `20261214000100_public_projection_v1` | `22957a92e04344840737c158483a3435c8dd9e8ef3944640b1b48cae359fe0eb` | One canonical candidate. Applied to disposable databases only. |

The canonical migration removes the psql metacommand, explicitly revokes default PUBLIC and browser-role access on new private objects, fails on any remaining non-owner grant, and requires published/scheduled envelope predicates to be true. A NULL predicate fails validation. The objects are owned by the migration session owner. The Phase 6B.3 input SHA-256 was `7980a7289a2d9302407fc1e4445fdab37774d63adfa38ec4813dd186f41bdb43`. [Canonical candidate](../prisma/migrations/20261214000100_public_projection_v1/migration.sql)

| Other reviewed inputs | SHA-256 |
| --- | --- |
| Canonical `prisma/schema.prisma` | `96550295be88269ee25d01ece76641ddb9dee5fe8c3c070734076e7bd7e2cce7` |
| Preserved `prisma.config.ts` | `942ee75eaa5954d767e7424e84e941075ecf85124bdba6e2ffe18f5a6387d19b` |
| Preserved `public-runtime-roles.sql` | `90920972a571ca4708fff4cbc46ee97402864149fc42fd17ef685ae681726daf` |
| Preserved `public-runtime-access.sql` | `40126779ea63c765e3c502a54af8807d3c466d3f0742ab34f2480bf110322322` |

The account-restricted fixture evidence directory contains `reviewed-file-hashes.json` for the other inspected inputs, including the prior reports, services, projectors and restricted-role tests.

## Prisma modeling and drift

| Surface | Result |
| --- | --- |
| Prisma representation | Three projection columns, their types and expression text via `@default(dbgenerated(...))`, and the partial GIN index and predicate. The two JSON columns use `@ignore` to preserve existing generated Client payloads. The vector remains `Unsupported("tsvector")`. Public callers load the projections explicitly. |
| SQL-only | STORED generation semantics, the private schema and 13 sanitizer bodies/security attributes, two envelope CHECK constraints, schema and function ACLs, RLS and the media helper. Both legacy search overloads remain SQL functions. The Prisma datasource scopes `auth` and `heritej`. |
| Introspection and generation | Prisma 7.10.1 warned about tsvector and CHECK limitations. A dry-run diff from Phase 6A emitted ordinary `DEFAULT` expressions for the new columns. That output cannot replace the reviewed generated-column SQL. |
| Modeled drift | Exit **0** after clean deploy, empty upgrade and populated upgrade. A diff replaying all four files into an isolated shadow database also exited **0**. |
| Catalog drift | The read-only verifier compares history checksums, generated markers, expressions and types, validated constraints, GIN definition/readiness, private ACLs, the sanitizer and legacy-search fingerprints, and pre- or post-provisioning state. With runtime roles installed it checks effective ACLs, exact publication policies and the media helper. It reports the bucket for operator comparison. |

An altered sanitizer's volatility left Prisma diff at 0 and failed the catalog verifier. An altered publication predicate with the same policy count was likewise rejected. Reverting the synthetic changes restored verification. The hosted verifier confirmed `verified_phase6a_baseline`. Both local candidate states passed, before roles and after scoped provisioning. Use both checks before sign-off. Exact catalog deparsing on a different PostgreSQL release may require a reviewed fingerprint comparison. [Catalog verification script](phase6b4-sql-review/catalog-verification.sql) · [Prisma CLI reference](https://www.prisma.io/docs/orm/reference/prisma-cli-reference)

## Public security and publication contract

- The private SQL projectors are immutable invoker-rights functions with fixed `pg_catalog` search paths and qualified calls. Type checks precede casts. Invalid nested inputs and unknown keys are omitted, and empty collections produce deterministic values. The vector derives from the allowlisted body and source label plus existing public scalar search fields. The public role reads only the approved projections and scalar columns.
- Restricted SQL denied all four raw editorial JSON columns, the original search vector, sanitizer execution, staff objects, Auth, migration history and writes. The separately owned NOLOGIN media helper retained its fixed search path, RLS and scoped EXECUTE. Content, events, assets and link rows lost public visibility when their eligibility ended.
- All 15 public GET routes and eight absent staff/identity routes were checked. The suite covered News, Editorials, Visual Stories, Events, homepage hero media, search, categories, calendar, related media and cross-links. New cases checked nested gallery, hotspot, timeline and event formats, and proved immediate suppression of projections, search and relations when a category was deactivated. Existing draft, scheduled, future-published, restricted-event, takedown and pool-reuse tests passed.
- The candidate retains Phase 6B.3's source URL rule. HTTPS links with query strings or fragments can return a source label with a null URL. Confirm that behavior before rollout. Allowed placement UUIDs can be visible to a SQL reader whose asset row and path are filtered. Editorial review still owns the classification of text inside allowed fields. Metadata takedown does not retract independently public Storage URLs or caches. The candidate keeps the approved HTTP response formats and does not expand the public allowlist. [Publication contract](phase6b3-security-blocker-resolution.md)

### Provisioning script rehearsal

Both scripts ran as an ordinary disposable app owner with CREATEROLE and the reviewed SET access to the NOLOGIN helper. Reapplication passed and temporary schema CREATE was cleaned up. Injected errors were refused for an unrecognized role-name collision, PUBLIC TEMP, unexpected memberships in both scripts, missing projection objects, extra helper EXECUTE, inherited raw-column access and conflicting RLS. Late errors rolled back the tentative asset-policy changes. The verified bucket and the 12 intended policies survived. [Role draft](phase6b-sql-review/public-runtime-roles.sql) · [Access draft](phase6b-sql-review/public-runtime-access.sql)

## Supabase TEMP impact

The primary snapshot was taken at **09:21:54 IST on 15 December 2026** in a read-only repeatable-read transaction. It identified `heritej-pulse-dev` (`bwzxffzzvjlncuxutffy`), Mumbai, database `postgres`, PostgreSQL **17.12**, through the session pooler on **5432** with pinned-CA TLS 1.3 and hostname verification. The target had the three completed migrations, 13 RLS-enabled application tables, zero app policies, and neither proposed runtime role. The fourth migration and its private schema are absent.

`postgres` owns the database. `pg_database.datacl` recorded PUBLIC CONNECT and TEMP, direct CONNECT/CREATE/TEMP for `postgres` and `dashboard_user`, and CREATE for `supabase_etl_admin` and `supabase_storage_admin`. All 30 roles currently have effective CONNECT and TEMP. Effective CREATE is present for those four directly granted roles and for the `supabase_admin` superuser. The inventory captured the attributes and all **24** membership edges with separate INHERIT, SET and ADMIN options. No edge supplied an additional inherited TEMP source on this database. The matrix evaluates each role's own effective privileges, including implicit database-owner membership and superuser rights. Applications that switch roles still need representative service tests. [Read-only inventory](phase6b4-sql-review/temp-impact-readonly.sql) · [PostgreSQL 17 privilege defaults](https://www.postgresql.org/docs/17/ddl-priv.html) · [Supabase roles](https://supabase.com/docs/guides/database/postgres/roles)

### Role-impact matrix

The post-revoke column models only removing PUBLIC TEMP, before any restoration. **H** means high confidence in the catalog ACL calculation. **U** means TEMP dependency is unknown. SQL call counts show workload activity; the TEMP probe matched no top-level CREATE TEMP or INTO TEMP for any role. NOLOGIN roles are still relevant where a service assumes them. Both future principals are absent. A fresh public API login or media reader would inherit TEMP from PUBLIC and would lack TEMP after a successful revoke with no new grants or memberships.

| Role | LOGIN | Classification | Direct TEMP | Via PUBLIC | Membership TEMP | TEMP after revoke | Observed TEMP evidence | Confidence | Restoration decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `anon` | No | Managed Data API | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `authenticated` | No | Managed Data API | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `authenticator` | Yes | Managed Data API | No | Yes | None | No | 143 SQL calls, no TEMP match | H / U | Unresolved, no grant proposed |
| `dashboard_user` | No | Managed dashboard | Yes | Yes | None | Yes | None captured | H / retained | Keep existing direct ACL |
| `pg_checkpoint` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_create_subscription` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_database_owner` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_execute_server_program` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_maintain` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_monitor` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_read_all_data` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_read_all_settings` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_read_all_stats` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_read_server_files` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_signal_backend` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_stat_scan_tables` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_use_reserved_connections` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_write_all_data` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pg_write_server_files` | No | PostgreSQL predefined | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `pgbouncer` | Yes | Managed pooler | No | Yes | None | No | 145 SQL calls, no TEMP match | H / U | Unresolved, no grant proposed |
| `postgres` | Yes | Operator / managed worker | Yes | Yes | None | Yes | 1310 SQL calls, no TEMP match | H / retained | Keep existing direct ACL |
| `service_role` | No | Managed Data API | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `supabase_admin` | Yes | Platform administrator | No | Yes | None | Yes | 2594 SQL calls, no TEMP match | H / retained | No grant needed, superuser |
| `supabase_auth_admin` | Yes | Managed Auth | No | Yes | None | No | 644 SQL calls, no TEMP match | H / U | Unresolved, no grant proposed |
| `supabase_etl_admin` | Yes | Managed ETL | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `supabase_privileged_role` | No | Managed platform | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `supabase_read_only_user` | Yes | Managed read-only | No | Yes | None | No | 47 SQL calls, no TEMP match | H / U | Unresolved, no grant proposed |
| `supabase_realtime_admin` | No | Managed Realtime | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `supabase_replication_admin` | Yes | Managed replication | No | Yes | None | No | None captured | H / U | Unresolved, no grant proposed |
| `supabase_storage_admin` | Yes | Managed Storage | No | Yes | None | No | 453 SQL calls, no TEMP match | H / U | Unresolved, no grant proposed |

### Managed-service evidence and limits

- `pg_stat_statements` tracked top-level statements and utility activity. The primary snapshot had **1,102** fingerprints visible to the observer and **5,291** calls, with zero evictions since **9 December at 15:54:55 IST**. No fingerprint matched the TEMP DDL patterns, and the point-in-time catalog had no visible temporary relation. The database counters showed zero temporary files and bytes. Those counters track temp I/O and cannot establish temporary-table usage. Nested statements, untracked syntax and workflows outside the sample remain unknown. No statement text was printed. [PostgreSQL statement statistics](https://www.postgresql.org/docs/17/pgstatstatements.html)
- Auth and Storage had statements in the sample. The pooler had two live `pgbouncer` sessions and the Data API had an `authenticator` session. The observer also saw pg_cron and pg_net workers. The target had no `cron.job` catalog relation, so job definitions and execution identities were unavailable. These observations do not establish whether Auth, Storage, pool reconnects, maintenance, dashboard helper roles, jobs, ETL or replication can operate without TEMP. Installed extensions and active workers do not provide that assurance. Provider management logs and service identities were outside the catalog evidence. [Supabase observability](https://supabase.com/docs/guides/observability/logs)
- The existing operator retains direct TEMP. Its verified migrations and the new candidate introduce no requirement to grant TEMP to the public login. The supported roster is limited to **retaining the existing direct grants** for `postgres` and `dashboard_user`. `supabase_admin` retains TEMP as superuser. **No additional restoration grant is confirmed**, and that is not evidence that the other roles need none.
- Detailed hashed-source and ACL evidence is in the account-restricted backup area, including `phase6b4-hosted-temp-impact-20261214.json` and `phase6b4-hosted-catalog-20261215.json`. The former receipt keeps its filename from the review convention. Its snapshot timestamp is 15 December IST.

### Isolation alternatives

| Option | Security and Supabase fit | Operational cost, performance and rollback |
| --- | --- | --- |
| **A. Replace PUBLIC TEMP with justified direct grants** | Preserves the gate and the single-database architecture. Managed-role dependencies remain unresolved. A per-role revoke cannot override PUBLIC. | Little additional infrastructure or API latency, with broad operational risk until provider-equivalent tests pass. Capture the exact ACL and approve an explicit roster, including future managed-role handling. A failed transaction rolls back. A post-commit rollback disables the public login before restoring the captured ACL. **NO-GO on current evidence.** |
| **B. Explicitly allow TEMP for the restricted runtime** | Keeps provider ACLs and avoids disruption to other services. Weakens the current credential boundary and requires explicit changes to the access SQL and startup guard. Persistent RLS and private-schema ACLs would still apply. | Low implementation cost and no extra read hop. A leaked credential can allocate temporary objects and use resources. Review pool behavior and fixed search paths. Rollback disables the login and restores the stricter gate before reopening access. |
| **C. Isolated public read database or project** | Separates public defaults from the shared Supabase database. Verify effective ACLs on the new target. Requires an approved publication channel and consistent immediate takedowns. | Highest setup and operating cost, with a separate data path, egress and potentially replication delay. Rollback disables the isolated login and traffic, and reconciles public projections. |

**Recommendation:** retain the gate. Reconsider A only with provider-supported confirmation or equivalent hosted staging evidence for Auth, Storage, Supavisor, dashboard, background jobs, maintenance, Realtime, ETL/replication and future managed roles. If that evidence is unavailable, evaluate C as a separate isolation design. B requires an explicit revised threat model. There is no executable proposal to change the shared TEMP ACL.

## Local migration and verification results

The rehearsals used a new PostgreSQL **18.1** cluster bound to loopback with synthetic data only. The populated fixture contained 1,500 content and 400 event rows with mixed publication and restriction states. Raw content body size averaged **14,043** bytes and peaked at **21,898**. Raw event details averaged **2,951** bytes and peaked at **4,397**.

| Rehearsal | Result |
| --- | --- |
| Clean four-file deploy | **2,060 ms** command wall time. Status current, modeled Prisma diff exit 0 and catalog verification passed. |
| Empty Phase 6A upgrade | **1,241 ms** command wall time for candidate four. Content total relation size **81,920 → 98,304 bytes**. Events **57,344 → 57,344 bytes**. Both heap relfilenodes changed. |
| Populated Phase 6A upgrade | **11,183 ms** command wall time. The synthetic reader lock was released **1,402 ms** after starting the command, including startup and waiting. The command finished **9,781 ms** after release. Observation showed a waiting then granted content ACCESS EXCLUSIVE lock, and a granted events ACCESS EXCLUSIVE lock. |
| Populated storage and backfill | Content **76,775,424 → 166,477,824 bytes** and events **802,816 → 1,556,480 bytes**, including indexes and TOAST. The new GIN index used **38,903,808 bytes** and was valid, ready and live. The backfill contained 1,500 documents, 1,500 vectors and 400 details. Zero sampled private fixture markers reached the stored documents. Both envelope checks were validated. |
| Injected transaction failure | An unexpected default function EXECUTE grant triggered the migration ACL assertion. Prisma returned an aborted-transaction message and the fixture server recorded the assertion. The three prior entries remained complete, the failed fourth attempt stayed recorded, and the new schema, columns and index were absent. |

The private validation functions precede their generated expressions. Each table rewrites, the checks validate existing rows, and the nonconcurrent GIN builds inside the same transaction. Locking can block both reads and writes. Peak use may include old and replacement heap/TOAST/index data and retained WAL. The local verification drive had **117,565,353,984 bytes free**. Hosted SQL reported **11,908,787 database bytes**, **100,663,663 WAL bytes** and zero waiting locks at the observation point. Those figures do not establish free hosted disk or write headroom. Obtain current provider capacity, a representative PostgreSQL 17.12 staging run, and an acceptable lock window before scheduling review. The stock 18.1 measurements are synthetic and cannot predict hosted runtime. [PostgreSQL 17 ALTER TABLE locks](https://www.postgresql.org/docs/17/sql-altertable.html) · [Generated columns](https://www.postgresql.org/docs/17/ddl-generated-columns.html)

| Backend verification | Result |
| --- | --- |
| Prisma format, validate and generate | Passed with Prisma 7.10.1. The tsvector and CHECK introspection warnings are covered by catalog verification. |
| TypeScript and ESLint | Passed. |
| Unit | **67 passed**, five suites. |
| HTTP integration | **73 passed**, four suites. |
| PostgreSQL | **73 passed**, three suites, including **16 existing** and **57 restricted-role** tests. |
| Production NestJS build and compiled public smoke | Passed. Readiness and sanitized detail succeeded, event takedown took effect, and staff/identity routes were absent. A wrong-password SCRAM login failed and pooled transaction-local state cleared after reuse. |

**213 tests passed.** Node emitted the existing VM-modules and node-postgres concurrent-query warnings. The disposable server was stopped after verification.

## Controlled remote execution and rollback

These are approval checkpoints, not execution instructions for the current phase.

1. **Review the versioned publication contract and exact migration bytes.** Confirm the URL handling, visible UUID boundary, approved bucket and public-copy process. Review the complete DDL and canonical schema together. Recheck hosted identity, pinned TLS, the three existing hashes and finished history rows, approved capacity and lock window, backup/restore evidence, and catalog baseline. Update the credential-safe wrapper to gate exactly one pending migration with the approved fourth checksum. Generic Prisma deployment will now see a fourth directory.
2. **Resolve TEMP independently.** Confirm the complete provider-managed dependency and restoration roster through provider confirmation or equivalent hosted tests. Capture the full prior database ACL. Obtain separate approval for direct TEMP grants to justified roles and removal of PUBLIC TEMP in one reviewed transaction. Keep the public login disabled during managed service checks. If the roster remains unknown, preserve the ACL and evaluate a separately approved isolation alternative.
3. **Apply the additive migration only after its own authorization.** Use the verified **5432** session pooler and the approved wrapper. Deploy exactly once, then check history, modeled drift, generated definitions, two validated checks, GIN validity and backfill in the catalog. Stop on unexpected metadata, a lock/capacity failure or an aborted migration. Inspect sanitized server and history evidence before deciding on repair. Preserve all existing history and avoid manually marking attempted entries.
4. **Provision public principals only after separate approval.** Introduce the disabled API role and NOLOGIN helper with limited operator SET and the exact approved bucket. Verify the full scoped catalog and denied raw, vector, Auth, staff, TEMP and persistent write access. Set the credential through the approved secret channel and enable login after the checks pass.
5. **Exercise the hosted runtime before release.** Verify strict TLS and the effective login through Supavisor **6543**. Check safe existing public reads, denials, transaction pooling, unnamed queries, state reuse and representative read latency. Review Vercel packaging and authorize deployment separately. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

For a transaction error, preserve evidence and verify whether any changes committed. For a managed-service failure after a TEMP change, disable the dedicated public login before restoring the exact saved ACL in a separately approved transaction. Remove only the direct grants introduced by the rollout where appropriate. For a committed projection or access defect, disable public traffic or its dedicated credential and prefer a reviewed forward fix. Keep raw editorial access closed. Any eventual removal of additive objects needs its own reviewed migration and proof that no callers depend on them.

## Exact files changed

- [prisma/migrations/20261214000100_public_projection_v1/migration.sql](../prisma/migrations/20261214000100_public_projection_v1/migration.sql)
- [prisma/schema.prisma](../prisma/schema.prisma)
- [test/postgres/phase6b-public-role.spec.ts](../test/postgres/phase6b-public-role.spec.ts)
- [docs/phase6b4-sql-review/catalog-verification.sql](phase6b4-sql-review/catalog-verification.sql)
- [docs/phase6b4-sql-review/temp-impact-readonly.sql](phase6b4-sql-review/temp-impact-readonly.sql)
- [docs/phase6b4-final-migration-and-privilege-impact.md](phase6b4-final-migration-and-privilege-impact.md)

Private fixture artifacts and generated local build outputs are outside the source change list. The approved Phase 6A files, Prisma config, existing grant drafts, public entrypoint and frontend remained unchanged.
