# B13c - SharedSourceResolver implementation contract

This document records the production resolver introduced by B13c. The resolver
is an internal service used by the AI ask flow; it is not a public HTTP API.

## Resolution rules

`resolve(scope, requestedSourceIds)` returns only source IDs that are valid at
the time of the query. It fails closed and returns an empty list when a source
is not eligible. It does not enumerate sources that were not requested.

For an owner source, the live checks include tenant, application and published
application version scope, active membership and app role, the current
`ai.sources.manage` permission of the membership that selected the source,
source status and `auth_revision`, and a clean file whose record belongs to the
same tenant, application and application version.

For a shared source, the live checks additionally include an active
`knowledge_source_grant`, active B12 share, source/target application scope,
the share revision, record scope, target role, current `ai.ask` permission on
the target application, and the current `ai.sources.manage` permission of the
source owner. The grant approver is retained for audit, but is not treated as
the source owner for ongoing authorization.

## Recheck before response

`recheck(scope, references)` performs the same live policy query and keeps only
references whose source version, auth revision and policy stamp still match.
Role, permission, membership, source, grant and share revocations therefore
take effect for a new request even when the JWT has not expired.

The caller must remove invalid citations and return no evidence when no
reference remains valid. The resolver never exposes metadata for a denied
source and does not throw HTTP-specific errors.

## Database and rollout

B13c uses the AI-only migration runner. `0200_ai_index` and
`0201_ai_source_grants` are not added to the core migration array. Apply them
with `ai:migrate` or `ai:migrate:prod` only after a disposable PostgreSQL plus
pgvector verification and backup/restore check for the target environment.
