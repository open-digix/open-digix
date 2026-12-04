# AI configuration preflight

Run `node infra/ai/check-config.mjs` from the repository root. This reads
`.env` plus any process-environment overrides, prints only field names and
safe diagnostics, and never contacts a provider. It accepts
`AI_API_KEY_FILE_HOST` without reading or printing the token. For an alternate local
file, pass its path as the first argument. Do not pass a token on the
command line or commit one to `.env`.

This checks the **selected Cloudflare model pair** and its 1024-dimensional
embedding contract. A successful check is **not** approval or evidence that
AI works. Follow the D0–D4 gates in
`docs/delivery/planning/B14a-hoan-thien.md`: written approval of the exact
account/models/data terms; rotated, restricted deployment secret; isolated
API and worker egress; AI migrations/indexing; and synthetic AI-on tests
through Gateway with a reviewer. Until then keep `AI_ENABLED=false` and
`AI_PROVIDER_APPROVED=false`.

## Synthetic smoke scripts

Run these only on the dedicated throwaway Compose project with synthetic
rows. They never print the provider token or account ID. The Gateway script
removes its temporary Keycloak user/client and the worker/AI-off scripts
remove their synthetic rows; Gateway and suggestion source rows remain in
the disposable DB for inspection. Never run them on a shared stack.

- `gateway-smoke.js` — copy into the API container and run with `node`:
  seeds a published source, creates a temporary Keycloak user/client, then
  checks answered/no-evidence, missing/invalid/**expired** JWT, wrong
  tenant/app, revoked role, Gateway rate limiting, and that audit rows do not
  contain question or answer text.
  `docker cp infra/ai/gateway-smoke.js <api>:/tmp/ && docker exec <api> node /tmp/gateway-smoke.js`
- `suggestion-smoke.js` — same copy/run pattern. Calls the live suggestion
  service on a v2.5 draft and asserts a suggestion with citation while the
  draft revision count and `draft` status are unchanged.
- `worker-smoke.sh` — host-side orchestration:
  `API_CONTAINER=<api> WORKER_CONTAINER=<worker> infra/ai/worker-smoke.sh`.
  Stops the worker, seeds a source, checks `/health` and `no_evidence`, then
  starts the worker and checks a successful index and cited answer. It also
  injects provider 429/timeout responses (without calling Cloudflare for
  these fault cases), checks `/health` and audit redaction, then starts a
  **real Cloudflare inference** and separately revokes `ai.ask` and the
  selected source in the DB while each request is in flight. Both answers
  must be discarded. Synthetic rows are removed.
- `ai-off-smoke.js` — copy into the API container and run with
  `docker exec -e AI_ENABLED=false <api> node /tmp/ai-off-smoke.js`. Asserts
  `unavailable/disabled` with zero provider calls while a Builder read and
  `/health` still work.
- `d3-shared-smoke.sh` — host-side D3 + live shared-source orchestration:
  `API_CONTAINER=b14a-<project>-api-1 SOURCE_COMMIT=<sha> infra/ai/d3-shared-smoke.sh`.
  **Only** on a dedicated `b14a-*` stack with healthy Gateway, Keycloak,
  ClamAV, worker, AI-on and `text/plain` allowed by the upload config.
  Copies the existing D3 Gateway runner into the API container and uses a
  loopback-only proxy there for environments with no published host ports.
  Seeds two tenants/ERP/CRM and temporary Keycloak identities, runs the
  runner's 9 read-only and 22 disposable cases, then uploads/indexes a
  synthetic file, binds it to a share/AI grant, checks a cited cross-app
  answer and revokes the grant **during** live inference. The temporary
  Keycloak identities are removed; synthetic DB/file rows remain on the
  dedicated project volume. Evidence JSON files contain safe HTTP
  statuses/durations only; JWTs are confined to a mode-600 temporary
  file in the API container and deleted during cleanup. Never publish
  `docker compose config`, `docker inspect` environment data or raw logs.

These scripts are technical evidence, not D0/D1/D2/D4 approval.
