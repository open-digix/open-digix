#!/bin/sh

# Copyright 2026 DigiX Lab
#
# SPDX-License-Identifier: AGPL-3.0-or-later

set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../../.." && pwd)
ENV_FILE=${ATTENDANCE_INTEGRATION_ENV_FILE:-/tmp/opencode/digix-attendance-integration.env}
PROJECT=digix-attendance-integration

if [ ! -f "$ENV_FILE" ] ||
  ! grep -qx 'APP_ENV=integration' "$ENV_FILE" ||
  ! grep -qx 'ATTENDANCE_INTEGRATION_ENABLED=true' "$ENV_FILE" ||
  ! grep -qx 'POSTGRES_DB=digix_attendance_integration' "$ENV_FILE"
then
  echo "Refusing to seed without the expected isolated integration environment." >&2
  exit 1
fi

cd "$ROOT"
docker compose \
  --project-name "$PROJECT" \
  --env-file "$ENV_FILE" \
  -f compose.yaml \
  -f compose.attendance.integration.yaml \
  exec -T db \
  psql -v ON_ERROR_STOP=1 -U digix -d digix_attendance_integration \
  < apps/api/src/attendance/attendance-integration-fixture.sql
echo "Synthetic Employee/Attendance apps, roles and Employee record are ready in the isolated integration database."
