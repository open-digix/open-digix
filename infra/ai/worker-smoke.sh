#!/usr/bin/env bash

# Copyright 2026 DigiX Lab
#
# SPDX-License-Identifier: AGPL-3.0-or-later

# Synthetic index-worker stop/start smoke for the dedicated throwaway stack.
#
# Usage (from the repository root):
#   API_CONTAINER=b14a-manual-d2-01-api-1 \
#   WORKER_CONTAINER=b14a-manual-d2-01-ai-index-worker-1 \
#   infra/ai/worker-smoke.sh
#
# It stops the worker, seeds a synthetic source, verifies the API still answers
# (no_evidence) and /health stays up, then starts the worker and verifies the
# source is indexed and answered with a citation. Synthetic rows are removed.
set -euo pipefail

API_CONTAINER="${API_CONTAINER:?set API_CONTAINER}"
WORKER_CONTAINER="${WORKER_CONTAINER:?set WORKER_CONTAINER}"
case "$API_CONTAINER:$WORKER_CONTAINER" in
  b14a-*-api-1:b14a-*-ai-index-worker-1) ;;
  *) echo 'Only dedicated b14a-* API/worker containers are allowed.' >&2; exit 1 ;;
esac
api_project="${API_CONTAINER%-api-1}"
worker_project="${WORKER_CONTAINER%-ai-index-worker-1}"
if [ "$api_project" != "$worker_project" ]; then
  echo 'API and worker must belong to the same isolated project.' >&2
  exit 1
fi

cleanup() {
  docker start "$WORKER_CONTAINER" >/dev/null 2>&1 || true
  docker exec "$API_CONTAINER" node /tmp/worker-smoke.js cleanup >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker cp infra/ai/worker-smoke.js "$API_CONTAINER:/tmp/worker-smoke.js"
docker cp infra/ai/assert-grounded-inference.js "$API_CONTAINER:/tmp/assert-grounded-inference.js"
docker stop "$WORKER_CONTAINER" >/dev/null
docker exec "$API_CONTAINER" node /tmp/worker-smoke.js seed
docker exec "$API_CONTAINER" node /tmp/worker-smoke.js check-pending
docker start "$WORKER_CONTAINER" >/dev/null
docker exec "$API_CONTAINER" node /tmp/worker-smoke.js check-indexed
docker exec "$API_CONTAINER" node /tmp/worker-smoke.js check-failures
docker exec "$API_CONTAINER" node /tmp/worker-smoke.js check-revocation
