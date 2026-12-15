# Phase 5A test and performance results

Verified on 10 December 2026 with Node.js 24.15.0, Prisma 7.10.1, and disposable loopback PostgreSQL. Prisma generation, schema validation, type checking, ESLint and the production build passed. Jest passed **46 unit, 73 HTTP integration and 16 PostgreSQL tests (135 total)**. The PostgreSQL suite emitted a node-postgres concurrent-query deprecation warning. A production-dependency npm audit found zero known advisories at the time of the check.

The two Phase 5A assertions in `test/integration/public-website.spec.ts` cover allowed/disallowed CORS paths and unauthenticated requests to every staff method. Existing test suites were preserved. Local fixture migrations ran in order without Prisma-model drift. SQL-only upgrade and rollback exercises confirmed Phase 3 row preservation and rollback on the newly reserved archive slug. Effective ACL checks covered all nine RLS-protected public-data tables.

## Compiled API verification

The built NestJS application ran with `NODE_ENV=production`, `VERCEL=1`, a restricted fixture role and certificate-verified local PostgreSQL. All 13 public routes returned 200 with `Cache-Control: no-store` and the expected DTO envelope, plus the two health routes returned 200. Positive checks included shape or semantics for each tested response.

| Route under /api/v1             | Verified locally                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| GET /content                    | Typed News, bounded page, exact optional total and eligible items.                                                          |
| GET /content/featured           | Featured Visual Story with the visual canonical path.                                                                       |
| GET /content/latest             | Typed Editorial latest feed.                                                                                                |
| GET /content/:slug              | News SEO/byline/portrait, adjacent cards and real linked event schedule; ordered Visual Story sections and media.           |
| GET /content/archive            | Scoped UTC query, complete 31-day series and expected date bucket. Existing database suite also checked Kolkata boundaries. |
| GET /categories                 | Scoped distinct category membership/count.                                                                                  |
| GET /categories/:slug/content   | Secondary taxonomy membership and typed output.                                                                             |
| GET /search                     | Filtered result, known term and exact count; no result for private metadata.                                                |
| GET /events                     | Scoped qualifying upcoming session and state/city/access matches.                                                           |
| GET /events/:slug               | Event canonical URL, three timed sessions and projected gallery. Existing tests also verify all-day and TBD.                |
| GET /events/metadata            | State-scoped city choices.                                                                                                  |
| GET /events/calendar            | Leap-month day buckets, exact distinct counts and multi-session deduplication.                                              |
| GET /home                       | Fixed section order, eligible summary data, empty/withdrawal behavior and approved media paths in the fixture suite.        |
| GET /health/live, /health/ready | Process alive and database connectivity.                                                                                    |

The compiled exercise separately verified three empty collections, five invalid-input 400s, six absent/unavailable 404s and unauthenticated staff 401. Errors had the expected generic envelope and matching request ID. The offline and PostgreSQL suites add duplicate query checks, method exclusions, list limits, pagination, deterministic order, search compatibility, lifecycle filters, public-only responses and negative authorization checks. Swagger remained disabled in production mode. The supplied React implementation was examined by source and remains disconnected; a qualified frontend/browser acceptance pass is still required.

## Current local measurements

20 sequential warm samples per route after three warm-up calls. Dataset includes 10,000 synthetic events and 50,000 synthetic content records. Sizes are uncompressed response bodies and times are loopback end-to-end request elapsed times. Two cold process-to-liveness samples were about **1.7–1.9 seconds**, including the local polling interval. Cloud cold starts remain unmeasured.

| Request                        |    p50 |    p95 | Approximate payload |
| ------------------------------ | -----: | -----: | ------------------: |
| Event list, page 1             |  51 ms |  59 ms |             11.5 kB |
| Event list, page 350           |  76 ms | 140 ms |             11.3 kB |
| Event metadata                 |  28 ms |  34 ms |              0.4 kB |
| Event month calendar           | 366 ms | 427 ms |            134.3 kB |
| News archive                   |   9 ms |  11 ms |              1.1 kB |
| News list with exact total     |  40 ms |  48 ms |              8.5 kB |
| Search, rare term              |  30 ms |  36 ms |              0.5 kB |
| Search, common term with total |  43 ms |  50 ms |              8.5 kB |
| Homepage                       |  99 ms | 114 ms |              8.5 kB |

Archive range and event overlap use established date indexes on the fixture. Under RLS the PostgreSQL planner can use a publication index then filter on the stored vector instead of using GIN directly. The stored vector avoids per-read recomputation. Exact totals and high-offset requests cost more as data grows. Homepage performs multiple scoped reads sequentially within a repeatable-read transaction and may issue additional fallback/hero reads. Batched relations avoid a request per card, but its total round trips depend on which sections and media are populated. The calendar materializes eligible sessions for the month and limits the previews to eight per day; dense months still cost aggregate work and the largest sampled body.

These checks are local with a single warm client and a synthetic data distribution. They establish neither Mumbai latency nor per-instance queueing under serverless concurrency. Check cold/warm behavior, read deadlines, traffic concurrency and pool saturation in a later approved preview. The build trace included the Supabase CA and the real local `.env` filename. See the [security review](phase5-security-review.md) for the upload gate.
