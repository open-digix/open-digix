# Attendance integration gate (not a production setup script)

This slice remains disconnected from the production runtime. Use a **separate
integration deployment/database/tenant** after the C1/C2 owners approve the
catalog permissions, provisional migration IDs and Q4 rules. The scripts below
do not register a feature, issue OIDC tokens or grant access.

## Integration environment prerequisites

1. Coordinate `0020_attendance_foundation` and
   `0021_attendance_employee_read_grants` with migration owners, then apply
   them **only to the isolated integration database**.
2. Publish separate Employee and Attendance apps in the same test tenant.
   Register Attendance action permissions, its module, a Gateway route and the
   Web route **only in the integration deployment**. Replace the
   `EMPLOYEE_PROJECTION_SOURCE` provider there with
   `C2EmployeeProjectionSource`, backed by `HrEmployeeReadService`. Do not
   change the default `UnavailableEmployeeSource` in the shared module.
3. Provision a synthetic Employee record with linked account and distinct
   approver memberships; issue a field-scoped, record-scoped, time-limited C2
   grant via the authorized source-owner service. Grant the self and approver
   test roles to the target app. Use test-only OIDC identities through APISIX;
   do **not** use a test header, static JWT or Web fixture server here.
4. Through the integration UI/API, create a shift/assignment, one clock event
   and one submitted/approved request in a known time range. Record their IDs.
   Do not interpret missing clock events as absences or confirmed minutes as
   wages. Confirm a period only if Q4 rules have been approved.

## Read-only Gateway gate

`apps/web/scripts/attendance-gateway-smoke.mjs` calls **GET only** via the
configured APISIX origin. It checks active OIDC memberships, tenant headers,
distinct self/approver OIDC identities, the Employee source reference and
visibility of known assignment/event/request
IDs. It cannot seed data, grant access or perform revocation. Run once while
the grant is active, revoke through the authorized C2 service, then run again
with `ATTENDANCE_GRANT_STATE=revoked`. The second run must not return any of the
three known IDs; historical database evidence is not deleted.

Set these in a protected environment (do not commit tokens or paste them into
logs): `ATTENDANCE_INTEGRATION_ONLY=YES`, `ATTENDANCE_GATEWAY_URL` (APISIX
origin), `ATTENDANCE_TENANT_ID`, `ATTENDANCE_APP_ID`,
`ATTENDANCE_SOURCE_APP_ID`, `ATTENDANCE_EMPLOYEE_ID`,
`ATTENDANCE_SELF_TOKEN`, `ATTENDANCE_APPROVER_TOKEN`,
`ATTENDANCE_FROM`, `ATTENDANCE_TO` (ISO with offset),
`ATTENDANCE_ASSIGNMENT_ID`, `ATTENDANCE_EVENT_ID`,
`ATTENDANCE_REQUEST_ID`, `ATTENDANCE_GRANT_STATE=granted|revoked`.

```sh
node apps/web/scripts/attendance-gateway-smoke.mjs
```

The script validates its configuration before any request. Its local fixture
tests (`node --test apps/web/scripts/attendance-gateway-smoke.test.mjs`) prove
request shape and fail-closed assertions, **not** a deployed Gateway result.

## Browser gate (manual OIDC handoff)

In the integration deployment, sign in as the linked employee through OIDC
and open the Attendance route. Verify the network requests pass through APISIX
with the correct tenant; inspect own shift/clock/request, a pending exception
and the difference between review and confirmed snapshot. Sign in as the
assigned approver; verify the approval inbox, reason and rejection behavior.
An unrelated actor must not see personnel data. Revoke the grant and reload:
the UI must clear previously displayed personnel data and not offer a usable
clock action. Check no production bundle/route exposes synthetic fixtures.
Record browser and Gateway evidence in the integration PR, not this branch.

**Blocked until approved:** Q4 (corrections, partial leave, overtime, cutoff
and period rules); C1/C2 permission and migration ownership; actual integration
deployment and OIDC test accounts. This document is a checklist, not a claim
of completed Gateway or UI E2E verification.
