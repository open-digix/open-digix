# AI write API v1

Base: `/v1/apps/:appId/ai/actions`. All routes are tenant-scoped
(tenant/application/membership come from the session, never from the
client). AI write is off by default (`AI_WRITE_ENABLED=false`).

## Endpoints

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `POST` | `/ai/actions` | `ai.write.propose` | Create a proposal from `{question}` (model plan) or `{plan}` / `{batch}` |
| `GET` | `/ai/actions` | `ai.write.propose` | List my proposals (latest 50) |
| `GET` | `/ai/actions/:proposalId` | `ai.write.propose` | One proposal + preview |
| `POST` | `/ai/actions/:proposalId/confirm` | — (dual check inside executor) | Confirm by button: `{proposalChecksum, idempotencyKey?}` |
| `POST` | `/ai/actions/:proposalId/cancel` | — | Cancel a proposed / pending proposal |
| `POST` | `/ai/actions/:proposalId/approve` | `ai.write.approve` | Second approver executes |
| `POST` | `/ai/actions/:proposalId/reject` | `ai.write.approve` | Second approver rejects: `{reason}` |
| `POST` | `/ai/actions/:proposalId/restore` | `ai.write.restore` | Undo / restore an executed proposal |

## Proposal object

```json
{
  "id": "uuid",
  "tool": "materials.create",
  "domain": "materials",
  "operation": "create",
  "targetId": null,
  "payload": { "sku": "SKU-1", "name": "Vật tư A", "unit": "cái" },
  "batchItems": null,
  "beforeSnapshot": null,
  "expectedVersion": null,
  "proposalChecksum": "<sha256 hex>",
  "idempotencyKey": "uuid",
  "status": "proposed",
  "expiresAt": "2026-12-07T05:00:00.000Z",
  "preview": {
    "before": null,
    "after": { "sku": "SKU-1", "name": "Vật tư A", "unit": "cái" },
    "diff": [{ "field": "sku", "before": null, "after": "SKU-1" }]
  }
}
```

Statuses: `proposed`, `confirmed`, `pending_approval`, `executed`,
`rejected`, `cancelled`, `expired`, `failed`, `revoked`, `restored`.

## Plan shape (explicit `{plan}`)

```json
{
  "tool": "materials.update_note",
  "targetId": "uuid",
  "payload": { "note": "ghi chú mới" },
  "expectedVersion": 3
}
```

`expectedVersion` is required for update/delete/receive, forbidden
for create. Payloads are validated by the same domain parsers as the
normal endpoints (same length limits, same UUID checks).

## Batch (`{batch}`)

An array of 2–5 plans, same domain and same operation, create tools
only (no delete batches). Each item runs sequentially with its own
idempotency key (`<proposal key>:<index>`); the first failure stops
the batch and marks the proposal `failed` (earlier items are **not**
rolled back — partial execution is possible; see plan section 13).

## Error codes

- `AI_WRITE_DISABLED` — AI write is off for this deployment.
- `AI_WRITE_INTENT_UNCLEAR` — the question does not clearly ask for a
  supported write.
- `AI_WRITE_MISSING_FIELDS` — the request is a write, but a required
  value (id/version/code/name) is missing.
- `INVALID_AI_WRITE_PLAN` — unknown tool, unknown field, bad UUID.
- `AI_WRITE_STALE_PLAN` — the record changed since the proposal.
- `AI_WRITE_NO_CHANGE` — the proposed value equals the current value.
- `AI_WRITE_NO_EVIDENCE` — the target record was not found.
- `AI_ACTION_CHECKSUM_MISMATCH` / `AI_ACTION_IDEMPOTENCY_MISMATCH`
- `AI_ACTION_EXPIRED` — proposal TTL (15 minutes) passed.
- `AI_ACTION_NOT_PROPOSED` / `AI_ACTION_NOT_PENDING_APPROVAL`
- `AI_ACTION_SELF_APPROVAL` — creator cannot approve own proposal.
- `AI_WRITE_QUOTA_EXCEEDED` — 50/tenant/day or 10/user/day.
- `AI_WRITE_RESTORE_EXPIRED` — undo window (15 min) / restore window
  (30 days) passed.
- `AI_WRITE_RESTORE_UNSUPPORTED` — tool has no restore path.
- `VERSION_CONFLICT` — optimistic-lock mismatch at execution (409).

## Permissions

New permissions (see `docs/reference/ai-permissions.md` for the full
list): `ai.write.propose`, `ai.write.create`, `ai.write.update`,
`ai.write.delete`, `ai.write.receive`, `ai.write.approve`,
`ai.write.restore`. Execution additionally requires the original
domain permission (e.g. `erp.materials.materials.create`).
