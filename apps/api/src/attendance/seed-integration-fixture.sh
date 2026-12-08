#!/bin/sh

# Copyright 2026 DigiX Lab
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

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
