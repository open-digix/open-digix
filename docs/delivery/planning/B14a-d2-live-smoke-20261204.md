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

**Images rebuilt from committed source `ee2a512`:**

- `b14a-manual-d2-01-api:latest` — `sha256:a92ad5bb5202cc2125f371daff90691641c74b3e0fa046b2665ea7ac91a3dfdf`
- `b14a-manual-d2-01-ai-index-worker:latest` — `sha256:f04df66fb686c0683cd53f149ae8755b2c80638d47fa36a8028a4222fd49b092`

API and worker containers were recreated from these images before the final
runs below. The earlier `87912a7c…`/`3aaf0201…` pair came from the
uncommitted tree and is superseded.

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
returned 403 before reaching the service.

## Final synthetic smoke on committed source `ee2a512` (04/12/2026)

All commands below ran on project `b14a-manual-d2-01` with the images listed
above, synthetic rows only, and no tenant data. Scripts are in `infra/ai/`;
see its README for invocation.

- **Gateway / auth (`gateway-smoke.js`):** answered 200 with 1 citation;
  salary question 200 `no_evidence`; missing token 401; invalid signature 401;
  **expired JWT 401** (`INVALID_ACCESS_TOKEN`, client lifespan 1 s, waited
  past the 5 s clock-skew window); wrong tenant 403; wrong app 404; revoked
  app role 403. A 40-request burst produced 16 HTTP 429 responses at the
  Gateway. `audit_logs` recorded `answered`/`no_evidence`/`denied` without the
  question or answer text (`content_leak false`).
- **Live suggestion (`suggestion-smoke.js`):** v2.5 draft returned
  `suggested` with 1 citation; `builder_draft_revisions` stayed `0 -> 0` and
  the version stayed `draft`, so the suggestion did not write or publish.
  The prompt now requires the model to preserve the draft's `name` and
  scalar fields; without that, a live response was rejected as invalid.
- **Worker stop/start (`worker-smoke.sh`):** with the worker stopped, the job
  stayed `queued` with 0 chunks, `/health` returned 200 and ask returned
  `no_evidence`; after starting the worker the job succeeded with 1 chunk and
  ask returned `answered` with 1 citation. Synthetic rows were removed.
- **AI-off (`ai-off-smoke.js`, `AI_ENABLED=false`):** ask returned
  `unavailable/disabled` with **zero** provider calls, `/health` stayed 200
  and a Builder application read still returned the synthetic app. This is
  the AI-off regression after adding `@TenantScoped()`.

**Still open:** private verification of token scope/revocation/account
restriction; independent review and D0/D1/D2/D4 sign-off; live shared-source
cases (B13c resolver is still a stub); live in-flight revocation during
generation (unit-tested only); timeout/rate-limit/provider-error paths are
unit-tested and the Gateway 429 path is live, but provider 429/timeout was not
forced against the real Cloudflare endpoint. Do not treat this synthetic
smoke as approval to use real tenant data.

## Follow-up on PR #178 (04/12/2026)

- Re-ran `infra/smoke/b14a-prepare-db.sh` on the PR head
  `37f561d5c271ec2a2feacab64518bd93a4988236`: core migration,
  `db:verify`, AI migrations 0200–0202 and both idempotency repeats **PASS**.
  Redacted evidence manifest is local at
  `/tmp/opencode/b14a-db-pr178-20261204/` (not raw logs in the PR).
- Ran opt-in `ai-index.integration.spec.ts` on a newly created disposable
  pgvector `*_test` database (not the Compose DB): **20/20 PASS**, including
  shared-source eligibility, explicit material links and revoke policy.
  Embedding/inference in this suite are test doubles, not live shared-source
  proof. The test container was removed.
- Extended `worker-smoke.sh` on the dedicated project. Worker stopped:
  `queued`, 0 chunks, `/health` 200, ask `no_evidence`. After restart:
  `succeeded`, 1 chunk, ask `answered` with one citation. Injected HTTP 429
  and timeout at the adapter request boundary: both ask calls returned
  `unavailable/temporarily_unavailable`, `/health` stayed 200, and audit did
  not contain question or private upstream text. These are **fault-injected
  synthetic** responses, not real Cloudflare 429/timeout events.
- In the same isolated run, a **real Cloudflare inference** was started,
  then `ai.ask` was deleted from the live DB before inference completed.
  Repeated with a live source status/auth-revision revoke after the model
  request started. **Both** returned `no_evidence`, 0 citations and no
  answer text. This closes owner-role and owner-source in-flight cases at
  service level; a shared grant in-flight case still needs a real
  shared-file fixture.

The earlier “unit-tested only” qualification for owner-role in-flight
revocation is superseded by this follow-up. The complete D3 Gateway runner
(ERP/CRM/share/file/ClamAV 9/9 + 22/22) remains unrerun on the PR head;
the focused AI Gateway script is not a substitute.

## D3 full runner + live shared source (04/12/2026, follow-up)

**Supersedes the unrerun D3/shared-grant statements above.** On dedicated
project `b14a-manual-d2-01`, using API/worker images built from `ee2a512`
(same runtime source as PR `d1f2aa5`), the reproducible
`infra/ai/d3-shared-smoke.sh` fixture ran:

- `infra/smoke/b14a-gateway.mjs` read-only **9/9 PASS** and disposable
  **22/22 PASS** via APISIX. Three temporary Keycloak users, one temporary
  direct-grant client, two disposable tenants, published ERP/CRM fixture
  versions and a business record were created. EICAR was rejected; clean
  `text/plain` upload and signed content retrieval worked. `text/plain`
  was allowlisted **only** for this disposable stack. The Docker environment
  did not expose the configured host port, so a loopback-only proxy inside
  the isolated API container forwarded the runner to `gateway:9080`;
  APISIX authentication/routing remained in the path.
