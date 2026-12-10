#!/bin/sh

# Copyright 2026 DigiX Lab
#
# SPDX-License-Identifier: AGPL-3.0-or-later

set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../../.." && pwd)
ENV_FILE=${ATTENDANCE_INTEGRATION_ENV_FILE:-/tmp/opencode/digix-attendance-integration.env}
PROJECT=digix-attendance-integration

if [ ! -f "$ENV_FILE" ]; then
  echo "Integration environment file not found; nothing stopped." >&2
  exit 1
fi

cd "$ROOT"
docker compose \
  --project-name "$PROJECT" \
  --env-file "$ENV_FILE" \
  -f compose.yaml \
  -f compose.attendance.integration.yaml \
  down
echo "Stopped isolated Attendance integration containers; volumes and test credentials are retained."
