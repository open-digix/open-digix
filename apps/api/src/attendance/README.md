# Attendance slice (An) — integration handoff

**Opt-in implementation.** Local development requires `APP_ENV=development`
and `ATTENDANCE_ENABLED=true`; integration requires `APP_ENV=integration` and
`ATTENDANCE_INTEGRATION_ENABLED=true`; production requires
`APP_ENV=production` and `ATTENDANCE_ENABLED=true`. Every environment is off by
default. Attendance uses the scoped/audited C2 Employee source; absent, expired
or revoked grants fail closed. Production still requires its migration and
release checklist in `INTEGRATION.md`.

For a separate deployment's OIDC/Gateway/UI gate, see
[`INTEGRATION.md`](INTEGRATION.md) and its read-only smoke CLI.

## What exists

- `attendance.migration.ts`: tenant/app/version-scoped shifts, assignments,
  append-only events, requests + transition history, periods, immutable
  confirmed snapshots. Migration ID `0020_attendance_foundation` is provisional;
  coordinate the number **before it is ever applied**.
- `attendance.logic.ts`: offset-aware interval checks, IANA time zones,
  deterministic reconciliation and source lineage. Missing clock events,
  pending requests, unassigned events and unresolved corrections block a
  confirmation; approved full-shift leave produces **zero observed minutes**,
  not a payroll entitlement.
- `attendance.checksum.ts` canonicalizes object keys before hashing so a
  confirmed snapshot retains its checksum across PostgreSQL JSONB round-trips.
- `attendance.contract.ts` projects **confirmed** snapshots for a synthetic
  Payroll consumer with tenant/app/version, revision, approval provenance,
  checksum and source refs. It contains observed minutes only. It is a pure
  contract function, **not an exposed API**; Payroll must authorize source→target
  reads before using it.
- `attendance.c2-source.ts` defines the narrow C2→Attendance port and validates
  read-only grant, target/source/tenant, record ID, required fields, expiry,
  actor authorization and grant revision before/after the source read. Tests
  cover revoke and revision changes during a read. The C2 implementation lives in
  `apps/api/src/app-shares/hr-employee-read.{migration,service}.ts` and uses
  `EmployeesService.get` behind a tenant/app/role/record/field-scoped grant;
  it never joins Employee records from Attendance. The migration ID
  `0021_attendance_employee_read_grants` is append-only. Grant and revoke have
  a DB history trigger; reads use the shared-access audit service.
- `attendance.service.ts`: source check, self-only web clock events, assigned
  approver distinct from requester, optimistic request actions, confirmation
  and explicit reconciliation revision for late events.
- `attendance.controller.ts`: `/v1/apps/:appId/attendance/*` under app
  permissions `hr.attendance.{shifts,assignments,events,requests,periods}.*`.
  Permissions and catalog feature are registered only under the runtime gate.
- Web: `apps/web/components/attendance/AttendanceWorkspace.tsx` and
  `AttendanceTasks.tsx`, with server actions in `apps/web/lib/attendance/`.
  Runtime menu and route require the matching API/Web environment opt-in.

## Fail-closed source boundary

`UnavailableEmployeeSource` is the production default. It always returns
`503 EMPLOYEE_SOURCE_UNAVAILABLE`; tests may inject synthetic
`EmployeeProjectionSource`. Integration must replace it with an implementation
that checks the **current** same-tenant, field-scoped Employee→Attendance
grant, target role, record scope, employee status/effective interval and
membership linkage at **every** access. It must not read `employees` via a
cross-app join or trust client-supplied `sourceAppId/employeeId` as permission.
Recheck grant after app cache/revoke; source ref/lineage must remain audit-safe.
The present `app_shares` material-ID example cannot be reused unchanged.

## Decisions that block a real rollout

1. **Q4 baseline approved (2026-12-06):** monthly calendar periods in the
   worksite IANA time zone; overnight shifts use actual instants across DST;
   missing clock evidence is an exception, never an inferred absence/pay
   deduction; late/early grace is pinned to the period's rule version (default
   0 minutes for tenant versions, 5 minutes for the immutable `vn-office-v1`
   baseline); review and confirmed lines report both indicators without
   changing observed minutes; leave/overtime affect
   attendance only after approval; request creator cannot approve their own
   request; confirmed snapshots are immutable and late corrections create an
   audited new revision. Each tenant still needs explicit rule values for
   time zone, cutoff, shift templates, grace thresholds, leave/overtime policy,
   approvers and correction evidence before a period can be confirmed. An
   approved correction remains `UNRESOLVED_CORRECTION` until its assigned
   approver records an append-only adjustment for the matching shift and
   request version. The adjustment contributes to `adjustedMinutes` in a
   schema-v2 snapshot; raw `observedMinutes` remains unchanged. The v1 Payroll
   projection rejects schema v2, so corrected attendance cannot silently
   become a wage input. No paid-minute formula exists.
   The period timesheet endpoint pages assignments at the database and checks
   source completeness and Employee share access for every returned line.
   Period review aggregates observed minutes and exceptions from the complete
   reconciliation source set; it rejects source limits rather than returning a
   partial total. Event and request drill-down still uses their own permission
   protected detail endpoints.
2. **C1/C2**: published `hr.attendance` catalog feature, per-action roles,
   migration number/registration, Employee projection source + field-scoped
   share/expiry/revocation and app-scoped UI route. None is provided by this PR.
3. **Integration tests**: run `attendance.integration.spec.ts` with
   `ATTENDANCE_TEST_DB` pointing to a **separate** PostgreSQL test database.
   It migrates the base schema there, then applies the attendance DDL and
   synthetic fixtures in a rolled-back transaction. It verifies tenant/app
   isolation, grant lineage, period-boundary events, request audit,
   immutable evidence/snapshots and JSONB→consumer contract. An isolated
   Nest HTTP test exercises create/assign, self clock, request approval and
   period confirmation against the test database with a synthetic projection
   source and test-only app permissions; revocation blocks reconfirmation.
   That synthetic-source HTTP test does **not** exercise real OIDC, C2
   sharing, Gateway or the Web UI. Those E2E tests remain necessary before
   calling the product complete. No production attendance migration has run.
   A separate test in the same suite uses the **actual C2 PostgreSQL grant
   service** and source-owned Employee record through Nest HTTP: authorized
   self clock/read succeeds, wrong actor is denied, grant revoke hides the
   prior event on new reads and rejects a new clock event. Test-only identity
   and role providers are still used; this is not a Gateway/OIDC test.
4. **Web transport fixture**: `apps/web/lib/attendance/attendance.integration.spec.tsx`
   uses a local synthetic HTTP server to exercise the actual Web server actions,
   API transport and UI refresh (tenant/auth headers, idempotency, 401/422/503,
   revoked-source data clearing). The server is a fixture, **not** APISIX or
   the Nest API. This test does not activate a runtime route.

Do not register the module just to make its controller reachable: the source
stub intentionally prevents assignment/clock/request/confirmation. Do not
feed its fixture into Payroll or label a confirmed snapshot as a wage result.