- Safe runner output is stored locally at
  `/tmp/opencode/b14a-d3-pr178-repro/{read-only,disposable}.json`; it
  contains case labels, HTTP status and duration, **no** JWT, provider
  token, prompt, response body or account ID. Temporary Keycloak
  user/client were deleted. Synthetic DB/file rows remain in the dedicated
  project volume for inspection; no shared stack was touched.
- A synthetic policy file uploaded through Gateway was scanned clean,
  selected/indexed by the live worker and linked to the disposable
  material. A share and explicit AI grant were inserted in the isolated DB.
  The real `SharedSourceResolverService` discovered one eligible source;
  ask in the target app returned `answered` with one `shared` citation.
  A second real Cloudflare inference was started and its **AI grant
  revoked while generation was in flight**. The result was `no_evidence`,
  zero citations, no answer text, and the resolver no longer discovered
  the source; audit metadata contained no question or policy text.

These tests demonstrate synthetic D3 and shared AI behavior. App/role/version
and AI grant fixtures were inserted directly into the isolated DB, **not**
through Builder publish or an AI-grant HTTP lifecycle. This is technical
evidence only: independent D0/D1/D2/D4 sign-off, token/account/data terms,
model revision/license/SBOM and production firewall review remain open.

## Reviewer follow-up (#178/#179)

- **D0:** Owner đã báo xác nhận thu hồi token cũ và token thay thế bị giới hạn
  theo account trong hồ sơ private; đây là xác nhận của **owner**, không phải
  bằng chứng reviewer đã tự đối chiếu quyền/scope/revocation trên dashboard.
  Hai ô D0 trong #179 được tick theo báo cáo owner; **loại dữ liệu được gửi
  tới Cloudflare và điều khoản vẫn chờ người có thẩm quyền ký**.
- **D2:** Kết quả chặn egress API/worker trên stack thử và quyết định
  host-only `api.cloudflare.com:443` có điều kiện đã có; Dũng đã review
  phạm vi D2 host-only. Reviewer hạ tầng vẫn phải đối chiếu độc lập điều
  kiện token giới hạn account, **đúng build/network policy và firewall dự
  kiến triển khai** trước khi ký D2, không lấy smoke stack thay firewall.
- **D3:** Chọn **một bộ để đối chiếu**: [JSON đã che dữ liệu của lượt
  `pr178-final`](../evidence/B14a-d3-pr178-20261204.json), source label
  `d1f2aa5`, runtime image build từ `ee2a512`; local
  `/tmp/opencode/b14a-d3-pr178-final/` chỉ là bản raw status/duration cùng
  lượt. Bỏ `pr178-repro` làm tham chiếu ký (đó là lượt trước). Manifest ghi
  full local image IDs và 9/9 + 22/22; không chứa token, Account ID, body
  hay signed URL. **Builder publish E2E chưa thử.** Reviewer chưa chứng kiến
  độc lập, và label source không được nhầm với image build từ toàn bộ PR head.
- **D4:** Lượt smoke cũ chỉ kiểm `no_evidence` sau revoke, **không chứng minh**
  model đã tạo câu trả lời hợp lệ; giữ owner-role, owner-source và shared-grant
  ở trạng thái **chờ xác minh lại** cho tới khi chạy script sửa theo review
  (kiểm đúng output lượt inference đó và citation index trước khi quan sát
  hệ thống loại bỏ). HTTP lifecycle AI grant và provider-side 429/timeout
  thực chưa thử, tách riêng khỏi fault injection.

### Rerun sau review Dũng — build mới (04/12/2026)

Đã rebuild trên workspace chứa bản sửa review (nhánh #178 tại
`868d90f6`, **có thay đổi chưa commit**), image IDs local API
`sha256:ee92623995462de073c3d2caf9f2ab40609f1672c256f2dc812487ad5868d493`
và worker
`sha256:ab40dcedd56d3ca1eb8a47857c9d4073b20c53487c07420df711c8eb1232c240`.
`worker-smoke.sh` PASS: mỗi lượt owner-role và owner-source đều ghi
`grounded_inference true`, sau revoke trả `no_evidence`, 0 citation.
`d3-shared-smoke.sh` PASS Gateway 9/9 + 22/22 và shared grant:
`grounded_inference true`, `no_evidence`, 0 citation, audit không lộ nội
dung. Script đã sửa chỉ set cờ khi **chính model response đó** có segment
không rỗng, nội dung “12 ngày” và citation index trỏ tới evidence; kiểm
DB mutation đúng một dòng và inference chưa hoàn thành tại thời điểm
mutation. Không lưu raw prompt/answer vào evidence. JSON Gateway của
lượt rebuild ở `/tmp/opencode/b14a-d3-review-rerun/` chỉ là evidence
local tham khảo; bộ D3 đã chọn để reviewer ký vẫn là manifest `pr178-final`
bên trên. **Reviewer D4 chưa chứng kiến/ký.**

Trên cùng build mới, `sh infra/ai/check-egress.sh` PASS cho **API và
worker**: chặn host không duyệt và route trực tiếp, Cloudflare qua proxy
không token trả 405, DB nội bộ vẫn tới được. Đây là **stack thử**, không
thay kiểm firewall/secret/account của deployment dự kiến; D2 vẫn chờ
reviewer hạ tầng ký.
