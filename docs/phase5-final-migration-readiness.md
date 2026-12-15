# Phase 5B-2 final migration readiness

**GO to seek separate approval for the three Supabase development migrations.** The target was positively identified, the existing schema and Auth foreign-key prerequisites passed inspection, the encrypted backup was recoverable within the documented scope, and the migration chain passed on a disposable clone of the restored target. No remote migration or role provisioning was performed.

**Hosted API activation remains NO-GO with the current runtime configuration.** The port-6543 credentials are for the elevated migration operator. An approved least-privilege runtime login, verified grants and an approved endpoint/runtime check are still required before app exposure. Separate approval is required for any Vercel deployment or frontend integration.

## Reviewed migration chain

| Order | File directory                  | SHA-256 of migration.sql                                           | Compatibility                                                                                                                                                        |
| ----- | ------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `20261209000100_identity_rbac`  | `da4983daacf82b908c7d0cc87487453a217aed406bcef2d669c8c1e358b53fba` | Existing empty `heritej` schema and accessible `auth.users.id` are compatible.                                                                                       |
| 2     | `20261210000100_public_content` | `7319ab5e528db3c1b316fed36dfab4caab5c503cf6bd85afa58e8b00673ef1a7` | Creates the public content tables, taxonomy, media, FTS, and RLS in the private schema. No observed collisions.                                                      |
| 3     | `20261210000200_public_website` | `3a16b95f08c9229a0500cbf0a6d180351f8db957d39ddc6da97521387b83d0a6` | The observed target has no content slate or `archive` conflict. The third migration's generated search vector and index rebuilt successfully in the recovered clone. |

Migration history on the target is absent. The observed target already contains the managed roles needed by the three migrations. Local PostgreSQL 18.1 verification used the dump of source PostgreSQL 17.12 and a compatibility projection for vendor-specific column options. Exact hosted ownership, ACLs, managed storage/identity behavior, locale, physical PostgreSQL configuration, and full-project recovery are outside that verification. The planned DDL is limited to `heritej`, with the external Auth foreign key and no planned write to `auth.users`.

## Gates before any remote change

1. Obtain explicit approval for precisely the three migration files above. Recheck the intended project identity, strict session-pooler TLS, PostgreSQL version, schema/history, Auth privileges, hosted disk headroom and the absence of conflicting objects. If data or schema state changed after the snapshot, take and verify a fresh backup before proceeding.
2. Confirm access to the encrypted backup and its Windows profile, archive hashes and scoped recovery record. If the migration scope expands to provider-managed settings or Storage, verify the broader recovery plan before approval.
3. Apply the reviewed chain in order only after approval. If an individual migration fails, inspect transactional rollback and Prisma history before a retry. Prefer a reviewed forward correction after a committed migration. See the [migration runbook](migration-runbook.md).
4. Separately authorize and review the dedicated runtime role and grant scripts. Verify the effective role, browser-role denial, RLS and public-data SELECT-only permissions before enabling the hosted backend. Do not use the current migration login for API exposure.
5. Validate migration records, tables, constraints, indexes, Auth FK, restricted read grants and API behavior. Check readiness and anonymous published reads against the reviewed role, plus negative visibility and staff authorization. An initially empty public catalog is expected. Privileged Auth provisioning, Storage changes and deployment remain separate approvals.
