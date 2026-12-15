# Phase 6B.5 public URL policy and Supabase TEMP decision

**15 December 2026 IST · PARTIAL · Hosted provisioning NO-GO**

The fifth migration, public startup gate, and independent SQL catalog verifier passed disposable rehearsals. Existing public API and SQL field names are preserved. The project has no approved Supabase-managed TEMP dependency and restoration roster, so the strict gate still blocks hosted provisioning. This phase made no hosted changes. The frontend stayed read-only.

## Public source URL contract

The policy applies to `content.public_metadata.source.url` in the generated public document, where the source already has a valid label. It accepts a JSON string containing an absolute HTTPS URL. A rejected URL is omitted from the document, with the source label retained and the existing HTTP contract returning a null URL. Other URL fields, including event map, organizer, and Storage media links, are outside this policy.

| Component | Accepted and canonicalized |
| --- | --- |
| Entire value | 1–1,024 input bytes, printable non-space ASCII, with no leading or trailing trim and no backslashes. The output uses `https://`. |
| Authority | DNS name up to 253 characters, with dot-separated labels of 1–63 characters using ASCII letters, digits, and interior hyphens. The final label is 2–63 letters. Lowercase the host and omit an explicit `:443`. Reject other ports, userinfo, trailing dots, single labels, IP literals and shorthand, Unicode, `xn--` labels, known internal suffixes, listed DNS aliases for local addresses, and listed redirector domains or their subdomains. |
| Path | Empty, root, or a slash-delimited sequence of nonempty segments, with an optional final slash. Each segment starts with an ASCII letter or digit and allows up to 160 tokens from ASCII letters, digits, `._~-` and encoded space `%20`. Preserve case, slash placement, and permitted encoding. Reject dot segments, repeated slashes, other escapes, recognizable redirect/auth/account/share routes, and selected high-risk opaque, hexadecimal and JWT-like segments. |
| Query | Optional. If present, allowed only on exact case-sensitive paths `/PressReleasePage.aspx` and `/PressReleseDetailm.aspx` at `pib.gov.in` or `www.pib.gov.in`. Require `PRID` as 1–10 positive decimal digits with no leading zero. Optional `lang` and `reg` each take 1–2 positive decimal digits with no leading zero. Names use canonical spelling and must be distinct under ASCII case-folding. Preserve accepted order and values. |
| Fragment | Optional, 1–48 characters, matching `[A-Za-z][A-Za-z0-9-]{0,47}`. Reject hyphen-delimited security-sensitive labels such as `token`, `signature`, `session`, `credential`, `redirect` and `private`. Retain accepted fragments exactly. Empty fragments, encoded payloads, script punctuation, whitespace and nested URLs fail. |

