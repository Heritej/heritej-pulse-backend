# Phase 7A.2 database reliability and restricted Events verification

## Timeout and recovery

The original node-postgres pool used one connection and a two-second client read timeout. Against the dedicated loopback PostgreSQL fixture, an owner transaction held an exclusive lock on the synthetic Events table. The client reported a read timeout, while a separate `pg_stat_activity` observer still showed the statement active and waiting on a lock. A follow-up query on the same checked-out client remained queued until the external lock was released. A pool may replace a failed client, so this observation applies to the checked-out connection and does not imply that every pool-level request is necessarily blocked.

Public read transactions, the readiness probe, and the public startup privilege check now run with `SET LOCAL statement_timeout = '1500ms'`. PostgreSQL applies the deadline to each subsequent statement inside that transaction. The two-second client read timeout remains a fallback. The startup check still fails closed, and readiness still performs a connectivity probe. The deadline applies after transaction setup. Per-statement cancellation does not impose a single end-to-end HTTP budget.

Transaction-local settings are cleared on commit or rollback. The existing public read snapshot retains repeatable-read isolation and its transaction-local UTC setting. This design does not depend on session settings surviving transaction pool checkout, and it leaves the database role, TLS and pool-size configuration intact. Verify the full behavior against approved PostgreSQL 17.12 and Supavisor before production activation. [PostgreSQL SET](https://www.postgresql.org/docs/17/sql-set.html) · [PostgreSQL statement timeout](https://www.postgresql.org/docs/17/runtime-config-client.html) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

## Regression design

- Verify the restricted role and a successful query. Run a marked slow statement through the production snapshot helper and assert PostgreSQL SQLSTATE `57014` as carried by the locked Prisma adapter under `P2010`. Check `pg_stat_activity` for the marked statement, then verify the same backend PID can run SQL with the original session setting after rollback.
- Hold a separate fixture lock during a public Events HTTP read. Verify the generic 500 envelope and matching request ID, readiness while the lock is still held, and a successful Events response after releasing it.
- Seed a calendar with ten eligible events and one duplicate session. Verify eight distinct previews, exact distinct counts, overflow retrieval, India/UTC date boundaries, exclusive all-day end, and an empty month. Scheduled, future, unpublished, restricted, cancelled and postponed rows do not pollute calendar counts. Verify the count changes on postponement.
- Exercise upcoming, ongoing and completed schedules. The related card retains the earliest session. The event detail retains the next or ongoing session and falls back to the last completed session. The Events API contracts and selection policy remain unchanged.

Owner writes and lock setup are limited to the disposable fixtures. API requests use the provisioned synthetic `heritej_public_api` login through the real public module. Its startup guard and existing ACL and negative read/write tests are part of the suite.

## Provisional production target

The target is a **Hostinger VPS**, pending account-level confirmation. The intended layout is a Vite production build served as static files by Nginx, with HTTPS, and Nginx proxying public API requests to a persistent NestJS service managed by systemd or PM2. Keep the Node listener accessible only from the proxy or an approved private network boundary. Supabase PostgreSQL requires verified TLS and the restricted runtime login. The future Dashboard shares this NestJS codebase, with separate protected routes and credentials appropriate to management operations.

Before writing deployment instructions, verify the actual subscription and VPS plan in the company account, the OS and architecture, RAM, vCPU and disk, Node.js compatibility with the backend's declared engine, and authorized SSH, firewall, DNS and certificate management access. Plan checks use the company allocation, not generic advertised VPS limits. Verify the approved API origin, persistence across reboot, logs, health probes, and database/pool behavior during the deployment phase. No VPS account or instance was accessed. Existing Vercel configuration remains in the repository pending separately approved cleanup. [Hostinger plan parameters](https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/)

## Local verification results

The fixture ran Node **24.15.0** and PostgreSQL **18.1**, bound to `127.0.0.1`. The runner checked the server's resolved `data_directory` against the dedicated fixture before resetting any synthetic rows. Existing fixture migrations and ACLs were reused. A synthetic SCRAM login succeeded, and the wrong-password control was denied. The successful run used existing dependencies and did not contact hosted Supabase.

The following commands were run with the locally pinned Node executable. The PostgreSQL suite used only verified disposable fixture settings.

| Command | Final result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` | Passed |
| `node node_modules/eslint/bin/eslint.js .` | Passed |
| `node --experimental-vm-modules node_modules/jest/bin/jest.js --selectProjects unit --runInBand` | 67 passed in five suites |
| `node --experimental-vm-modules node_modules/jest/bin/jest.js --selectProjects integration --runInBand` | 73 passed in four suites |
| `node --experimental-vm-modules node_modules/jest/bin/jest.js --config jest.postgres.config.mjs --runInBand` | 152 passed in three suites, including all four new regressions |
| `node node_modules/prisma/build/index.js validate` | Passed |
| `node node_modules/prisma/build/index.js generate` | Passed |
| `node node_modules/@nestjs/cli/bin/nest.js build` | Passed |
| `node dist/main.js` with loopback fixture settings and explicit public mode | Compiled smoke passed readiness, public projections, source URL, takedown and staff-route exclusion |

The final run had **292 passed, zero failed, zero skipped**. Both timeout tests passed. The slow statement returned PostgreSQL SQLSTATE `57014`, its marked query was absent from active statements after rollback, the same connection was reusable, and the API returned only the existing generic error envelope and request ID. Readiness recovered even while the independent Events lock was still held.

The first PostgreSQL run surfaced three test harness failures. Prisma nests the original SQLSTATE under its driver adapter error cause. Test fixture inserts also needed a transaction-local UTC setting because the local server default timezone changed how the adapter bound timezone-less timestamp parameters. The final run passed after correcting those assertions and the fixture setup. A prior typecheck caught a missing required synthetic event mode. Jest emitted its VM Modules warning and the previously observed node-postgres overlapping-query deprecation warning. The latter remains a compatibility item for a future driver upgrade.

**Decision — PHASE 7A.2 COMPLETE — BACKEND READY TO HOLD.** Freeze new public API features while the Events frontend is updated. Hosted PostgreSQL 17.12 verification, the `PUBLIC TEMP` compatibility decision, restricted credentials and the two local migration candidates still require separate release decisions. Dashboard authoring and RBAC remain future work.

