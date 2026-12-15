# Phase 5B-2 backup and restore verification

The encrypted backup is stored outside both project repositories and deployment directories, under an NTFS directory restricted to the current Windows account.

| Item                     | Evidence                                                                                                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backup location          | `C:/Users/ntkr3/AppData/Local/HeriTejPulseBackups/supabase-dev-2026-12-10-61cb837e/heritej-pulse-dev-scoped.dump.dpapi`                                                                                                             |
| Source snapshot          | 10 December 2026 at 06:35:08 IST (01:05:08 UTC), Supabase PostgreSQL 17.12. Exported read-only repeatable-read snapshot shared by the source count inventory and pg_dump.                                                           |
| Transport                | Direct IPv6 returned `ENETUNREACH`. Supavisor session pooler on 5432 passed libpq `verify-full` with the verified CA and read-only identity probe. The temporary account-restricted passfile was removed when the export completed. |
| Format and tool versions | PostgreSQL custom-format archive. Official `pg_dump`, `pg_restore` and `psql` **18.1**. Dump exit 0, zero warnings. Archive signature and `pg_restore --list` passed with 438 entries.                                              |
| Original archive         | 305,313 bytes, SHA-256 `9dd82d84b10d3d779ee7ee6150b2f91ad414f59765f3e6ef989b9e39e82c360d`                                                                                                                                           |
| Encrypted archive        | 305,542 bytes, SHA-256 `f4c1b977141d42ae1d7ca636187bf5a94b4599c936e11206bef233e00bbb6a79`                                                                                                                                           |
| Encryption               | Windows DPAPI CurrentUser. Decryption reproduced the original archive SHA-256 before restore. Retain access to this Windows profile for recovery. This verification does not establish off-machine access to the DPAPI key.         |

## Included and excluded

The archive includes `public`, `heritej`, `auth`, `storage`, and `extensions` as schema selections. It preserves the scoped schema/data and source ownership/ACL entries present in the archive. The source snapshot contained no application rows in `heritej` or `public`. Auth contained 85 migration ledger rows and zero users, identities or sessions. Storage contained 82 migration ledger rows and zero buckets or object metadata rows.

The database-only backup excludes Realtime, Vault, GraphQL, PgBouncer and system schemas outside the selection, as well as publications, subscriptions, cluster roles/passwords, signing keys, hosted settings, and Storage object binaries. Schema-selected pg_dump did not include extension installation DDL. Record the versions from the preflight and supply a matching extension baseline before attempting recovery. This is a scoped development backup. Recovery of an entire hosted Supabase project or a restore directly into an older PostgreSQL 17 environment was not tested. [PostgreSQL pg_dump version and schema behavior](https://www.postgresql.org/docs/18/app-pgdump.html) · [Supabase backup scope](https://supabase.com/docs/guides/platform/backups)

## Disposable restore

A direct unmodified restore to stock PostgreSQL 18.1 failed at Supabase's column option `pg_attver`; the local transaction was rolled back. The verified restore retained the original encrypted archive and used a separate local-only SQL projection with these changes:

1. Supplied the matching `pgcrypto` 1.3, `pg_stat_statements` 1.11 and `uuid-ossp` 1.1 baseline. Omitted the duplicate `extensions` schema creation in the restore list because the baseline had already created it.
2. Omitted source owner/ACL replay on the isolated workstation cluster. Used local placeholder roles where needed.
3. Removed **366** scoped Auth/Storage `ALTER COLUMN ... SET (pg_attver=...)` statements from the local SQL projection. Retained schemas, data, tables, constraints, indexes and ordinary column definitions.
4. Restored with `psql` in a single transaction over verified loopback TLS. Exit **0**, with zero warnings. Compared the result to the same source snapshot.

The comparison matched five schemas, all **37 table counts**, 136 constraints, 139 indexes, 83 routines, extension versions, scoped relation types and flags, and zero scoped policies. Both managed migration ledgers and the empty account/object tables matched. A separate clone of the restored database successfully rehearsed all three checked-in migrations in order under a local role with the relevant migration privileges. It produced 13 application tables, all with RLS enabled.

The encrypted backup, checksums, archive catalog and verification evidence remain in the private directory. The temporary plaintext restore copy and stopped disposable database directories also remain under that same account-restricted path because the execution policy blocked cleanup. Do not include those working copies in backup transfers or deployment packages. For another authorized restore, decrypt to a new private working file on the same Windows profile, check its SHA-256 above, and restore only to a newly identified disposable database. Account for the extension bootstrap and local `pg_attver` compatibility step when using stock PostgreSQL.
