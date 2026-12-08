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
  ! grep -qx 'ATTENDANCE_INTEGRATION_ENABLED=true' "$ENV_FILE"
then
  echo "Refusing OIDC test-client setup outside the integration environment." >&2
  exit 1
fi

cd "$ROOT"
docker compose \
  --project-name "$PROJECT" \
  --env-file "$ENV_FILE" \
  -f compose.yaml \
  -f compose.attendance.integration.yaml \
  exec -T keycloak sh -ec '
    cli=/opt/keycloak/bin/kcadm.sh
    "$cli" config credentials \
      --server http://localhost:8080 \
      --realm master \
      --user "$KC_BOOTSTRAP_ADMIN_USERNAME" \
      --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null 2>&1
    id=$("$cli" get clients -r digix -q clientId=attendance-gateway-test \
      --fields id --format csv --noquotes 2>/dev/null | tail -n 1)
    if [ -z "$id" ] || [ "$id" = "[]" ]; then
      "$cli" create clients -r digix \
        -s clientId=attendance-gateway-test \
        -s name="Attendance Gateway Test Client" \
        -s enabled=true \
        -s protocol=openid-connect \
        -s publicClient=true \
        -s bearerOnly=false \
        -s standardFlowEnabled=false \
        -s implicitFlowEnabled=false \
        -s directAccessGrantsEnabled=true \
        -s serviceAccountsEnabled=false >/dev/null
      id=$("$cli" get clients -r digix -q clientId=attendance-gateway-test \
        --fields id --format csv --noquotes | tail -n 1)
    fi
    "$cli" update "clients/$id" -r digix \
      -s directAccessGrantsEnabled=true >/dev/null
    if ! "$cli" get "clients/$id/protocol-mappers/models" -r digix |
      grep -q digix-api-audience
    then
      "$cli" create "clients/$id/protocol-mappers/models" -r digix \
        -s name=digix-api-audience \
        -s protocol=openid-connect \
        -s protocolMapper=oidc-audience-mapper \
        -s consentRequired=false \
        -s '\''config={"included.client.audience":"digix-api","id.token.claim":"false","access.token.claim":"true","lightweight.claim":"false"}'\'' \
        >/dev/null
    fi
  '
echo "Configured a local-only OIDC password-grant client for Gateway tests."
