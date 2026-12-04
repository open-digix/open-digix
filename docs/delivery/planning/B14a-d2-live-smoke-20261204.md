# B14a D2 — isolated egress smoke (04/12/2026)

**Scope:** dedicated project `b14a-sol-d2-20261204`, AI disabled, no AI
token, no tenant data sent to provider. Existing `digix` and other Compose
projects were not modified. Port overrides: Keycloak 8280, workflow 8282,
S3 8533, storage admin 12735 (localhost only). Compose inputs:
`compose.yaml`, `compose.ai.yaml`, `compose.ai-isolated.yaml`, with
`--profile ai-worker`.

**Result:** `infra/ai/check-egress.sh` passed for both the running API
and the running `ai-index-worker`. Each service rejected HTTP and HTTPS
`example.com` through the proxy, could not make direct HTTP/HTTPS outbound
connections (including direct Cloudflare), reached Cloudflare's endpoint
through the proxy (unauthenticated GET returned HTTP 405), and reached
internal DB. Docker network inspection showed API and worker on the
internal default network only; the `ai-egress` sidecar alone also joined
`ai-provider-outbound`. Five local `infra/ai/*.test.mjs` tests passed.
No model inference, embedding or provider credential was tested.

**Worker startup fix:** the worker previously restarted because `AiModule`
instantiated unrelated workflow configuration. `AiWorkerModule` now starts
only the required index/storage/authorization graph plus audit dependency.
AI migrations 0200–0202 were run on this **dedicated disposable DB**; the
worker stayed running afterward. Do not infer AI indexing success from
this AI-off/network-only check.

**Reproducibility limit:** `npm ci` timed out in Docker while rebuilding the
API image (twice). For this network smoke, a previously built Node 24 API
image was tagged under the dedicated project; the locally built current
`apps/api/dist` was copied into the stopped **dedicated worker container**
before restarting it. This does not establish a reproducible image built
from the final source. Rebuild from source and rerun the check before D2
sign-off on a deployment image.

**Remaining D2 review:** CONNECT proxy allows only `api.cloudflare.com:443`
and verifies public DNS results and TLS/SNI before tunneling, but it cannot
inspect the HTTPS path or force requests to one Cloudflare account. Restrict
the token to the approved account and decide whether host-only egress meets
the approved policy; otherwise add an enforcing path-aware gateway. Review
Docker/host firewall and non-AI services (the internal network also prevents
ClamAV signature updates). Have an independent reviewer witness the final
image/policy and negative tests. This smoke is technical evidence, **not**
approval to set `AI_ENABLED=true` or sign D2/D4.

## Re-run on images built from current working tree

After the first smoke, the operator built fresh project images (04/12/2026):
`b14a-manual-d2-01-api:latest` =
`sha256:270d6fc83a142f6ea78e4912601a15bbffd42790dd4ddb98466b1988e21fc98a`;
`b14a-manual-d2-01-ai-index-worker:latest` =
`sha256:e1df332022ee07434041fb31269bee089b069ba6ab52878aa19367c816bec7e0`.
These were built from the **uncommitted working tree** based on `0fd8d1f`;
record a commit and rebuild if the source changes before final sign-off.

On a new dedicated project `b14a-manual-d2-01` with the same three Compose
files and isolated localhost ports, API and proxy started from these images
with `AI_ENABLED=false`, `AI_PROVIDER_APPROVED=false`, `AI_API_KEY=`. AI
migrations 0200–0202 succeeded, then the worker started from its freshly
built image without copying local files into the container. The complete
`sh infra/ai/check-egress.sh` returned PASS for **both** API and worker:
HTTP/HTTPS `example.com` blocked through proxy, direct outbound (including
direct Cloudflare) blocked, unauthenticated Cloudflare GET returned 405
through the proxy, and internal DB reachable. Docker inspection confirmed
only `ai-egress` joined the outbound network; API was healthy, worker
running. This closes the earlier **image reproducibility limit for this
specific uncommitted tree**; host-only policy was subsequently accepted
under the condition below, while token-scope verification and independent
review remain open. No provider token or tenant content was used.

**Policy decision (requester, 04/12/2026):** accept host-only egress to
`api.cloudflare.com:443` for D2, conditional on a **new token restricted to
the approved account**. This does not prove token scope or approve enabling
AI; the account owner must verify token revocation/replacement and account
restriction, and an independent reviewer must witness the final policy and
tests. Path-aware gateway is not required for this approved D2 scope.

**Account-owner statement (04/12/2026):** the previously exposed token was
revoked and its replacement is restricted to the approved account. This is
the requester's confirmation, **not** an independent check of dashboard
scope, permissions or revocation. Do not include the token or account ID in
the evidence; reviewer should verify the scope privately.

## AI-on live smoke with synthetic data (04/12/2026)

After the requester accepted D2 host-only egress, the same dedicated project
`b14a-manual-d2-01` was restarted with AI enabled, a provider-approved
configuration and the key mounted as a Docker secret at
`/run/secrets/ai_api_key`. The key was not placed in `.env`, Compose config,
container environment, logs or this document. Only synthetic seed data was
used; no tenant content was sent to the provider.

**Images built from the current working tree:**

- `b14a-manual-d2-01-api:latest` — `sha256:87912a7c13e728919ba0c9b297744810ca8ed1b76693320ca7275f8bd1bb2a01`
- `b14a-manual-d2-01-ai-index-worker:latest` — `sha256:3aaf02018892b52b2f6bf470616364bc0f89239d109e809f14e74551ade19f9a`

These are still built from the **uncommitted working tree** based on
`0fd8d1f`; commit and rebuild before final sign-off if the source changes.

**Live result:** the synthetic E2E seeded a disposable tenant, application,
role, published version and `published_config` source, then queued one index
job. The worker embedded the chunk with the approved embedding model
(1024 dimensions), the job succeeded with 1 chunk, and `AiAskService`
answered the leave question with exactly one citation. The answer text was
`Nhân viên có 12 ngày phép năm.` A salary question and an unrelated question
both returned `no_evidence`; repeating the three questions produced the same
results. This call path was service-level inside the API container, not HTTP
through the Gateway with a Keycloak JWT.

**Defect found and fixed during the smoke:** the approved chat model wraps
its JSON answer in a Markdown fence. The previous strict `JSON.parse` turned
every real answer into `no_evidence`. A shared `parseModelJson` helper now
strips at most one fence before strict validation and is used by both ask and
suggestion flows. The ask prompt now lets the model abstain with
`{"segments":[]}`, which maps to `no_evidence`, and chat requests use
`temperature: 0` so grounded output is reproducible. Unit tests cover fenced
JSON, abstention and the sampling setting.

**HTTP Gateway follow-up:** a disposable Keycloak user and direct-grant client
were created only in this isolated project, with an app role granting `ai.ask`
on the synthetic source. With the isolated project's `OIDC_ISSUER` set to its
Keycloak port (8280), `POST /v1/apps/:appId/ai/ask` via APISIX returned HTTP
200 `answered` with 1 citation for the leave question and HTTP 200
`no_evidence` for the salary question. Missing/invalid bearer token returned
401; wrong tenant and revoked app role returned 403; wrong app returned 404.
The Keycloak user and client were deleted after each run. This also found and
fixed a missing `@TenantScoped()` decorator on `AiController`: previously the
verified context was never populated, so every authenticated AI route
returned 403 before reaching the service. The source is still synthetic; the
test did not use a real tenant identity or test an *expired* token.

**Still open:** private verification of token scope; independent review and
D2/D4 sign-off. Do not treat this synthetic smoke as approval to use real
tenant data.
