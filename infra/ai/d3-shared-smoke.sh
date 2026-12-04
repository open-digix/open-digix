#!/usr/bin/env bash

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

# Run only on a dedicated b14a-* Compose project with a healthy API, Gateway,
# Keycloak, worker and ClamAV. The API must allow text/plain uploads.
# API_CONTAINER=b14a-...-api-1 SOURCE_COMMIT=<sha> infra/ai/d3-shared-smoke.sh
set -euo pipefail

api="${API_CONTAINER:?set API_CONTAINER for the isolated project}"
case "$api" in
  b14a-*-api-1) ;;
  *) echo 'Only a dedicated b14a-* API container is allowed.' >&2; exit 1 ;;
esac
commit="${SOURCE_COMMIT:?set SOURCE_COMMIT to the tested source commit}"
[[ "$commit" =~ ^[a-f0-9]{7,40}$ ]] || {
  echo 'SOURCE_COMMIT must be a Git commit hash.' >&2
  exit 1
}
evidence="${EVIDENCE_DIR:-/tmp/opencode/b14a-d3-shared-${commit:0:8}}"
mkdir -p "$evidence"
chmod 700 "$evidence"

docker cp infra/ai/d3-fixture.js "$api:/tmp/b14a-d3-fixture.js"
docker cp infra/ai/d3-gateway-run.mjs "$api:/tmp/b14a-d3-run.mjs"
docker cp infra/smoke/b14a-gateway.mjs "$api:/tmp/b14a-gateway.mjs"
docker cp infra/ai/shared-live-smoke.js "$api:/tmp/b14a-shared-live.js"
docker cp infra/ai/assert-grounded-inference.js "$api:/tmp/assert-grounded-inference.js"

fixture_created=false
cleanup() {
  if [ "$fixture_created" = true ]; then
    docker exec "$api" node /tmp/b14a-d3-fixture.js cleanup || true
  fi
}
trap cleanup EXIT

docker exec "$api" node /tmp/b14a-d3-fixture.js
fixture_created=true
docker exec -e "SOURCE_COMMIT=$commit" "$api" node /tmp/b14a-d3-run.mjs read-only
docker cp "$api:/tmp/b14a-d3-${commit:0:8}-read-only/gateway.json" "$evidence/read-only.json"
docker exec -e "SOURCE_COMMIT=$commit" "$api" node /tmp/b14a-d3-run.mjs disposable
docker cp "$api:/tmp/b14a-d3-${commit:0:8}-disposable/gateway.json" "$evidence/disposable.json"
chmod 600 "$evidence/read-only.json" "$evidence/disposable.json"
docker exec "$api" node /tmp/b14a-shared-live.js
echo "PASS D3 9+22 and live shared/grant revocation; evidence: $evidence"
