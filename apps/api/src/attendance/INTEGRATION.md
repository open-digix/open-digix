# Attendance integration gate (not a production setup script)

This slice remains disconnected from the production runtime. C1/C2 have been
approved for this isolated integration stack; Q4 baseline is approved (see the
attendance README). The runtime has a dual gate and the Compose project below
has its own network, databases and volumes. Configure explicit tenant rule
values before confirming any period. Do not apply these migrations to the
shared or production database.

## Start the isolated local stack

```sh
sh apps/api/src/attendance/start-integration-environment.sh
```

The script generates random DB/OIDC/Web secrets in a mode-0600 file outside
the repository at `/tmp/opencode/digix-attendance-integration.env`. It starts
Compose project `digix-attendance-integration` on localhost ports 3200–3202,
8280 and 3201, then seeds three synthetic Keycloak identities in tenant
`attendance_integration`: `attendance.admin`, `attendance.employee` and
`attendance.approver`. Per-user passwords remain in
`/tmp/opencode/digix-attendance-integration-secrets/demo-users.json`; never
commit or print that file. Keycloak, Postgres and other named volumes are
project-prefixed and do not share state with the regular Compose project. It
also idempotently seeds two published synthetic apps, role permissions and one
linked Employee record. It intentionally does not create the share grant or
attendance activity; use the authorized C2 endpoint/API for those actions.

The two migration IDs are appended only under the dual integration gate. The
API registers `hr.attendance` in its catalog/module registry only under that
same gate. The attendance Web route `/app/<appId>/cham-cong` is hidden unless
`ATTENDANCE_INTEGRATION_ENABLED=true`; API authorization remains authoritative.
The page obtains its optional `myEmployee` ref from
`GET /v1/apps/<attendanceAppId>/attendance/me/employee`. The API derives this
ref from the authenticated membership, active Employee link and current
field-scoped C2 grant; zero or ambiguous links return no ref.

The integration Compose override publishes the isolated PostgreSQL service on
`127.0.0.1:3203` for a separate test database. Run the PostgreSQL suite without
the Attendance runtime gate so the suite can install and roll back its own
Attendance migrations:

```sh
# Create this disposable database once; it is separate from the integration DB.
docker compose --project-name digix-attendance-integration \
  --env-file /tmp/opencode/digix-attendance-integration.env \
  -f compose.yaml -f compose.attendance.integration.yaml \
  exec -T db createdb -U digix digix_attendance_pgtest

set -a
. /tmp/opencode/digix-attendance-integration.env
set +a
APP_ENV=development DB_HOST=127.0.0.1 DB_PORT=3203 \
  DB_USER=digix DB_PASSWORD="$POSTGRES_PASSWORD" \
  DB_NAME="$POSTGRES_DB" ATTENDANCE_TEST_DB=digix_attendance_pgtest \
  npm --prefix apps/api test -- --runInBand attendance.integration.spec.ts
```

The Gateway flow used to provision and exercise synthetic fixtures is
`node apps/api/src/attendance/attendance-gateway-e2e.mjs --prepare`; revoke
active test grants through the same script using `--revoke` and
`ATTENDANCE_GRANT_ID`. This script uses the protected generated credentials
file and does not print credentials.
Stop containers without deleting test data with:

```sh
sh apps/api/src/attendance/stop-integration-environment.sh
```

## Integration environment prerequisites

1. The integration startup applies `0020_attendance_foundation` and
   `0021_attendance_employee_read_grants` only in its project database. Its
   `hr.attendance` catalog/module registration and Web route are guarded by
   `APP_ENV=integration` plus `ATTENDANCE_INTEGRATION_ENABLED=true`; the
   default provider remains fail-closed.
2. Use `attendance.admin` through the isolated UI/API to issue a field-scoped,
   record-scoped, time-limited C2 grant to roles `employee` and `approver`.
   Use separate OIDC identities through APISIX; do **not** use a test header,
   static JWT or Web fixture server.
3. Through the integration UI/API, create a shift/assignment, one clock event
   and one submitted/approved request in a known time range. Record their IDs.
   Do not interpret missing clock events as absences or confirmed minutes as
   wages. Confirm a period only after its tenant-specific timezone, cutoff,
   shift, grace, leave/overtime, approver and correction rules are configured.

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

**Verified in the isolated integration project (2026-12-06):** the startup
seed publishes the synthetic Employee and Attendance apps, assigns
`employee`/`approver`/`attendance_manager` permissions and links one Employee
record. `attendance-gateway-e2e.mjs --prepare` issued a time-limited C2 grant
and exercised self clock, request submit/approve, wrong-actor denial and the
minimal self Employee lookup through APISIX with OIDC. A browser run signed in
as `attendance.employee` through Keycloak, opened
`/app/<attendanceAppId>/cham-cong`, saw the server-derived `myEmployee`,
punched in (event count 3 → 4), and after revoke the same page showed no linked
Employee, 0 assignments/events/requests and no clock action. Production still
omits the feature: gate-off tests assert no catalog feature, route or migration.
Keep this evidence in the integration PR, not as a production claim.
