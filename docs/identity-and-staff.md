# Application identity and staff administration

## Trust boundary

Supabase Auth owns user accounts and access tokens. Nest verifies the Bearer token against the project JWKS, checks the expected issuer and authenticated audience, requires an expiration and UUID subject, and restricts signatures to ES256 or RS256. The Supabase JWT role is a user-token check only. Nest reads active profiles and unrevoked application roles from PostgreSQL on each authorized request. Missing or inactive profiles receive 403. Invalid tokens receive 401. Client-supplied roles, target actor IDs and request IDs carry no authority.

`IdentityModule` exports the JWT, active-profile and permission guards for future features. Apply them together and declare the required permission explicitly. Absent permission metadata denies access. `GET /me` and provisioning select the requested profile by verified subject alone. Staff routes require the explicit permission for their action. Phase 3 must add resource-specific owner or assignment checks when it introduces articles and topics.

## Application permissions

| Role                         | Effective access in Phase 2                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| Active profile without roles | Read own profile                                                                                  |
| Editor, writer, publisher    | Read own profile and see active grants                                                            |
| Administrator                | Read own profile, read and update the staff directory, grant and revoke roles, read audit history |

An active profile is separate from staff approval. Self-provisioning creates a profile with no role and only self access. Repeating it returns the existing profile and keeps its original display name. An inactive account receives 403 and cannot reactivate itself through provisioning. Admin deactivation suspends all permissions immediately on subsequent requests using the same JWT. Grant history is retained, so approved reactivation restores any unrevoked grants. Revoke grants separately if access should stay removed. New grants require an active target profile.

## REST API

Use the `Authorization: Bearer <access token>` request header. Successful responses wrap their values in `data`. Failures use the existing safe error envelope and response request ID. Health and Swagger remain available as documented in the README.

| Method and path under `/api/v1`         | Access and response                                                                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /me`                               | Active caller. Returns own profile, unrevoked roles and effective permissions.                                                                             |
| `POST /me/profile`                      | Verified Auth user. Body `{"displayName":"Example Name"}`. Creates or returns the caller's active profile without granting roles.                          |
| `GET /ops/users`                        | Admin. Lists application profiles including inactive and unassigned profiles so staff can approve them. Does not enumerate Auth accounts or return emails. |
| `GET /ops/users/:id`                    | Admin. Returns profile by UUID or 404.                                                                                                                     |
| `PATCH /ops/users/:id`                  | Admin. Accepts `displayName` and/or `isActive`. Returns updated profile. Empty, unknown and wrongly typed fields are rejected.                             |
| `POST /ops/users/:id/roles`             | Admin. Body `{"roleCode":"writer"}`. Returns the profile's current grants and permissions. An already active grant is a no-op.                             |
| `DELETE /ops/users/:id/roles/:roleCode` | Admin. Returns the updated profile. An already absent grant is a no-op.                                                                                    |
| `GET /ops/audit`                        | Admin. Returns newest audit items first. Before/after data contains operational fields such as role code, activation state and whether a name changed.     |

List endpoints accept `limit` (default 25, maximum 100) and UUID `cursor` and return `{"data":{"items":[],"nextCursor":null}}`. Staff order is ascending user UUID. Audit order is descending timestamp and UUID. Role codes are allowlisted, and display names are trimmed and limited to 100 characters. 409 protects the last active administrator and rejects a role grant to an inactive profile.

Each actual admin write commits together with its audit record. Cross-instance writes share a PostgreSQL transaction advisory lock and recheck the actor after acquiring it. A partial unique index prevents duplicate active grants. The service refuses to remove the last active administrator even when two admins make concurrent requests on different instances. Every privileged manual operation that touches administrative grants must use the same lock. The initial administrator is provisioned by a separate, auditable operator action. Follow the [migration runbook](migration-runbook.md).
