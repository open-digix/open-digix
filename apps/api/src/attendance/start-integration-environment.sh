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
SECRETS_DIR=/tmp/opencode/digix-attendance-integration-secrets
PROJECT=digix-attendance-integration

if [ ! -f "$ENV_FILE" ]; then
  umask 077
  random_secret() { openssl rand -hex 32; }
  {
    printf 'APP_ENV=integration\n'
    printf 'ATTENDANCE_INTEGRATION_ENABLED=true\n'
    printf 'POSTGRES_DB=digix_attendance_integration\n'
    printf 'POSTGRES_PASSWORD=%s\n' "$(random_secret)"
    printf 'KEYCLOAK_DB_NAME=keycloak_attendance_integration\n'
    printf 'KEYCLOAK_DB_PASSWORD=%s\n' "$(random_secret)"
    printf 'KEYCLOAK_ADMIN=attendance-admin\n'
    printf 'KEYCLOAK_ADMIN_PASSWORD=%s\n' "$(random_secret)"
    printf 'FLOWABLE_DB_NAME=flowable_attendance_integration\n'
    printf 'FLOWABLE_DB_PASSWORD=%s\n' "$(random_secret)"
    printf 'FLOWABLE_REST_ADMIN_PASSWORD=%s\n' "$(random_secret)"
    printf 'S3_ACCESS_KEY_ID=%s\n' "$(openssl rand -hex 12)"
    printf 'S3_SECRET_ACCESS_KEY=%s\n' "$(random_secret)"
    printf 'SEAWEEDFS_ADMIN_PASSWORD=%s\n' "$(random_secret)"
    printf 'FILE_URL_SIGNING_KEY=%s\n' "$(random_secret)"
    printf 'GATEWAY_OIDC_CLIENT_SECRET=%s\n' "$(random_secret)"
    printf 'AUTH_SECRET=%s\n' "$(random_secret)"
    printf 'KEYCLOAK_PORT=8280\n'
    printf 'FLOWABLE_PORT=8288\n'
    printf 'S3_PORT=18333\n'
    printf 'SEAWEEDFS_ADMIN_PORT=12536\n'
    printf 'GATEWAY_PORT=3201\n'
    printf 'WEB_PORT=3200\n'
    printf 'WEB_APP_PORT=3202\n'
    printf 'OIDC_ISSUER=http://localhost:8280/realms/digix\n'
    printf 'AUTH_KEYCLOAK_ISSUER=http://localhost:8280/realms/digix\n'
    printf 'AUTH_KEYCLOAK_INTERNAL_URL=http://keycloak:8080\n'
    printf 'AUTH_URL=http://localhost:3200\n'
    printf 'WEB_APP_AUTH_URL=http://localhost:3202\n'
    printf 'WEB_CONTROL_PUBLIC_URL=http://localhost:3200\n'
    printf 'WEB_APP_PUBLIC_URL=http://localhost:3202\n'
    printf 'DEMO_USERS_ENABLED=true\n'
  } > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

chmod 600 "$ENV_FILE"
mkdir -p "$SECRETS_DIR"
chmod 700 "$SECRETS_DIR"

cd "$ROOT"
dc() {
  docker compose \
    --project-name "$PROJECT" \
    --env-file "$ENV_FILE" \
    -f compose.yaml \
    -f compose.attendance.integration.yaml \
    "$@"
}

dc config --quiet
dc up --detach --build --wait --wait-timeout 600
sh apps/api/src/attendance/configure-integration-oidc-client.sh
dc --profile demo run --rm demo-users
sh apps/api/src/attendance/seed-integration-fixture.sh
printf 'Attendance integration stack is isolated in Compose project %s.\n' "$PROJECT"
printf 'Gateway: http://localhost:3201  Control UI: http://localhost:3200  App UI: http://localhost:3202\n'
printf 'Synthetic account credentials: %s/demo-users.json (do not commit or print).\n' "$SECRETS_DIR"
