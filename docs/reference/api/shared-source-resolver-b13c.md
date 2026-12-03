# B13c - SharedSourceResolver implementation contract

This document records the B13c resolver contract. The resolver is an internal
service used by the AI ask flow; it is not a public HTTP API.

## Explicit material-to-file association (pending review and rollout)

B12 scopes a materials share with `app_share_record_ids.record_id`, which
references `materials.id`. AI file sources refer to `stored_files.record_id`,
which references `business_records.id`. These IDs must never be compared.
Migration `0202_ai_material_links` adds `ai_material_source_links` with
composite tenant/app/version foreign keys to materials and an owner-app source
FK. No association is inferred or backfilled; existing grants remain invisible
until an explicit link is added.

The source owner calls `POST /v1/apps/:appId/ai/sources/:sourceId/material-links`
with `{ "materialId": "<uuid>" }` and an `Idempotency-Key` (8–200 characters).
The actor must have `ai.sources.manage` and `erp.materials.materials.read`;
the file must be clean, attached to a record requested by that actor, and in
the same published app version as the material and source. An invalid link
returns `422 AI_MATERIAL_LINK_INVALID`. Unlink with
`DELETE /v1/apps/:appId/ai/sources/:sourceId/material-links/:materialId`
and an `Idempotency-Key`. Removal blocks new retrieval and invalidates
in-flight answers; re-linking creates a new policy stamp.

The grant endpoint requires both the explicit link and an active B12 share
containing that material; otherwise it returns `422 AI_SHARE_SOURCE_SCOPE_INVALID`.
Source owner and independent reviewer must still verify the actual business
association before enabling a real model or signing `TC-AI`.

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

An eligible shared source must additionally pass an active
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

B13c uses the AI-only migration runner. `0200_ai_index`,
`0201_ai_source_grants` and `0202_ai_material_links` are not added to the core
migration array. Apply them
with `ai:migrate` or `ai:migrate:prod` only after a disposable PostgreSQL plus
pgvector verification and backup/restore check for the target environment.
