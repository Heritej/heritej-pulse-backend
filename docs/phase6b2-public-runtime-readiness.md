# Phase 6B.2 public runtime readiness

**Local hardening and read-only Supabase preflight completed on 14 December 2026. Remote provisioning is blocked.** The hosted database grants TEMP to PUBLIC, so the planned public login would inherit temporary-table creation. Local tests also confirmed that the Phase 6B grants expose raw JSON for published rows. Adopt a sanitized read model before granting a hosted login access to this content. The three reviewed migrations, Prisma schema, and migration config match the verified baseline.

## Public application

`src/main.ts` selects `PublicAppModule` when `APP_RUNTIME_MODE=public`. The module imports configuration, the singleton database service, health, and the existing public content module. The public content module registers content, categories, search, events and homepage. The existing `AppModule` remains the default for local development and tests, including staff and profile operations. Production and the Vercel runtime require explicit public mode. The existing NestJS preset builds to `dist` and uses the same compiled entrypoint. The change preserves the Prisma adapter, TLS configuration and entrypoint. [Public module](../src/public-app.module.ts) · [Runtime entrypoint](../src/main.ts) · [Vercel entrypoint guidance](https://vercel.com/docs/frameworks/backend/nestjs)

| Area | Registered GET routes under the default `/api/v1` prefix |
| --- | --- |
| Health | `/health/live`, `/health/ready` |
| Content | `/content`, `/content/featured`, `/content/latest`, `/content/archive`, `/content/:slug` |
| Categories and search | `/categories`, `/categories/:slug/content`, `/search` |
| Events | `/events`, `/events/metadata`, `/events/calendar`, `/events/:slug` |
| Homepage | `/home` |

All **15** public GET routes answered against the restricted fixture login. The route tests exercised News, Editorial and Visual Story filters in addition to the shared content route. All **eight** `/me` and `/ops` controller routes returned 404 in the public composition, including requests with a bearer header. Swagger also returned 404. The existing identity and staff suites passed under the separate development/test composition. [Restricted-role route tests](../test/postgres/phase6b-public-role.spec.ts) · [Existing full application module](../src/app.module.ts)

### Credential startup safeguards

1. Hosted public mode requires a project-matched `heritej_public_api.<project-ref>` login on a shared Supabase pooler hostname, port **6543**, database `postgres`, and `sslmode=verify-full`. It accepts only the reviewed URL options, with optional `pgbouncer=true`. It requires `SUPABASE_URL` and `PUBLIC_CONTENT_BUCKET`. Invalid configuration reports field names without reflecting their values.
2. Local public mode accepts the same dedicated role name with a password on a literal loopback address and explicit port. Production rejects this fixture connection. Public mode rejects Swagger activation. `DIRECT_URL` remains a CLI-only migration input.
3. Before listening, the public module verifies the live session and effective role, login flag, elevation flags, memberships, database CREATE and TEMP, schema CREATE, Auth access, and app schema USAGE. It rejects relation ownership, app table-level SELECT, app write or REFERENCES privileges, and column reads on staff/history or non-RLS app relations. Failure produces a generic startup error. Existing hostname and chain verification continues to use the pinned Supabase CA with `rejectUnauthorized: true`. [Environment checks](../src/config/environment.ts) · [Database role check](../src/database/database.service.ts) · [PostgreSQL TLS settings](../src/database/postgres-tls.ts)
4. Unit tests rejected the operator name, wrong project, wrong endpoint or port, URL overrides, missing credentials and weak TLS. The compiled hosted entrypoint rejected development mode and a synthetic migration-format login before connecting. The local database check rejected the real privileged fixture operator and the dedicated login after temporary fixture grants introduced PUBLIC TEMP or a staff column read.

## Published JSON data contract

The restricted login could directly read all four synthetic JSON payloads on eligible rows. The same data through the public HTTP endpoints omitted the synthetic private notes, internal identifiers and unsupported draft block. Database RLS protects rows. It does not filter keys or elements of a selected JSON value.

| Granted JSON column | Existing constraint and direct SQL finding | HTTP projection |
| --- | --- | --- |
| `content.body` | JSON array, up to 300 entries and 1 MiB. PostgreSQL accepted a private note on a valid paragraph and an unsupported draft block in a published row. Both were visible in direct SQL. | Recognized paragraphs, quotes, headings and resolved public inline images. The synthetic private and unsupported fields were absent. |
| `content.public_metadata` | JSON object up to 32 KiB. Unknown keys and nested author fields remain readable in SQL, including the synthetic internal ID and private note. | Selected issue, location, author, source, tags and takeaways. Public media references resolve to the projected media DTOs. |
| `content.visual_sections` | JSON array, at most 60 entries and 256 KiB. Direct SQL read the synthetic private field on a supported visual section. | Typed visual sections with bounded entries, public image resolution and validated anchor IDs. The synthetic note was omitted. |
| `events.public_details` | JSON array, at most 80 entries and 128 KiB. Direct SQL read the synthetic private field on a supported event block. | Headings, paragraphs, FAQs and schedule notes with known fields and text bounds. The synthetic note was omitted. |

These are the only JSON columns in the public grants. Audit before/after JSON has no public grant. Media IDs, FK IDs and fields consumed by Prisma may be visible to the SQL login even when HTTP omits them. The generated search vector is a separate readable derived field. Its function indexes selected text, including recognized body blocks and the source label. The test results demonstrate what the schema allows using synthetic data. No hosted content payloads were inspected. [Content projection](../src/modules/public-content/public-content.projection.ts) · [Visual section projection](../src/modules/public-content/public-sections.ts) · [Event projection](../src/modules/public-events/public-events.projection.ts)

### Publication-time contract

- Validate each published field with a versioned typed allowlist, including nested objects and block types. Reject unknown keys and malformed content. Validate allowed lengths, counts, anchor IDs, and cross-references before moving a row into the public state.
- Treat all permitted strings as public. Review text for confidential information, including private notes in ordinary paragraphs, unpublished copy, internal identifiers, credential material and credential-bearing URLs. Published media references must resolve to public assets in the approved bucket and be attached to an eligible parent. Signed/private links and unpublished media belong in the editorial model.
- Store raw editorial material in a private model. Expose only a sanitized projection to the public SQL role, with search derived from that same public content. Revoke direct base JSON SELECT from the final public grant design. Couple publication and unpublication to the public representation so takedowns, restricted events, media changes and cross-links respect visibility immediately. The exact view or projection implementation, Prisma mapping, backfill and migration require separate review. No material schema changes were made for this phase.

## Read-only hosted privilege preflight

The strict TLS session pooler on **5432** authenticated to **heritej-pulse-dev** (`bwzxffzzvjlncuxutffy`), Mumbai, database `postgres`, version **17.12**. Certificate and hostname checks passed with the pinned Supabase root. A read-only repeatable-read snapshot was taken at **16:33:44 IST**. The public login and the media reader were absent, so prospective privileges below follow the observed ACLs for a fresh login with no memberships.

| Scope | Hosted evidence and expected access |
| --- | --- |
| Database | `postgres` owns the database. PUBLIC has CONNECT and TEMPORARY, with no database CREATE. A fresh login therefore inherits CONNECT and TEMP. The owner and some provider roles have additional direct privileges. The role name and login check alone cannot remove inherited TEMP. |
| Schemas | PUBLIC USAGE on `public`, with CREATE reserved to `pg_database_owner`. `heritej` USAGE and CREATE belong to the owner `postgres`. PUBLIC has no USAGE or CREATE on `auth` or `heritej`. Fresh principals would get no app or Auth schema access before explicit grants. |
| Tables and columns | The app schema has 112 explicit/effective owner ACL entries across the 13 app tables and Prisma history. No PUBLIC app table grant or app column grant was found. Managed Auth has grants for existing provider roles, no PUBLIC table or column grant, and no expected access for the new isolated login. The existing PostgreSQL application operator has the Auth REFERENCES dependency. |
| Function EXECUTE | The two app search overloads grant EXECUTE only to the owner. The new media helper is absent. Four managed Auth routines have an EXECUTE ACL for PUBLIC, with Auth schema USAGE still absent for the planned role. The `public` schema contained no routine in the catalog probe. |
| RLS and migration integrity | All three completed history records, checksums and timestamps matched Phase 6A. The snapshot matched **13** RLS-enabled app tables, **44** constraints, **41** indexes, the generated search vector and both search definitions. There were zero app policies. Auth had 27 tables, nine enums and the two expected app-FK enforcement triggers. |
| Role administration | The migration operator has CREATEROLE, CREATEDB, REPLICATION and BYPASSRLS, without SUPERUSER. Both planned role names were absent. PostgreSQL 17 gives an ordinary role creator an admin-only membership. The hosted `createrole_self_grant` setting is empty. An authorized operator must separately establish SET on the isolated helper with inheritance off, as the access draft requires. |

The preflight receipt contains the application, Auth and public schema ACL inventory and the migration comparison. It resides in the account-restricted operator folder as `phase6b2-hosted-preflight-20261214.json`. The read-only probe made no remote writes. [Phase 6A baseline](phase6a-migration-execution-results.md) · [PostgreSQL 17 role attributes](https://www.postgresql.org/docs/17/role-attributes.html)

### Handling inherited TEMP

- PostgreSQL ACLs are additive. A per-login REVOKE cannot deny privileges still held by PUBLIC. The access draft and runtime startup gate correctly reject effective TEMP. Changing a role's default transaction mode is user-overridable and cannot satisfy the ACL gate.
- One option is a separately reviewed database-wide PUBLIC TEMP revoke with explicit grants for database roles that need it. Inventory managed jobs and integrations first, validate with representative Supabase operations, and agree on rollback. There was no hosted ACL change in this phase.
- An isolated public read database or project with controlled defaults avoids changing shared Supabase ACLs. It introduces data synchronization, takedown consistency and operational costs. It is a viable fallback if the shared database ACL cannot safely change.
- Allowing TEMP would be a separate security decision. It would weaken the current DDL restriction and would require explicit approval, retention of fixed function search paths and review of resource limits. The current recommendation preserves the gate. [PostgreSQL 17 privileges](https://www.postgresql.org/docs/17/ddl-priv.html)

## Review-only SQL findings

| Concern | Revision and verification |
| --- | --- |
| Role-name collisions and idempotency | Roles are created disabled for login and marked as belonging to the reviewed draft. An existing unrecognized name stops execution. The approved ordinary operator's implicit admin-only API membership is allowed when granted by a superuser, with SET and inheritance disabled. The API login itself may not belong to another role. The reader may be assumed only by the authorized operator with inheritance off. |
| Grants and rollback | The access draft requires the expected roles and ownership context, no inherited CREATE or TEMP, and the Phase 6A RLS state. It replaces its own policies in one transaction and rejects other policies applicable to those principals or PUBLIC. Local verification applied both scripts twice as a non-superuser role operator. A deliberately unexpected helper EXECUTE grant triggered the final ACL check, and a tentative bucket change rolled back. |
| Function ownership and default privileges | The role draft records the identities. The access draft refuses a previous helper owned by an unexpected role. The helper is owned by the restricted NOLOGIN reader. It revokes PUBLIC EXECUTE and rejects additional grantees or an API grant option. The temporary reader CREATE grant is removed before COMMIT. The scripts change no PostgreSQL default privileges. |
| RLS recursion and media inference | Public media and association policies use visible parent and eligible asset rows. The bounded boolean helper has its own non-bypass RLS context and only the needed reference columns. It uses schema-qualified objects, fixed `pg_catalog, pg_temp`, and `row_security=on`; there is no dynamic SQL. Direct execution returns only eligibility for an asset UUID. Draft-only, restricted-parent, private, wrong-bucket and orphan assets remain invisible under the tested policies. Public FK IDs and public-bucket object ACLs remain separate boundaries. |
| PostgreSQL compatibility | Role membership flags, `MAINTAIN`, ACL introspection and role resolution used in the drafts are available in PostgreSQL 17. The remote snapshot was 17.12 and the disposable execution was on stock 18.1. The actual reviewed ACL changes remain unexecuted on Supabase. |

The drafts still describe the Phase 6B **local rehearsal** access model, including the four raw JSON columns. Treat them as inputs for revising the public grant model after the sanitized read model is approved. These are deliberately outside Prisma migration discovery and the Vercel upload allowlist. [Roles draft](phase6b-sql-review/public-runtime-roles.sql) · [Access draft](phase6b-sql-review/public-runtime-access.sql) · [PostgreSQL 17 function security](https://www.postgresql.org/docs/17/sql-createfunction.html)

## Test results

| Verification | Final result |
| --- | --- |
| Prisma validation and generation | Passed with Prisma **7.10.1**. |
| TypeScript and ESLint | Passed. |
| Jest unit | **67 passed**, five suites. |
| Jest HTTP integration | **73 passed**, four suites. |
| PostgreSQL integration | **61 passed**, three suites, including 16 existing PostgreSQL and 45 restricted-role tests. |
| Production build | Prisma generation and NestJS compilation passed. |
| Compiled public smoke | Synthetic mode and migration credential rejection passed. A loopback public process using the restricted login returned readiness, published list and detail, and 404 for identity and staff. |
| Review-only SQL | Synthetic name collision refused. The ordinary operator's role creation and reapplication succeeded. Inherited TEMP refusal, late EXECUTE conflict rollback, PUBLIC EXECUTE revocation and reader CREATE cleanup verified. |

A new disposable loopback PostgreSQL 18.1 cluster held separate synthetic databases for the existing and restricted suites. The restricted tests required SCRAM and verified rejection of an invalid password. Adverse DB tests covered DDL denial, no staff or history access, no writes, draft/scheduled and media visibility, SQL vs HTTP JSON, and one-connection reuse. Transaction-local identity, role and time zone cleared after rollback, and a caller setting `row_security=off` could not read rows. The fixture server was stopped after testing. The existing node-postgres concurrent-query deprecation warning was observed. Local pool reuse and build results do not exercise Supavisor or Vercel runtime behavior.

## Remaining execution sequence

1. Review and approve the sanitized read model, publication-time validators and immediate takedown behavior. Design the SQL read grants to remove raw published JSON access, then rehearse them against the local public entrypoint before seeking provisioning approval.
2. Resolve target PUBLIC TEMP without broadening the login or destabilizing managed roles. Repeat the read-only ACL and migration baseline checks after an approved solution. Confirm role ownership, operator SET scope and the intended bucket before enabling the login.
3. Obtain explicit approval for the finalized role and grants. Then verify the actual restricted login through Supavisor **6543** with strict TLS, real role and membership state, approved public reads and denial paths. Exercise repeatable-read snapshots, unnamed node-postgres query execution, `SET LOCAL` behavior under concurrent transaction-pool reuse and operational pool limits. Keep the migration connection on **5432** separate. [Supabase transaction-mode limits](https://supabase.com/docs/guides/database/connecting-to-postgres#transaction-mode-limitations)
4. Seek separate Vercel approval after packaging review. Verify a clean deployment artifact includes the CA and excludes review SQL and secrets. Configure explicit public mode with only its runtime secret and then measure preview cold starts and latency. Keep staff activation separate.

## Files changed

- [src/public-app.module.ts](../src/public-app.module.ts)
- [src/main.ts](../src/main.ts)
- [src/config/environment.ts](../src/config/environment.ts)
- [src/database/database.service.ts](../src/database/database.service.ts)
- [test/unit/environment.spec.ts](../test/unit/environment.spec.ts)
- [test/postgres/phase6b-public-role.spec.ts](../test/postgres/phase6b-public-role.spec.ts)
- [docs/phase6b-sql-review/public-runtime-roles.sql](phase6b-sql-review/public-runtime-roles.sql)
- [docs/phase6b-sql-review/public-runtime-access.sql](phase6b-sql-review/public-runtime-access.sql)
- [docs/phase6b2-public-runtime-readiness.md](phase6b2-public-runtime-readiness.md)

Local generated build outputs and private fixture/verification receipts are outside the source changes. The React frontend, approved migration SQL, and existing staff implementation were untouched. There was no deployment or remote provisioning.
