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

# Read-only check on a dedicated, running Compose project. No token is used or printed.
set -eu

case "${COMPOSE_PROJECT_NAME:-}" in
  b14a-*) ;;
  *) echo 'Set COMPOSE_PROJECT_NAME=b14a-<dedicated-project>.' >&2; exit 1 ;;
esac

root="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$root"

check() {
  service="$1"
  echo "Checking outbound from $service"
  docker compose -f compose.yaml -f compose.ai.yaml -f compose.ai-isolated.yaml \
    --profile ai-worker exec -T "$service" node -e '
      (async () => {
        const request = async (url, timeout = 8000) => {
          try { return await fetch(url, { signal: AbortSignal.timeout(timeout) }); }
          catch { return null; }
        };
        if (await request("https://example.com") || await request("http://example.com"))
          throw new Error("Unapproved host is reachable through proxy");
        // A failed direct route is crucial: environment proxy variables alone do not isolate.
        // Node samples NODE_USE_ENV_PROXY at startup; use a fresh subprocess.
        const { spawnSync } = require("node:child_process");
        const direct = spawnSync(process.execPath, [
          "-e", "Promise.all([\"https://example.com\", \"http://example.com\", \"https://api.cloudflare.com\"].map(url => fetch(url, {signal:AbortSignal.timeout(8000)}).then(()=>true,()=>false))).then(results=>process.exit(results.some(Boolean)?1:0))"
        ], { env: { ...process.env, NODE_USE_ENV_PROXY: "0", HTTPS_PROXY: "", HTTP_PROXY: "", https_proxy: "", http_proxy: "" }, timeout: 10000 });
        if (direct.status !== 0) throw new Error("Direct outbound is reachable (or test failed)");
        const provider = await request("https://api.cloudflare.com/client/v4/accounts/00000000000000000000000000000000/ai/v1/embeddings", 30000);
        if (!provider || provider.status !== 405)
          throw new Error("Cloudflare endpoint unavailable through proxy (expected 405 for unauthenticated GET)");
        const internal = await new Promise((resolve) => {
          const socket = require("node:net").connect(5432, "db");
          socket.setTimeout(3000);
          socket.once("connect", () => { socket.destroy(); resolve(true); });
          socket.once("error", () => resolve(false));
          socket.once("timeout", () => { socket.destroy(); resolve(false); });
        });
        if (!internal) throw new Error("Internal DB connection unavailable");
        console.log("PASS: blocked example.com, blocked direct route, reached Cloudflare host and internal DB (no token)");
      })().catch((error) => { console.error(error.message); process.exitCode = 1; });
    '
}

check api
check ai-index-worker