Unknown, noncanonical, encoded or duplicate query parameters reject the full URL, including tokens, signed and expiring parameters, tracking parameters and nested redirect destinations. The database preserves routing semantics by avoiding value decoding, parameter sorting and parameter removal. The PIB rules are grounded in its published desktop and mobile release routes. [Desktop release](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2288292&lang=1&reg=3) · [Mobile release](https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2347694&lang=2&reg=48) · [WHATWG URL Standard](https://url.spec.whatwg.org/)

| Accepted input | Projected result |
| --- | --- |
| `HTTPS://WWW.PIB.GOV.IN:443/PressReleasePage.aspx?reg=3&PRID=2288292&lang=1#section-2` | `https://www.pib.gov.in/PressReleasePage.aspx?reg=3&PRID=2288292&lang=1#section-2` |
| `https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2347694&lang=2&reg=48#references` | Input preserved |
| `https://www.unesco.org/en/articles/world-heritage#history` | Input preserved |
| `https://www.unesco.org/en/articles/world%20heritage` | Input preserved |

| Rejected input | Reason |
| --- | --- |
| `http://www.unesco.org/en/articles/history` | Requires HTTPS |
| `https://editor@www.unesco.org/history` | Userinfo |
| `https://127.0.0.1/history`, `https://[::1]/history`, `https://169.254.169.254/history` | IP authorities |
| `https://www.unesco.org./history`, `https://www.unesco.org:444/history` | Noncanonical or unapproved authority |
| `https://bit.ly/some-source`, `https://www.unesco.org/redirect/history` | Recognizable redirector or redirect route |
| `https://www.unesco.org/articles?id=42` | No query contract for that route |
| `https://www.pib.gov.in/PressReleasePage.aspx?PRID=42&prid=43` | Case-equivalent duplicate and noncanonical spelling |
| `https://www.pib.gov.in/PressReleasePage.aspx?%50RID=42` | Encoded query name |
| `https://www.pib.gov.in/PressReleasePage.aspx?PRID=42&utm_source=sample` | Unapproved tracking parameter |
| `https://www.pib.gov.in/PressReleasePage.aspx?PRID=42&redirect=https://sample.org` | Nested redirect destination |
| `https://www.unesco.org/article?X-Amz-Signature=fixture` | Unapproved signed URL |
| `https://www.unesco.org/article#token-fixture`, `https://www.unesco.org/a%2fb` | Sensitive fragment marker or encoded delimiter |

### Redirect and editorial limits

An accepted string can still resolve to a private IP, lead to a redirect or contain confidential text with an ordinary-looking spelling. The sanitizer does no DNS resolution, outbound fetch, or content inspection. Editorial approval remains required for the intended destination and every public field. [Deterministic fixture matrix](../test/postgres/public-source-url-v2.fixture.json)

A future publisher-side check could run in an isolated egress service. Validate HTTPS and every DNS result at each hop, reject special-purpose or internal addresses under the egress policy, and connect to an approved resolved address while retaining the hostname and certificate check. Resolve redirect targets as fresh inputs and stop at a fixed hop limit. Send no cookies, credentials or authorization headers. Limit request time, response bytes and concurrency. Record reviewed destination, hop and time evidence without logging rejected secret-bearing inputs. Revalidate after edits, periodic expiry or a recorded redirect change. Keep the database projection deterministic and fail closed upon a publisher-side check failure if this becomes a publication requirement. [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)

## Sanitizer dependency review and migration choice

In the fourth migration, `url_v1` feeds `metadata_v1`, which supplies both `document_v1` and the public search expression. Changing any of those functions in place would risk changing stored values or diverging from the rehearsed artifact. The fifth adds private immutable `url_v2(jsonb)` and `document_v2(jsonb,jsonb,jsonb,boolean,boolean)`. The latter reuses the v1 public document and replaces only its existing source URL, using the original metadata as the candidate URL input. The generated `public_document_v1` column keeps its name and type. Its expression now calls `document_v2`. No separate metadata version is needed. Private ACLs are validated before the generated expression is replaced.

Folding the change into a revised fourth migration would save a content rewrite and one rollout step on the current hosted baseline. It would supersede a checksum already applied in disposable databases and require proof that all other rehearsals can be discarded or safely reconciled. The separate fifth preserves the original bytes and history, keeps the candidate review boundary clear and supports upgrading environments already at v1. Its price is another content-table rewrite and associated lock and index work.

| Migration | SHA-256 | Status |
| --- | --- | --- |
| `20261209000100_identity_rbac` | `da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba` | Deployed baseline, before and after equal |
| `20261210000100_public_content` | `7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7` | Deployed baseline, before and after equal |
| `20261210000200_public_website` | `3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6` | Deployed baseline, before and after equal |
| `20261214000100_public_projection_v1` | `22957a92e04344840737c158483a3435c8dd9e8ef3944640b1b48cae359fe0eb` | Fourth local-only candidate, before and after equal |
| `20261215000100_public_source_url_v2` | `3d355491644aed386905c77354477d07d1cc6f4d01fe9276e422c189715c752e` | Fifth local-only candidate, new |

The updated Prisma schema SHA-256 is `8e70947250cd5e1ae0cd637ff3445d3d046d1070597333b373054fc4f4661006`. The Prisma config SHA-256 remains `942ee75eaa5954d767e7424e84e941075ecf85124bdba6e2ffe18f5a6387d19b`. The catalog verifier fingerprints the new migration and routines. Function body SHA-256 values are `564d2ab62d1e60911b0d73e726f0e498109c9f9b2784fd8294cb8234a5c4d321` for `url_v2` and `e1a83044bf205015ca878af8530ba337a05f46ae7bf074ca24b7fb33ebef815d` for `document_v2`. [Fifth migration](../prisma/migrations/20261215000100_public_source_url_v2/migration.sql)

### Disposable migration and catalog evidence

PostgreSQL 18.1 was available and used on a new loopback-only cluster with synthetic rows. These tests supplement the earlier hosted PostgreSQL 17.12 baseline observation. The v2 generated-expression alteration still requires distinct validation on PostgreSQL 17.12 before hosted execution. PostgreSQL 17 documents the stored-value rewrite for `SET EXPRESSION`. [PostgreSQL 17 ALTER TABLE](https://www.postgresql.org/docs/17/sql-altertable.html)

| Rehearsal | Result |
| --- | --- |
| Clean install | All five files applied in 1.884 s. Prisma status current, modeled diff empty, and independent catalog accepted the candidate without runtime roles. |
| Empty Phase 6A upgrade | Fourth and fifth applied in 1.431 s. Generated expression and both new body fingerprints matched. |
| Populated Phase 6A upgrade | Fourth was applied first. The fifth took 11.653 s with 1,500 content and 400 event rows. All row counts were preserved. A PIB link absent under v1 appeared under v2 after backfill. Prisma status current, modeled diff empty, and the read-only catalog accepted the database with the reviewed runtime ACL. |
| Rollback | An unexpected default function grant aborted the fifth. Four migrations remained completed, the disposable Prisma ledger recorded the failed attempt, both new routines were absent and the v1 generated expression remained. |
| Catalog negative control | Temporarily marking `url_v2` STABLE was rejected as a function fingerprint mismatch. Restoring IMMUTABLE restored verified state. |

A concurrent reader held `AccessShareLock`. The fifth waited for `AccessExclusiveLock`, then acquired it. The reader was released at 1.572 s and deployment finished about 10.082 s after release. The content heap relfilenode changed from `20778` to `27082` and relation totals changed from 166,518,784 to 166,436,864 bytes. Events stayed at heap node `26792` and 1,556,480 bytes. The catalog confirmed valid indexes, including the public GIN, and constraints. Schedule and budget for a content rewrite, index rebuild, and lock wait if approved. Local times and relation sizes provide no hosted timing or capacity guarantee. [Catalog verification](phase6b4-sql-review/catalog-verification.sql)

## Effective public SQL allowlist

The exact effective column set is 77 grants across nine `heritej` tables for `heritej_public_api` and 20 across six tables for `heritej_public_media_reader`. The reader is a NOLOGIN principal. Database CONNECT and scoped schema USAGE support the approved reads. The isolated media helper is the sole approved callable application function. PostgreSQL system catalog functions and standard schema access remain available under PostgreSQL's own rules.

| Table | Public API | Media reader |
| --- | --- | --- |
| `content_categories` | `id`, `name`, `slug`, `description`, `display_order`, `is_active` | `id`, `is_active` |
| `content` | `id`, `type`, `presentation`, `title`, `slug`, `summary`, `author_name`, `category_id`, `cover_media_id`, `status`, `published_at`, `seo_title`, `seo_description`, `featured`, `subtitle`, `read_time_minutes`, `region_slug`, `public_document_v1`, `public_search_vector_v1` | `id`, `category_id`, `cover_media_id`, `status`, `published_at` |
| `events` | `id`, `slug`, `title`, `summary`, `public_details_v1`, `category_id`, `cover_media_id`, `status`, `published_at`, `restricted`, `lifecycle`, `featured`, `access`, `mode`, `venue_name`, `state_slug`, `state_name`, `city_slug`, `city_name`, `public_address`, `map_url`, `organizer_name`, `organizer_website` | `id`, `category_id`, `cover_media_id`, `status`, `published_at`, `restricted` |
| `content_media_assets` | `id`, `bucket`, `object_path`, `mime_type`, `alt_text`, `caption`, `credit`, `width`, `height`, `is_public` | `id`, `is_public`, `bucket` |
| `content_media` | `content_id`, `media_id`, `role`, `position` | `content_id`, `media_id` |
| `event_sessions` | `id`, `event_id`, `title`, `kind`, `starts_at`, `ends_at`, `time_zone` | — |
| `event_media` | `event_id`, `media_id`, `position` | `event_id`, `media_id` |
| `content_category_links` | `content_id`, `category_id` | — |
| `content_event_links` | `content_id`, `event_id`, `position` | — |

Both the public startup gate and SQL verification compare effective privileges in both directions against the manifest. This catches added and missing columns, even on newly added application tables, and rejects effective table-wide SELECT, writes, grant options, unapproved sequence access, database or schema CREATE, TEMP, unexpected memberships, ownership, and unreviewed application function access. The independently run SQL catalog test also checks exact RLS roles and predicates, excludes additional policies, and fingerprints constraint, index, generated dependency, projection ACL and function state. The provider Auth and Prisma history remain outside the runtime grants. The media helper is pinned to the RLS-bound NOLOGIN owner, approved search path and fixed code. [Access draft](phase6b-sql-review/public-runtime-access.sql) · [Shared SQL verifier](phase6b-sql-review/public-runtime-privilege-check.sql) · [Startup verifier](../src/database/public-runtime-privileges.ts)

The local role and access drafts both applied twice, and final catalog verification passed. With PUBLIC TEMP present, the access draft refused to provision. Both the access draft and read-only catalog verifier also rejected injected API and reader columns, a new table exposed through PUBLIC, a new default PUBLIC function, an unreviewed definer function, an extra PUBLIC publication policy, inherited raw JSON access, and an unexpected media-reader membership. Final verification passed after synthetic changes were removed. Database startup tests exercised credential identity, TEMP and injected privilege regressions separately.

## Public search and API privacy

The indexed text comprises the public title, summary, subtitle, author name, sanitized paragraph/heading/quote body text and sanitized source label. Categories scope queries and hide content on deactivation through RLS with no category names added to the text vector. Other sanitized metadata, private notes, rejected JSON keys, raw URL text and its parameters are excluded from the index. The fifth migration changes no vector expression. All 1,500 populated vectors retained the same aggregate digest, `ed0657e17c701e595484d6c3439c1428`.

SQL and HTTP fixtures covered private text and malformed metadata, URL queries and fragments, scheduled and draft content, restricted events, category deactivation, media visibility, cross-links, pooled reuse and the next read after takedown. A structurally allowed public string can still carry editorially sensitive material. Publication review must confirm the intended disclosure, and independently public media objects require their own withdrawal process. [Restricted-role test](../test/postgres/phase6b-public-role.spec.ts)

| Verification | Result |
| --- | --- |
| TypeScript and ESLint | Passed |
| Prisma format check, validation and 7.10.1 client generation | Passed |
| Unit / HTTP / PostgreSQL | 67 / 73 / 148 passed, 288 total across 12 suites. The PostgreSQL total includes 132 restricted-role tests, of which 69 are URL fixtures. |
| Independent catalog and provisioning review | Passed in final clean and provisioned local states, with expected refusal on synthetic regressions. |
| Production NestJS compilation | Passed |
| Compiled public-mode smoke | Readiness, projected URL, sanitized detail, event takedown and absence of staff routes passed using the restricted login. SCRAM accepted the synthetic login and refused an invalid password. |

## Supabase TEMP options

The inherited read-only snapshot at **09:21:54 IST on 15 December 2026** covered `heritej-pulse-dev` (`bwzxffzzvjlncuxutffy`), Mumbai, PostgreSQL 17.12. It showed three completed migrations, 13 RLS-enabled application tables, zero application policies, and neither proposed runtime role. All 30 observed roles had effective TEMP. Removing the PUBLIC grant alone would remove it from 27 roles, seven of them LOGIN-capable. The database owner and `dashboard_user` have existing direct grants. `supabase_admin` retains it through superuser status. Sampled telemetry showed no matching top-level TEMP DDL. Managed and nested operations and workloads outside the sample remain unresolved. PostgreSQL adds grants from PUBLIC to individual grants, so a per-role revoke cannot remove effective TEMP by itself. [Phase 6B.4 evidence](phase6b4-final-migration-and-privilege-impact.md) · [PostgreSQL privilege rules](https://www.postgresql.org/docs/17/ddl-priv.html)

| Consideration | A. Revoke PUBLIC TEMP with justified grants | B. Keep PUBLIC TEMP and revise threat model | C. Separate public-read database or project |
| --- | --- | --- | --- |
| Security and credentials | Retains the strict gate and isolated runtime credential. The public credential still shares database resources with the source. | Isolates the login and preserves column ACLs and RLS. Permits temporary relations and their resource consumption. Requires an explicit threat-model and guard change. | Independent public credential and ACLs. No source, operator, Auth or staff credentials in the public process. Confirm a supported database where effective TEMP can be denied independently. |
| Compatibility and operational risk | Managed-service and future-role dependencies are unresolved. A shared change could disrupt Auth, Storage, Supavisor, Realtime, ETL, replication, cron, dashboard or maintenance. | Preserves today's shared TEMP ACL. Its effect on pool and database resource exposure requires new acceptance criteria. | Source ACL can stay intact. Destination service features, TLS/connection mode, quotas and ACL support require independent confirmation. Adds infrastructure and recovery paths. |
| Complexity, costs and free-tier feasibility | In-place ACL change plus provider/staging testing, maintenance and monitoring. No new database required. Feasibility depends on provider support and plan access to a representative staging environment. | In-place implementation and ongoing controls. No second database required. Feasibility depends on quotas and acceptance of the retained risk. | Adds a separate database or project plus publication, routing, monitoring and recovery. Additional compute, storage and egress may apply. Free-tier feasibility is conditional on available projects and actual quotas. |
| Latency and synchronization | Same source database and consistent RLS after the source transaction commits. | Same query path and next-read takedown under RLS. | Public reads can be local to the destination. A publish/withdraw consistency fence and replication lag handling add latency or downtime during failures. |
| Takedown and rollback | Disable the runtime and restore captured ACLs if a managed service regresses. Check job health and reconnections. | Stop public traffic or disable the runtime credential, then restore the gated code before any later rollout. | Fail closed on an uncertain active revision, revoke public access if needed, reconcile destination against source, and reopen from a verified revision. Revoking a published route must not republish an older snapshot. |

Quota and architecture feasibility are conditional. No pricing or managed-service compatibility is asserted. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase database size](https://supabase.com/docs/guides/platform/database-size)

### Recommendation and provider evidence

Keep the strict TEMP gate. A is an in-place option only after Supabase-supported evidence or equivalent hosted staging tests establish the required role roster, future-role behavior and rollback. B requires explicit acceptance of a revised threat model. If A cannot be demonstrated, C is the recommended fallback to evaluate.

For C, publish versioned snapshots containing only reviewed projections, search documents and approved media references. A separately scoped publisher should stage and verify the projection, then switch the destination revision atomically. To preserve immediate withdrawal consistency, confirm a takedown only after the public fence has blocked the retiring revision, including detail, search, cross-links, cached responses and media references. Require a request-time active revision check and fail closed during inconsistent or unavailable fence state. Exercise outage and replay tests before relying on the withdrawal path. Previously copied or directly public Storage objects need a separate control. A publishing operator held to separate credentials and a controlled source read scope can reconcile the destination without giving the public API source access.

The support draft asks for a supported ACL model, required roles and workers, future-role behavior, staging and rollback guidance, and alternatives. It is a local draft and awaits approval before submission. [Provider support request](phase6b5-supabase-temp-support-request.md)

## Files changed

- [prisma/migrations/20261215000100_public_source_url_v2/migration.sql](../prisma/migrations/20261215000100_public_source_url_v2/migration.sql)
- [prisma/schema.prisma](../prisma/schema.prisma)
- [src/database/database.service.ts](../src/database/database.service.ts)
- [src/database/public-runtime-privileges.ts](../src/database/public-runtime-privileges.ts)
- [test/postgres/phase6b-public-role.spec.ts](../test/postgres/phase6b-public-role.spec.ts)
- [test/postgres/public-source-url-v2.fixture.json](../test/postgres/public-source-url-v2.fixture.json)
- [docs/phase6b-sql-review/public-runtime-access.sql](phase6b-sql-review/public-runtime-access.sql)
- [docs/phase6b-sql-review/public-runtime-privilege-check.sql](phase6b-sql-review/public-runtime-privilege-check.sql)
- [docs/phase6b4-sql-review/catalog-verification.sql](phase6b4-sql-review/catalog-verification.sql)
- [docs/phase6b5-supabase-temp-support-request.md](phase6b5-supabase-temp-support-request.md)
- [docs/phase6b5-url-policy-and-temp-decision.md](phase6b5-url-policy-and-temp-decision.md)

## Remaining risks and separate approvals

1. Approve the final publication URL contract and the fifth candidate with its checksum. The fourth checksum is preserved.
2. Obtain provider-supported TEMP evidence or equivalent hosted staging results and PostgreSQL 17.12 migration compatibility evidence. Confirm the runtime target and rehearse locking, capacity and rollback before requesting hosted execution.
3. If choosing A, approve the exact shared TEMP ACL change and each managed-role restoration grant. If choosing B, separately approve the revised threat model and guard change. If choosing C, separately approve the architecture, publication, withdrawal and rollback design.
4. Approve any hosted migration execution and order separately from candidate review.
5. Approve runtime role provisioning, scoped access and credential issuance separately. Preserve strict TLS verification and separate the migration session pooler from the public runtime transaction pooler.
6. Approve any Vercel deployment separately after the preceding checks.

No hosted migrations, ACL changes, administrator creation, credential provisioning, Supabase Auth or Storage changes, Vercel changes, or deployment took place.
