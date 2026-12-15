# Phase 6B.3 public runtime security blocker resolution

**Local implementation passed on 14 December 2026. Hosted provisioning remains at the approval checkpoint.** The public login in the disposable database read versioned, sanitized projections without SELECT on raw content, raw event details, or the original search vector. The separate TEMP blocker remains on Supabase. This phase reused the Phase 6B.2 hosted ACL snapshot and made no remote connection or change. [Hosted baseline](phase6b2-public-runtime-readiness.md)

## Public read architecture

| Option | Freshness, isolation and operational cost |
| --- | --- |
| Projection tables maintained on publication | Strong base-table isolation and independently indexable rows. Requires writers or triggers to maintain change, takedown, relation and retry behavior across copies. An asynchronous publisher risks serving a withdrawn revision. A model of separate editorial and published revisions would need its own workflow decision. |
| Restricted views | Fresh in the caller's snapshot and avoids storing a second JSON value. A security-invoker view still needs base privileges for the inputs. A view that masks the base columns would need a deliberately privileged view owner, carefully enforced row visibility and reviewed mappings. It would also project on reads and require a separate search plan. [PostgreSQL view privileges](https://www.postgresql.org/docs/17/sql-createview.html) |
| Stored public columns generated from versioned allowlists | **Selected.** Source row and projection update together. Existing RLS controls both. A separate column ACL permits the derived values without exposing their inputs. No new runtime owner, writer or table, and the approved Prisma model and migrations stay intact in the working tree. The cost is extra storage and write-time projection work, a table rewrite during initial installation, and a new GIN index. [PostgreSQL 17 generated columns](https://www.postgresql.org/docs/17/ddl-generated-columns.html) |

### Publication lifecycle

1. The existing owner or future separately approved editorial writer edits the source row. The stored generated columns call immutable v1 projectors. The projectors include only explicitly supported fields, validate JSON types and nested inputs, and exclude unknown keys, unsupported blocks, malformed entries and unsafe links from the public result. The original editorial value remains private. Scheduled and published rows are checked for a valid generated public envelope. An editor cannot write the generated result directly.
2. Eligible rows become visible through the existing publication RLS. Content requires published status, a publication time at or before the snapshot, and an active primary category. Events also require `restricted = false`. The same-snapshot relation and media policies enforce eligibility for linked content, grouped categories, events, sessions and assets. A draft or scheduled row may have computed columns for the editor's write, and the public login cannot read that row.
3. A new request sees a committed edit, publication, unpublication, category deactivation or restriction immediately. An in-flight repeatable-read transaction retains its consistent snapshot. The same state change hides ineligible search rows and cross-links, and hides media metadata when the asset loses its last eligible parent. Existing public Storage URLs and cached binaries are outside this database guarantee.
4. In public mode Prisma selects ordinary scalar and relation data without the raw fields. The service reads projection values by the selected IDs in the same transaction, batches summary metadata, and passes the values into the existing HTTP projectors. Missing projection data fails closed. Development and staff composition retain the existing Prisma/legacy read path. Public search uses only `public_search_vector_v1`. The vector is generated from the sanitized body and metadata source label, plus the existing public title, summary, subtitle and byline. Draft block text, private note fields and raw editorial or rejected metadata do not enter the public vector.

### Version 1 publication contract

| Source | Exposed representation and validation |
| --- | --- |
| `content.body` | Ordered recognized paragraph, quote, heading, image and figure blocks. Text must be a string with permitted control characters. Headings receive a bounded slug anchor and supported level. Image references use canonical media UUIDs. Other block types and malformed input are discarded. |
| `content.public_metadata` | Known issue label/month, location, author bio/portrait reference, public source label/path and bounded tags. Takeaways appear only on editorials. A homepage video reference appears only on Visual Stories. Nested unknown properties and malformed values are discarded. Source URLs must be HTTPS public paths without credentials, query strings or fragments. Unsupported source URLs are omitted, so the HTTP source label can remain present with a null URL. |
| `content.visual_sections` | Only Visual Stories expose supported text, quote, fact, gallery, process, timeline, hotspot and FAQ sections. Inputs are validated for shape, IDs, text bounds, media-reference format, hotspot coordinates and required entry fields. Empty groups with no valid entries are excluded. |
| `events.public_details` | Heading, paragraph, FAQ and schedule note blocks with typed public text and bounded fields. Malformed and unsupported blocks are excluded. |

All approved text fields must contain approved public copy. Structural validation cannot classify a private fact placed inside a legitimate paragraph or caption. The v1 media references are public placement pointers. Actual asset rows, paths and cross-links still require visible parents and eligible media, and HTTP resolves only approved placements. A leaked database login may see an allowed UUID pointer, including one whose media row is unreadable. Editorial workflows must keep private identifiers outside allowed public fields. The conservative source URL rule can suppress links that need public query parameters or fragments. Review such links before rollout and add explicitly approved forms to a new allowlist version if needed.

## Database change and RLS

The [projection migration draft](phase6b3-sql-review/public-projection-v1.sql) is a one-shot transaction outside the Prisma migration directory. It adds:

- A private `heritej_projection` schema with v1 immutable, invoker-rights validation functions and explicit PUBLIC revocation.
- Stored `heritej.content.public_document_v1`, `heritej.content.public_search_vector_v1`, and `heritej.events.public_details_v1` columns.
- Two publication-envelope checks and a partial GIN index on the projected content search vector.

The draft keeps the original four JSON columns and original search index and vector for existing writers and development callers. The [updated access draft](phase6b-sql-review/public-runtime-access.sql) retains the existing 12 public/media policies, revokes direct legacy JSON/vector ACLs from the API login, and grants SELECT on the three generated columns and the approved scalar inputs. It rejects inherited legacy column SELECT, regardless of a direct revoke, and keeps sanitizer access outside the runtime roles. The media helper retains its scoped NOLOGIN owner and role-specific RLS. The startup verifier checks for the three stored columns with RLS and effective SELECT, and denies the login if any old JSON/vector column is readable. There is no public fallback to editorial columns. [Database startup verification](../src/database/database.service.ts) · [Projection reader](../src/modules/public-content/public-read-model.ts)

The three Phase 6A migration files, `prisma.config.ts`, and `prisma/schema.prisma` retain the verified SHA-256 hashes. The existing baseline fixture still returns Prisma diff exit 0. Before proposing the fourth migration for remote approval, integrate the additive SQL and its modeled objects into a reviewed migration/configuration proposal so Prisma drift calculations account for the new columns, index and objects. Preserve the current migration history and checksums. Changes to a deployed immutable projector need a new version and an explicit recomputation/backfill plan. Stored rows do not refresh merely because a function body was replaced. Verify required sanitizer and generated-vector function rights when an editorial writer is authorized.

## TEMP decision

Phase 6B.2 recorded effective PUBLIC CONNECT and TEMPORARY on hosted PostgreSQL **17.12**, with no PUBLIC database CREATE. A grant to PUBLIC reaches a new login even with NOINHERIT. A direct REVOKE from one role cannot override it. [Hosted ACL evidence](phase6b2-public-runtime-readiness.md) · [PostgreSQL 17 privilege rules](https://www.postgresql.org/docs/17/ddl-priv.html)

| Option | Impact, gate and rollback |
| --- | --- |
| **A. Revoke PUBLIC TEMP and explicitly grant required roles** | Preserves the current startup gate. A single approved database ACL transaction can give direct TEMP to a validated list, then revoke PUBLIC TEMP. The change affects every login and managed execution role that currently depends on PUBLIC. Inventory actual direct and inherited access plus Supabase service/job requirements, rehearse on a provider-equivalent target, and test Auth, Storage, pooler, dashboard and scheduled workflows with representative identities. A failed transaction can roll back. A post-commit rollback restores the exact captured ACL, with the public login disabled before PUBLIC TEMP is restored. Low structural cost and significant operational review. |
| B. Permit inherited TEMP for the public login | Leaves hosted ACLs and provider services intact. The SQL and startup guards would need an explicit exception. Temporary objects introduce workspace, session and resource-use risks through a leaked credential. Fixed helper search paths reduce name shadowing but cannot prevent temporary DDL. To reverse the exception, disable the public login, restore the gate, and use A or C. Lowest setup cost and a weaker isolation boundary. |
| C. Separate read database or Supabase project | Allows a database with controlled defaults and preserves the current shared target ACL. Requires a separate projection publication path, monitoring, credential separation, operational ownership and a strategy for immediate takedown across the boundary. If the target is another Supabase project, verify its effective defaults rather than assuming them. Rollback disables the new credential and route, keeps the current target intact and reconciles any projections written to the new target. Highest implementation and operating cost. |

**Recommendation:** Pursue A only after the managed-role dependency and restoration list is verified and separately approved. Local success establishes the PostgreSQL ACL behavior, not the impact on Supabase-managed services. If that evidence cannot be obtained, leave the hosted gate in place and evaluate C. Option B would require a separate explicit change in the threat model. The current startup gate still rejects TEMP.

## Local implementation and verification

A new loopback-only PostgreSQL **18.1** cluster replayed the three reviewed migrations. The development/staff and public tests ran against separate disposable databases. A populated disposable clone also accepted the additive draft, generating documents and vectors for **14 existing content rows** and details for **19 existing event rows**. A synthetic SCRAM connection was verified, with a wrong password refused. The fixture cluster was stopped after the checks.

| Check | Final result |
| --- | --- |
| Prisma validation and client generation | Passed with Prisma **7.10.1**. |
| TypeScript and ESLint | Passed. |
| Unit tests | **67 passed** across five suites. |
| HTTP integration tests | **73 passed** across four suites. The initial parallel run exited with Windows process status `0xC0000409` before reporting assertions. The isolated rerun passed. |
| PostgreSQL tests | **71 passed**, comprising 16 existing PostgreSQL tests and 55 restricted-role tests in three suites. |
| Production build and compiled smoke | Passed. The compiled public app served readiness and sanitized detail, honored event takedown, and excluded identity and staff routes. |
| SQL and baseline | Direct legacy grants were removed, an unexpected inherited raw JSON grant caused the access transaction to roll back, the approved bucket policy survived rollback, and reapplication passed. The fixture rejected inherited PUBLIC TEMP and verified selective TEMP restoration to an ordinary synthetic role while keeping TEMP denied to the public login. Baseline-only Prisma diff exited 0. |

The restricted-role suite exercises all 15 public GET routes, eight absent staff/identity routes, raw column and function denial, malformed and private JSON filtering under SQL and HTTP, filtered search, connection reuse, and newly committed edits and takedowns. It checked that a rolled-back edit never entered public search, publication exposes only eligible assets, and a subsequent status/restriction change removes visible session, media and cross-link rows. The production topology was not simulated. Real PostgreSQL 17.12 write-time cost, Supavisor transaction-pool behavior, cold starts and production-scale query/index latency remain after separately approved provisioning. The tests emitted the existing Node VM and node-postgres concurrent-query warnings. [Restricted suite](../test/postgres/phase6b-public-role.spec.ts)

## Proposed remote execution sequence

Each write below requires separate explicit approval. The following order preserves rollback boundaries.

1. **Review and preflight.** Review the versioned public-field contract, the treatment of source URLs, the fourth migration and canonical Prisma drift representation, and the app/code release together. Recheck target identity, pinned session-pooler TLS, three history checksums, live ACLs and role collisions, current capacity and lock exposure, scoped backup and restore evidence, and the approved media bucket. Rehearse rewrite and GIN creation on production-scale data in staging.
2. **Resolve TEMP separately.** Capture the exact database ACL and the approved explicit TEMP roster, including managed service roles that need it. As the authorized operator on the session pooler, grant approved direct TEMP privileges and revoke PUBLIC TEMP in one reviewed transaction. Check effective results before commit. Test provider workflows after commit with the public login still disabled. Stop on unexpected role effects or if the roster is incomplete. If A fails review, choose the isolated read boundary through separate approval.
3. **Apply the approved additive migration once.** Package and hash the reviewed candidate as a new migration with the three existing files unchanged. Verify exactly one pending approved entry, enforce lock/capacity conditions, and run the approved wrapper through `DIRECT_URL` on **5432**. Check the new history record and drift against the updated reviewed model. Verify generated column definitions, owner and schema/function ACLs, two validated checks, valid GIN index, and complete projection/backfill. No public login is needed for this step.
4. **Provision disabled public principals.** Apply the separately approved role draft and strictly scoped access SQL. Verify PostgreSQL 17 creator membership handling and authorize only the necessary operator SET access to the NOLOGIN helper. Recheck no raw/old-vector privilege, no TEMP/CREATE, RLS, protected Auth and staff, helper ownership and cleanup of intermediate CREATE before setting a credential. Set the secret through the approved channel, then enable the API login.
5. **Prove the hosted read path before deployment.** Run strict TLS and an effective-role probe on the Supavisor **6543** transaction pooler. Check direct SQL projection and negative access, repeatable-read behavior, prepared-statement compatibility, connection reuse and application endpoint results. Use approved safe data and avoid inserting fixtures into Supabase. Approve Vercel packaging and deployment separately, with the dedicated public credential and public mode only. [Supabase transaction pooling](https://supabase.com/docs/guides/database/connecting-to-postgres#transaction-mode-limitations)

### Rollback and stopping conditions

- On an ACL or migration error, stop the sequence, retain sanitized receipts, and inspect the actual catalog and migration history read-only. The local projection DDL is transactional. Never mark history applied or roll it back by hand.
- On unexpected managed-service impact from TEMP, disable the public login before restoring PUBLIC TEMP. Restore the captured ACL in a separate reviewed transaction, removing only the direct grants introduced by A where appropriate. Verify provider recovery and effective access.
- On a post-deploy projection or ACL regression, disable the dedicated login or public traffic and revoke its reviewed grants/policies with separate approval. Keep the legacy raw grants closed. The additive columns can stay in place while a reviewed forward migration repairs the issue. Any eventual removal of projection columns, index and functions should be a separate migration after consumers are gone and should preserve the original JSON and migration history.

## Files created or changed

- [Projection migration draft](phase6b3-sql-review/public-projection-v1.sql)
- [Public runtime access draft](phase6b-sql-review/public-runtime-access.sql)
- [Public read-model loader](../src/modules/public-content/public-read-model.ts)
- [Content projection selection](../src/modules/public-content/public-content.projection.ts)
- [Content search SQL](../src/modules/public-content/public-content.queries.ts)
- [Public content service](../src/modules/public-content/public-content.service.ts)
- [Public events service](../src/modules/public-events/public-events.service.ts)
- [Public database startup gate](../src/database/database.service.ts)
- [Restricted-role tests](../test/postgres/phase6b-public-role.spec.ts)
- [This review report](phase6b3-security-blocker-resolution.md)

**Approval checkpoint:** Review the v1 publication contract and rollout migration, confirm whether the validated TEMP roster can make Option A safe, and grant separate authorization before any hosted write. The approved migrations, public-only route composition, existing staff implementation, frontend, Supabase and Vercel were preserved.
