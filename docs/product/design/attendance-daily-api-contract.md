# Attendance daily schedule API (C0 implementation)

The canonical field/identity/period contract for UI and reconciliation is
[DailyShift C0](attendance-daily-shift-c0.md). This document covers HTTP payloads
and current implementation limits. The post-C0 business decisions are in
[Attendance rules v1](quy-tac-cham-cong-v1.md); they do not describe endpoints
that are already implemented.

Base: `/v1/apps/:appId/attendance`. All requests require the app permission shown below. The API derives tenant/actor from the session, resolves employee sharing on the server, and never trusts a client-side HR list as authorization.

## Preview and apply

`POST /schedules/preview` (`assignments.create`):

```json
{
  "templateId": "UUID",
  "employees": [{ "sourceAppId": "UUID", "employeeId": "UUID" }],
  "fromDate": "2028-02-28",
  "toDate": "2028-03-01",
  "weekdays": [1, 2, 3, 4, 5],
  "excludedDates": ["2028-02-28"]
}
```

Max 100 employees, 62 calendar days. Weekdays use Sunday=0. Response:

```json
{
  "previewToken": "sha256-hex",
  "template": { "id": "UUID", "name": "Night", "startsAt": "22:00", "endsAt": "06:00", "timeZone": "Asia/Ho_Chi_Minh", "breakStartsAt": null, "breakEndsAt": null },
  "templateFingerprint": "sha256-hex",
  "versionId": "published-app-version-UUID",
  "selectedDates": 2,
  "selectedDateList": ["2028-02-29", "2028-03-01"],
  "excludedDates": ["2028-02-28"],
  "count": 2,
  "canApply": true,
  "candidates": [{ "employeeRef": { "tenantId": "UUID", "sourceAppId": "UUID", "employeeId": "UUID" }, "localStartDate": "2028-02-29", "startsAt": "2028-02-29T15:00:00.000Z", "endsAt": "2028-02-29T23:00:00.000Z", "status": "ready", "reason": null, "sourceVersion": 3 }]
}
```

Candidate statuses: `ready`, `overlap`, `existing` (another shift on the same start date), `unavailable`, `closed_period`. A blocked preview cannot be applied. The token is a fingerprint of scoped inputs, app version, template content, source grants/versions, and observed conflicts; it is **not** a reservation. Preview does not write.

`POST /schedules` (`assignments.create`) accepts the same selection plus `previewToken` and the `Idempotency-Key` header (8–200 safe characters). Returns `{ batchId, count, assignments: DailyShift[], replayed }`. A retry with the same payload/key returns the existing batch; a different payload/key combination returns `409 SCHEDULE_KEY_CONFLICT`. A stale preview returns `409 SCHEDULE_STALE` with no partial batch. Keep `POST /templates/:templateId/schedule` for existing single-employee clients; it has no preview/idempotency guarantee.

## Read and cancel

- `GET /schedule?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD&limit=50&cursor=UUID` (`assignments.read`): `{ items: DailyShift[], nextCursor: UUID | null }`, ordered by shift ID. Fetch all pages. Date boundaries are **local start dates**, not clipped UTC instants; an overnight shift has one ID even when its end is in the next month.
- `GET /schedule/me` (same query, `events.record_self`): self employee only.
- `GET /schedule/:dailyShiftId` (`assignments.read`): `DailyShift` plus `history`.
- `POST /schedule/:dailyShiftId/cancel` (`assignments.create`): `{ "expectedVersion": 1, "reason": "..." }`. Increments `lockVersion`, retains the row and writes append-only history. `409 SCHEDULE_VERSION_CONFLICT` for stale version; `409 SCHEDULE_EVIDENCE_LOCKED` for a punch, request, confirmed period or period crossing.

`DailyShift` is defined in [C0](attendance-daily-shift-c0.md). The existing templates have no version; the fingerprint pins their content. The break is reference-only, never deducted from observed minutes. Shared legacy shifts are read through the legacy assignment API, not as `DailyShift` records.

