# Phase 2 and 3 editorial CMS specification

## Frontend evidence and scope

`src/App.jsx:109` mounts Content Operations without a real guard. `src/pages/ContentOperationsApp.jsx:12–114` defines mock staff, categories, status labels, notifications and activity. Topic creation at line 155 records writer, taxonomy, dates, priority, brief and references in component state. Dashboard (378), My Work (494), topic form (623), topic detail (727), editor (909), Content (999), Topics (1084), Review (1184), Published (1321), Calendar (1413), Team (1596) and Reports (1720) are separate views in that page. Review decisions around lines 1289 and 1298 only change status, leaving review feedback unpersisted. Publishing around 1397 changes the local state. The editor at 909 shows controls for draft and review. A durable revision is a Phase 2/3 requirement. Derive today's date from the product timezone and derive overdue from actual deadlines plus workflow status.

## Phase 2 foundation and Phase 3 schema proposal

Phase 2 identity, roles and audit are implemented as described in the [database schema](database-schema.md) and [staff API](identity-and-staff.md). The content entities and workflow below remain Phase 3 proposals.

| Table                                                   | Minimum fields and constraints                                                                                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app_profiles`                                          | `user_id uuid PK` mapped to Supabase Auth subject and `auth.users.id`, name, active flag, created/updated timestamps. Private app schema with a restrictive SQL foreign key into Auth.                            |
| `roles`, `role_grants`                                  | Server-managed role code, `user_id`, role code, actor and grant timestamp. Composite uniqueness on user/role. Preserve grant history through audit.                                                               |
| `categories`, `tags`                                    | UUID, name, slug, active flag, parent category where applicable. Unique taxonomy kind/slug.                                                                                                                       |
| `topics`                                                | UUID, creator, writer, optional reviewer, category, title, priority, brief, milestone dates, state, version, audit fields. Reference links and notes persisted in ordered records or validated structured data.   |
| `articles`                                              | UUID, unique topic FK where one topic produces one article, kind, stable slug, nullable published revision FK, publication timestamp, visibility. Unique kind/slug and published revision belongs to the article. |
| `article_revisions`                                     | UUID, article FK, author, sequential number, title, headline, summary, body blocks, cover media ID, created timestamp. Revisions immutable. Unique article/revision number.                                       |
| `review_decisions`, `workflow_history`                  | Actor, exact revision or topic, decision, feedback or reason, from/to state, timestamp and request ID. Append-only.                                                                                               |
| `media_assets`, `article_revision_media`                | Immutable object key, ownership, validation and rights status, metadata, FK to the revision and purpose/position.                                                                                                 |
| `content_placements`, `article_aliases`, `article_tags` | Ranked publication placement and optional schedule, old-to-canonical routing, normalized article/tag link. Never resolve an alias to a draft.                                                                     |
| `notifications`, `outbox_events`, `audit_entries`       | Recipient or audience, event/resource/version, delivery metadata, actor ID, outcome, timestamps. Do not store access tokens or private manuscript body in logs.                                                   |

Index topics by assignee/state/deadline, review queues by reviewer/state, publication by kind/time/ID and events by processing status. Apply uniqueness constraints and optimistic concurrency version updates. Media remains in Storage with metadata in PostgreSQL.

## Proposed workflow

| Action          | State change                              | Actor and rule                                                                                                                                                |
| --------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Assign          | create → assigned                         | Admin or scoped editor chooses active writer and due date. Record reassignment separately.                                                                    |
| Start work      | assigned → research → writing → editing   | Assigned writer or editor within scope. Allow an optional fast path that the editorial owner approves.                                                        |
| Submit          | writing/editing/changes_required → review | Writer submits an exact immutable revision with required fields and media references.                                                                         |
| Request changes | review → changes_required                 | Assigned reviewer/editor supplies required feedback on the submitted revision.                                                                                |
| Approve         | review → approved                         | Scoped reviewer approves the submitted revision; default prohibits self-approval.                                                                             |
| Publish         | approved → published                      | Explicit publisher grant, approved revision and cleared media. Transaction writes public pointer, audit and outbox together.                                  |
| Block/resume    | active work ↔ blocked                     | Scoped staff records reason and resumes to an allowed previous state.                                                                                         |
| Unpublish       | published → withdrawn                     | Explicit publisher permission and reason. Remove visibility atomically and invalidate caches. A revised article can re-enter review under an approved policy. |

Writers see only assigned work and their own scoped data. Editors see their review scope. Admin manages staff and grants. Publisher is an explicit capability and may be granted to designated admins or editors. Reports and workflow events follow the same row-level visibility. Publishing scheduled content is a later explicit requirement. Preserve the previously published revision until its approved replacement becomes public or it is withdrawn.

## Proposed staff API and validation

| Endpoint under `/api/v1`                                                                    | Contract                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /me`, `GET /ops/users`, `POST /ops/invitations`, `PATCH /ops/users/:id`                | Identity and approved capabilities from the DB. Admin manages staff invitations, activation and grants. No authority comes from submitted role fields on ordinary profile updates. |
| `GET /ops/topics`, `GET /ops/topics/:id`, `POST /ops/topics`, `PATCH /ops/topics/:id`       | Cursor list with assignee/category/status/date filters. Create or update with active category/assignee and coherent date order, bounded text and vetted links.                     |
| `GET /ops/topics/:id/revisions`, `POST /ops/topics/:id/revisions`                           | Scoped complete history. Save creates an immutable revision with a validated structured body, allowed block types, media IDs and size bounds.                                      |
| `POST /ops/topics/:id/transitions`                                                          | Submit, block, resume, approve, request changes, publish or withdraw. Check expected version, actor scope and submitted revision, then write decision and history transactionally. |
| `GET /ops/dashboard`, `GET /ops/calendar`, `GET /ops/activity`, `GET /ops/reports/workload` | Date range, timezone, authorized counts and lists. Derive overdue and writer metrics from source rows.                                                                             |
| `GET /me/notifications`, `PATCH /me/notifications/:id`                                      | Paginated owned notifications and read state.                                                                                                                                      |
| `POST /media/uploads`, `POST /media/uploads/:id/complete`                                   | Issue upload intent and finalize asset processing under scoped ownership.                                                                                                          |

