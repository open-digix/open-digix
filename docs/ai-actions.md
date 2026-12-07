# AI write actions — proposal → preview → button confirm

AI write is **off by default** and runs only on a dev/smoke disposable
stack, never on a real tenant. Every write goes through the same flow:

1. **Propose** — `POST /v1/apps/:appId/ai/actions` with `{question}` or an
   explicit `{plan}`. The planner validates the plan against a closed
   tool allowlist (see `docs/reference/api/ai-write-v1.md`), loads the
   live record (before snapshot), checks egress, and stores a proposal
   row. Nothing is written to a business table at this step.
2. **Preview** — the response is the proposal with a before/after diff
   (`preview.diff`), `proposalChecksum` (SHA-256 of the canonical plan)
   and `expiresAt` (15 minutes after creation).
3. **Confirm** — the user presses a button in the UI. The button sends
   `proposalId` + `proposalChecksum` (+ the proposal `idempotencyKey`)
   to `POST /v1/apps/:appId/ai/actions/:proposalId/confirm`. Chat text
   never confirms an action.
4. **Execute** — the executor re-checks, immediately before the write:
   AI write enabled, checksum, TTL, idempotency key, egress
   (`allowAiWrite` + domain/operation allowlist), dual permission
   (`ai.write.*` **and** the original domain permission), quota
   (50/tenant/day, 10/user/day) and `expectedVersion` (409 on mismatch).
   The proposal status moves `proposed → executed` with a conditional
   transition, so it can execute at most once.

## Second approver

Tools marked `requiresSecondApprover` (soft-delete, receipts,
attendance requests, payroll period/compute) stop at
`pending_approval` on confirm. A **different** member approves
(`POST .../approve`) or rejects (`POST .../reject`) with
`ai.write.approve` + the domain permission. The creator cannot
approve their own proposal. Approve executes the action; reject
records the reason.

## Undo / restore

- `POST .../restore` on an executed proposal: create/update can be
  undone within **15 minutes** (create → soft-delete the record just
  created; update → re-apply the before snapshot); a soft-delete can
  be restored within **30 days**. No hard-delete exists anywhere.
- Cancel a not-yet-executed proposal: `POST .../cancel`.

## Tools (closed allowlist)

| Tool | Phase | Second approver |
| --- | --- | --- |
| `materials.create`, `materials.update_note` | 1 | no |
| `customers.create`, `contacts.create`, `opportunities.create`, `opportunities.advance` | 2 | no |
| `employees.update` (contact info only) | 2 | no |
| `employees.create` (code/name/contact only; account, approver, status forced; Enter mở xem trước) | 2 | no |
| `purchase_requests.create_draft` (draft only) | 2 | no |
| `materials.soft_delete`, `customers.soft_delete` | 2 | yes |
| batch of ≤ 5, same domain + operation (create tools only) | 3 | per tool |
| `receipts.receive`, `attendance.create_request`, `payroll.create_period`, `payroll.compute_run` | 4 | yes |

AI never submits/approves/rejects purchase requests, attendance
requests or payroll runs, never publishes, never writes generic
`business_records`, and never hard-deletes.

## Enabling (dev/smoke only)

Set `AI_WRITE_ENABLED=true` in the API environment, run the AI
migrations (0206 egress flags, 0207 proposals, 0208 soft-delete
columns), and enable the tenant policy:
`allow_ai_write = true` with `allow_ai_write_domains` and
`allow_ai_write_operations` set to the tools the tenant may use.
Without all three, every write proposal is denied (fail-closed).

## Audit

`ai.write.propose / confirm / execute / approve / reject / cancel /
restore / failed` are audited with proposal id, tool, domain,
operation and status — never with instruction or payload content.
