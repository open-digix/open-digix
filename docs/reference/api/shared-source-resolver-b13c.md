# B13c - SharedSourceResolver implementation contract

This document records the B13c resolver contract. The resolver is an internal
service used by the AI ask flow; it is not a public HTTP API.

## Current release gate

B12 scopes a materials share with `app_share_record_ids.record_id`, which
references `materials.id`. AI file sources refer to `stored_files.record_id`,
which references `business_records.id`. There is currently no database-enforced
relationship between these two IDs. Comparing them directly would be unsafe:
equal UUIDs would not prove that a file belongs to the shared material.

Until An confirms the material-to-file relationship and an enforced mapping is
implemented, `createGrant` returns `422 AI_SHARE_SOURCE_MAPPING_UNAVAILABLE`
and `SharedSourceResolver` returns no shared sources. This also applies to old
grants already present in the database. Own-app AI sources remain available.
Do not enable shared-source retrieval by changing the gate alone; replace the
material-record join with the verified mapping and test cross-record access,
revoke and version boundaries in PostgreSQL first. B13c shared-file access is
not yet ready for acceptance.

## Resolution rules

`resolve(scope, requestedSourceIds)` returns only source IDs that are valid at
the time of the query. It fails closed and returns an empty list when a source
is not eligible. It does not enumerate sources that were not requested.

The ask service uses `discover(scope)` to select at most 20 eligible shared
sources internally. The public ask request still contains only `question`;
clients cannot choose or authorize a source. Retrieval is limited to those
resolved IDs, and each selected chunk is checked before it reaches the model
and again before an answer is returned.

For an owner source, the live checks include tenant, application and published
application version scope, active membership and app role, the current
`ai.sources.manage` permission of the membership that selected the source,
source status and `auth_revision`, and a clean file whose record belongs to the
same tenant, application and application version.

Once the release gate is resolved, a shared source must additionally pass an active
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

The ask service discards the entire answer if any source used by the model
loses access during generation. The resolver never exposes metadata for a
denied source and does not throw HTTP-specific errors.

## Database and rollout

B13c uses the AI-only migration runner. `0200_ai_index` and
`0201_ai_source_grants` are not added to the core migration array. Apply them
with `ai:migrate` or `ai:migrate:prod` only after a disposable PostgreSQL plus
pgvector verification and backup/restore check for the target environment.
