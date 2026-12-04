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

# Disposable, isolated PostgreSQL/pgvector migration verification. Never points at Compose volumes.
set -eu

root="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
api="$root/apps/api"
image='pgvector/pgvector:0.8.0-pg17-bookworm@sha256:40b404964359299eefdd5f8518facf1886c562848cf4de13b6eaf91cb70c2b87'
name="digix-b14a-$(date +%s)-$$"
evidence="${EVIDENCE_DIR:-/tmp/opencode/$name}"
mkdir -p "$evidence"
chmod 700 "$evidence"

if [ ! -d "$api/node_modules" ]; then
  echo 'Install dependencies in apps/api with npm ci first.' >&2
  exit 1
fi
if ! command -v docker >/dev/null || ! command -v openssl >/dev/null; then
  echo 'Docker and openssl are required.' >&2
  exit 1
fi
password="$(openssl rand -hex 24)"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || :
}
trap cleanup EXIT HUP INT TERM

# No host-mounted volume; Docker selects a free loopback port.
docker run -d --rm --name "$name" \
  -e POSTGRES_USER=digix -e POSTGRES_DB=digix_b14a_test \
  -e "POSTGRES_PASSWORD=$password" -p 127.0.0.1::5432 "$image" >/dev/null
port="$(docker port "$name" 5432/tcp | sed -n 's/^127\.0\.0\.1:\([0-9][0-9]*\)$/\1/p')"
if [ -z "$port" ]; then
  echo 'Could not determine isolated DB port.' >&2
  exit 1
fi
ready=0
for _attempt in $(seq 1 30); do
  if docker exec "$name" pg_isready -q -U digix -d digix_b14a_test; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" != 1 ]; then
  echo 'Isolated DB was not ready.' >&2
  exit 1
fi

export DB_HOST=127.0.0.1 DB_PORT="$port" DB_USER=digix
export DB_NAME=digix_b14a_test DB_PASSWORD="$password"
run_logged() {
  label="$1"
  shift
  if ! (cd "$api" && "$@" >"$evidence/$label.log" 2>&1); then
    echo "FAIL $label; inspect $evidence/$label.log (do not publish raw logs)" >&2
    exit 1
  fi
}
run_logged core-migrate npm run db:migrate
run_logged core-verify npm run db:verify
run_logged ai-migrate npm run ai:migrate
# Repeat to verify checksums/idempotency.
run_logged core-repeat npm run db:migrate
run_logged ai-repeat npm run ai:migrate
docker exec "$name" psql -U digix -d digix_b14a_test -At \
  -c "SELECT version() UNION ALL SELECT 'pgvector ' || extversion FROM pg_extension WHERE extname = 'vector'" \
  >"$evidence/versions.txt"
docker exec "$name" psql -U digix -d digix_b14a_test -At \
  -c "SELECT id || ' ' || checksum FROM schema_migrations ORDER BY id" \
  >"$evidence/migrations.txt"
for migration in 0200_ai_index 0201_ai_source_grants 0202_ai_material_links; do
  if ! grep -q "^$migration " "$evidence/migrations.txt"; then
    echo "Missing AI migration: $migration" >&2
    exit 1
  fi
done
{
  printf 'run_utc=%s\n' "$(date -u +%FT%TZ)"
  printf 'source_commit=%s\n' "${SOURCE_COMMIT:-unverified}"
  printf 'image=%s\n' "$image"
  printf 'image_id=%s\n' "$(docker image inspect "$image" --format '{{.Id}}')"
  printf 'database=disposable digix_b14a_test\n'
  printf 'db_verify=passed\nai_migrations=0200,0201,0202\n'
  printf 'gateway_smoke=not_run (separate isolated Gateway stack/token required)\n'
} >"$evidence/manifest.txt"
echo "PASS disposable migrations and schema verification; evidence: $evidence"