Invalid input returns `422` (`INVALID_DAILY_SCHEDULE` or `INVALID_SHIFT_SCHEDULE`); invalid IDs return `400`; inaccessible records return `403` or `404`. `teamId` is rejected (`422`) pending an authoritative team source; there is no bulk-team selection, holiday calendar or edit/replace endpoint yet. C0 still blocks same-day multi-shifts, periods crossed by shifts, and modifying a shift with evidence. Rules v1 approve non-overlapping same-day shifts and assigning a cross-month shift wholly to its start-date period, but these changes require implementation and tests (#284/#285); evidence-backed changes remain blocked.

**Integration:** CI runs Attendance repository/HTTP integration tests with PostgreSQL, covering legacy shift creation, Employee self lookup, template scheduling, and daily preview/apply/list/cancel. `apps/api/src/attendance/attendance-gateway-e2e.mjs` exercises the daily flow through APISIX with OIDC in the isolated Attendance environment. A successful gateway run with seeded credentials is still required before release; mocked HTTP tests alone do not prove that path.

## C1 API extension (#285; behind Attendance runtime gate)

- `POST /schedule/:dailyShiftId/edit/preview` (`assignments.change`):
  `{ "expectedVersion": 1, "startsAt": "21:00", "endsAt": "05:00" }`.
  Times are local HH:mm on the existing `localStartDate` (`Asia/Ho_Chi_Minh`);
  `endsAt <= startsAt` means next day. Returns `{ previewToken,
  dailyShiftId, expectedVersion, from: {startsAt, endsAt}, to:
  {startsAt, endsAt}, canApply: true }`. Blocked changes return `409` and do
  not issue an applicable preview.
- `POST /schedule/:dailyShiftId/edit` (`assignments.change`): the same
  selection, the preview token and a non-empty `reason`. The server rechecks
  source share, version, overlapping assignments, punch/request evidence and
  period locks in one transaction. Any changed preview input/source/version
  returns `409 SCHEDULE_STALE` or `SCHEDULE_VERSION_CONFLICT`; evidence returns
  `SCHEDULE_EVIDENCE_LOCKED`. Updates shift and assignment instants without
  changing employee or `localStartDate`, increments `lockVersion`, records
  append-only before/after history. An existing break snapshot must still fit
  the new hours; otherwise the change is rejected.
- `POST /calendar` (`calendar.manage`): `{ effectiveFrom: "YYYY-MM-DD",
  unitRef?: string, days: [{ date: "YYYY-MM-DD", kind: "holiday" | "rest" }] }`.
  Each POST creates an immutable calendar version; a unit version takes
  precedence over the tenant version from its effective date. No legal
  holidays are inferred. `GET /calendar?fromDate&toDate&teamId`
  (`assignments.read_team`) returns `{ dayMarks: [{ date, kind,
  calendarVersionId }] }` for an assigned team only.
- Preview/apply accept optional `teamId` (a source Employee `departmentRef`,
  **not** a client-defined team) and `holidayOverrides: [{ date, reason }]`.
  Both calls require explicit employee refs; team selection verifies every
  employee's current source department and the actor's provisioned
  `attendance_team_scopes` entry. Holiday/rest dates are blocked without an
  explicit exception. Candidate has `dayMark`, `calendarVersionId` and
  `holidayOverrideReason`. The token fingerprints the selected calendar
  versions even for unmarked days; apply returns `409 SCHEDULE_STALE` if
  calendars change. The resulting shift retains the version and exception
  reason. Manual exclusions still take precedence. Multiple non-overlapping
  same-day shifts are allowed; overlapping instants are blocked.
- `GET /schedule/me` and `/schedule/me/:dailyShiftId` require
  `assignments.read_self`. The self list includes minimal overlapping
  `relatedRequests: [{ id, type, status }]` for each shift; requests are not
  duplicated into the team list. `GET /schedule/teams` (`assignments.read_team`)
  returns `{ items: [{ teamId, sourceAppId }], allTeams }`. An active tenant
  administrator with `assignments.read_team` receives `allTeams: true` and may
  read every employee shift in the selected tenant/application without a team
  grant. Other actors receive `allTeams: false`; each schedule list/detail row
  is visible when the current Employee projection names the actor as
  `approverMembershipId` or the actor has an assigned unit scope. `teamId`
  filters by department and still requires an assigned unit scope. This
  approver relation does not grant access to `/schedule/me`, or to editing.
  Edit and cancel
  require `assignments.change` plus row-level unit scope; create/preview/apply
  retain `assignments.create` plus source share checks. Team grants must be
  provisioned by a trusted administrator from the Employee department source
  for department-wide non-admin access; there is no client self-grant endpoint.
  Revoked Employee sharing still hides records.

**Not included:** automatic team employee enumeration, two-person swap
workflow, a correction request workflow, or permission migration for legacy
`/assignments` clients. Existing C0 endpoint descriptions above remain
historical until their callers migrate to C1. C1 repository SQL has a
PostgreSQL integration test; Web → Gateway → API E2E and team grant
provisioning remain release gates.