Example create request: `{"title":"Stepwell architecture","categoryId":"<uuid>","assigneeId":"<uuid>","dueDate":"2027-02-12","priority":"high","brief":"Document the site and its restoration."}`. Response: `{"data":{"id":"<uuid>","status":"assigned","version":1}}`.

Example review request: `{"action":"request_changes","revisionId":"<uuid>","expectedVersion":4,"feedback":"Verify the image attribution."}`. Response: `{"data":{"status":"changes_required","version":5,"decisionId":"<uuid>"}}`. Use 409 on concurrent change or invalid lifecycle state, 422 on invalid fields, and 404 for non-visible resources. Use idempotency keys on request replay for publish and externally visible operations. A concurrent stale request cannot publish an unapproved revision.

## Acceptance

- Invited staff can reach only approved operations and correct row scope. Deactivation revokes all app access independent of JWT freshness.
- A writer saves two immutable revisions. A reviewer can see and comment on the submitted revision, then approve after changes.
- A stale approver or concurrent publisher cannot overwrite a newer decision. A duplicate request produces a single durable transition and single notification effect.
- Draft images, revision text, notes and contacts are absent from public lists, related returns, alias redirects and search.
- A successful publication is visible via its existing URL and cache invalidation. Withdrawal clears it from every public surface.
- Calendar and workload counts agree with persisted records across date boundaries. Historical decisions remain attributable and readable to authorized staff.

## Phase 4B public integration boundary

The public backend now reads published news, editorials, events and Visual Stories and composes the homepage in a repeatable-read snapshot. Staff editing and publication will use the separate dashboard. A future writer must preserve the published snapshot during draft editing and publish compatible content, category, media and event rows atomically. Use UTC for Prisma date writes and store the public byline independently of staff identity. Validate all text/metadata and clear the media rights before publication.

For Events, replace the event's explicit session set atomically, with timezone-aware starts and exclusive all-day end dates. Review cancellation and restriction separately from publication. For Visual Stories, validate unique section/entry IDs and placement ownership, and treat public Storage publication and withdrawal as separate operations from database visibility. To withdraw public assets, remove or replace published derivatives in Storage and consider CDN retention.

If managed homepage ordering or hero selection is approved later, add published placement/configuration records behind the existing response shape. Each slot still checks the visibility of its target. Editorial RBAC and dashboard write endpoints remain pending approval.
