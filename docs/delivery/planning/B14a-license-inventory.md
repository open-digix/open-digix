# B14a — kiểm kê license, model và ranh giới triển khai (03/12/2026)

**Owner:** An · **Reviewer:** Dũng. Đây là kiểm kê từ cấu hình/source, **không phải** xác nhận pháp lý hay bằng chứng model chạy thật. Hướng triển khai đã chuyển sang [API bên thứ ba](B14a-model-candidates.md); không bật AI chỉ bằng cách đặt `AI_PROVIDER_APPROVED=true`.

| Thành phần              | Bản đang khai báo / thực tế                                                                                                        | Bằng chứng license                                                                                                                                         | Trạng thái và việc còn thiếu                                                                                                                                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL              | `compose.yaml`: `postgres:17-alpine`; `compose.ai.yaml` thay DB bằng image pgvector PostgreSQL 17                                  | [PostgreSQL License](https://www.postgresql.org/about/licence/)                                                                                            | License upstream đã biết; ghi **server version + image ID/digest thực tế** từ run manifest, rà SBOM image trước release.                                                                                                     |
| pgvector                | `compose.ai.yaml`: `pgvector/pgvector:0.8.0-pg17-bookworm@sha256:40b404964359299eefdd5f8518facf1886c562848cf4de13b6eaf91cb70c2b87` | [LICENSE tại tag v0.8.0](https://github.com/pgvector/pgvector/blob/v0.8.0/LICENSE) — PostgreSQL License                                                    | Version/source và license đã đối chiếu; kiểm extension version thật trong DB thử và SBOM image.                                                                                                                              |
| ClamAV                  | `compose.yaml`: `clamav/clamav:1.4` (**tag chưa pin digest/patch version**)                                                        | [COPYING tại tag clamav-1.4.0](https://github.com/Cisco-Talos/clamav/blob/clamav-1.4.0/COPYING.txt) — GPL-2.0-or-later với ngoại lệ OpenSSL nêu trong file | Chưa chứng minh image `1.4` đúng bản 1.4.0; phải lấy version/image digest, kiểm nghĩa vụ phân phối source, DB chữ ký và SBOM trước release. Smoke EICAR trên stack riêng chỉ chứng minh quét/chặn, không chứng minh license. |
| Adapter AI bên thứ ba | OpenAI-compatible HTTPS tới Gemini hoặc Cloudflare Workers AI; Bearer key từ Docker secret, không cho URL tùy ý | [Gemini](https://ai.google.dev/gemini-api/docs/openai) · [Cloudflare](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/) | Đã chạy Cloudflare qua adapter với synthetic data trên stack thử riêng, egress host-only đã được người yêu cầu chấp nhận; vẫn cần duyệt nhà cung cấp, điều khoản xử lý dữ liệu, retention/region, quota và chứng kiến chính sách D2. |
| Model embedding | Cloudflare `@cf/baai/bge-m3`, cấu hình 1024 chiều trên stack thử | [Model card](https://developers.cloudflare.com/workers-ai/models/bge-m3/) và [hồ sơ D0](B14a-model-candidates.md) | Index live synthetic với 1 chunk, embedding 1024 chiều, hỏi đáp tiếng Việt có citation; vẫn thiếu benchmark rộng, revision pin và điều khoản dữ liệu/tài khoản; không tải weights về. |
| Model inference | Cloudflare `@cf/aisingapore/gemma-sea-lion-v4-27b-it` trên stack thử | [Model card](https://developers.cloudflare.com/workers-ai/models/gemma-sea-lion-v4-27b-it/) và [hồ sơ D0](B14a-model-candidates.md) | Live synthetic answer/no_evidence/suggestion qua adapter/Gateway đạt; vẫn thiếu benchmark rộng, model revision, điều khoản và reviewer xác nhận; không tải weights về. |
| Image Gateway / lưu trữ | APISIX `3.13.0-debian`, SeaweedFS `4.53` trong `compose.yaml`                                                                      | Chưa lưu bằng chứng license **đúng image/tag**                                                                                                             | Ghi image ID/digest, SBOM, license và notices trước release. Không suy từ tên upstream.                                                                                                                                      |
| Sidecar egress thử riêng | `node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530` trong `compose.ai-isolated.yaml` | [Node.js LICENSE](https://github.com/nodejs/node/blob/v24.x/LICENSE) (chưa đối chiếu đúng digest và gói hệ điều hành) | Chỉ dùng trên project disposable; lấy SBOM/notices đúng digest, kiểm license các gói trong image và phiên bản thực chạy trước khi ký D1. |

## Cổng cấu hình/egress

- `loadAiConfig` mặc định `AI_ENABLED=false` và provider `none`; khi bật yêu cầu `AI_PROVIDER_APPROVED=true`, key, model embedding/inference và dimensions. Phạm vi duyệt là đúng provider/account/model embedding/model inference/dimensions ghi trong [biên bản đề xuất](B14a-model-candidates.md); đổi giá trị phải duyệt lại. Cờ triển khai **không** tự đối chiếu biên bản hay thay chứng cứ về điều khoản và quyền chuyển dữ liệu tenant. Biến cũ `AI_MODEL_APPROVED`, `AI_EMBEDDING_URL`, `AI_INFERENCE_URL` đã bỏ và bị từ chối khi còn tồn tại.
- Adapter chỉ cho phép hai endpoint HTTPS cố định, fetch từ chối redirect. Kiểm URL **không thay thế** network egress: chỉ mở outbound cần thiết tới provider đã duyệt và đo bài thử kết nối ngoài bị từ chối.
- `compose.ai.yaml` không khai báo runtime/weights; key phải do secret của môi trường cung cấp. Đã chạy synthetic AI-on với Docker secret và network policy trên project disposable, nhưng chưa có reviewer chứng kiến, thỏa thuận xử lý dữ liệu hay benchmark đủ rộng. Giữ `AI_ENABLED=false` ngoài project thử; không ký R04/R05.
- Không lưu token, mật khẩu, prompt/chunk/answer vào manifest hoặc log smoke. `infra/smoke/b14a-prepare-db.sh` xuất version, checksum migration và image ID; Gateway runner chỉ ghi nhãn ca, HTTP status, duration và error code.

**Kết quả thử DB riêng 03/12/2026:** `/tmp/opencode/b14a-db-20261203-sol-v2/` ghi PostgreSQL **17.6**, pgvector **0.8.0**, image ID `sha256:40b404964359299eefdd5f8518facf1886c562848cf4de13b6eaf91cb70c2b87`; core verify 32 bảng, 26 FK âm, 15 integrity âm và rollback=true; migration 0200/0201/0202 chạy và lặp lại không lỗi. Nguồn mã lúc chạy: `3cd6cb9` cộng thay đổi B14a/fixture verify-schema **chưa commit**. Đây là bằng chứng kỹ thuật DB, **không** phải license/model/runtime/Gateway đã đạt.

**Chạy lại sau PR #160 và FK version của PR #163:** `/tmp/opencode/b14a-db-20261203-sol-post160/`, source `c0033c5e9145c10f9a4cb8cb85fd41ff6e2f91e6`; 32 bảng, **27** ca FK âm, 15 ca integrity âm, rollback=true; migrations 0200–0202 chạy và lặp đạt. Bản sửa fixture cũ của B14a được thay bằng bản đầy đủ đã merge ở #160. Kết quả vẫn chỉ là DB thử riêng, không phải Gateway E2E hay nghiệm thu model/license.

**Cập nhật kỹ thuật PR #178 (04/12):** DB disposable ở
`/tmp/opencode/b14a-db-pr178-20261204/` đã PASS trên source
`37f561d5`: core migrations, `db:verify`, AI migrations 0200–0202 và hai
lần chạy lặp. PostgreSQL 17.6, pgvector 0.8.0 trên stack thử; ClamAV
thực chạy 1.4.7 với signature 28191 (không suy license 1.4.0 từ tag
`clamav/clamav:1.4`). Bộ tích hợp pgvector/shared-grant DB 20/20 đạt trên
DB `_test` mới dùng test doubles; test đó không thay live shared-source qua
Gateway. Chưa lấy SBOM/notices đúng image digest, chưa có rà license độc
lập hay model revision; D1 tiếp tục mở.

### D1 bổ sung theo review #178 — inventory theo image thực chạy

Các digest dưới đây là **local image IDs** ghi nhận từ build smoke, không
phải registry manifest digest, chữ ký phát hành hay bằng chứng license. Không
suy rằng image mới ở môi trường triển khai có cùng thành phần:

| Thành phần | Image ID `sha256:` (rút gọn; đầy đủ trong [manifest D3](../evidence/B14a-d3-pr178-20261204.json)) | Cơ sở license | Còn thiếu trước khi ký D1 |
| --- | --- | --- | --- |
| API / AI worker | `a92ad5bb5202` / `f04df66fb686` | Dockerfile + lockfile của repo; `npm sbom --sbom-format cyclonedx --omit dev` trên workspace API tạo CycloneDX 1.5, 32 components **trực tiếp** (file cục bộ `/tmp/opencode/b14a-api-deps-sbom.json`) | Chưa có **SBOM image-level** và license của toàn bộ dependencies/transitives + base layers tương ứng hai image IDs; 32 components không phải SBOM đầy đủ của image |
| Keycloak 26.8.2 | `c68e286cacd8` | Upstream Keycloak, Apache-2.0; [repository](https://github.com/keycloak/keycloak) | Chưa đối chiếu NOTICE/SBOM theo digest |
| APISIX 3.13.0 Debian | `c5c7a55ebb5c` | Upstream APISIX, Apache-2.0; [repository](https://github.com/apache/apisix) | Chưa đối chiếu NOTICE/SBOM theo digest |
| ClamAV runtime 1.4.7 | `ac15046e6106` | Upstream ClamAV, GPL-2.0-or-later kèm ngoại lệ OpenSSL nêu trong [COPYING](https://github.com/Cisco-Talos/clamav/blob/clamav-1.4.0/COPYING.txt); cần đối chiếu lại bản 1.4.7 | Chưa đối chiếu nghĩa vụ phân phối/license phụ thuộc image (tag 1.4 không phải version runtime 1.4.0) |
| SeaweedFS 4.53 | `ccad23e18639` | Upstream SeaweedFS, Apache-2.0; [repository](https://github.com/seaweedfs/seaweedfs) | Chưa đối chiếu NOTICE/SBOM theo digest |
| pgvector/PostgreSQL 17 | `40b404964359` | [pgvector PostgreSQL License](https://github.com/pgvector/pgvector/blob/master/LICENSE), [PostgreSQL License](https://www.postgresql.org/about/licence/) | Chưa có SBOM/NOTICE image-level |
| Node 24 Bookworm (egress proxy) | `873f586f3794` | [Node.js license](https://github.com/nodejs/node/blob/main/LICENSE) và [Debian copyright](https://www.debian.org/doc/debian-policy/ch-docs.html#copyright-information) | Chưa có SBOM/NOTICE image-level |

**Model revision:** tài liệu Cloudflare hiện công bố
[`@cf/baai/bge-m3`](https://developers.cloudflare.com/workers-ai/models/bge-m3/)
và [`@cf/aisingapore/gemma-sea-lion-v4-27b-it`](https://developers.cloudflare.com/workers-ai/models/gemma-sea-lion-v4-27b-it/)
dưới dạng **model ID**, không thấy immutable revision trong trang công khai
đã kiểm. Quyết định đề xuất cho người duyệt D1: hoặc chấp nhận rủi ro provider
có thể đổi revision dưới cùng ID, với monitoring/regression + rollback/AI-off,
hoặc giữ D1 **chưa đạt** cho dữ liệu thật cho tới khi có cơ chế pin/xác minh
revision. **Chưa có người có thẩm quyền ký quyết định này.** Các trang model
ghi “zero data retention”; điều khoản áp dụng account/loại dữ liệu và license
model vẫn phải được owner/pháp chế xác minh riêng, không tự suy từ model card.

Sau sửa review #178, rebuild API/worker trên workspace thử tạo local image
IDs `sha256:ee92623995462de073c3d2caf9f2ab40609f1672c256f2dc812487ad5868d493`
và `sha256:ab40dcedd56d3ca1eb8a47857c9d4073b20c53487c07420df711c8eb1232c240`.
Đây là **build mới, không phải hai image D3 `pr178-final`** trong bảng.
Đã chạy Syft v1.57.2 (binary kiểm checksum release) trên **tám image
thực chạy**, gồm API/worker mới: manifest
[CycloneDX/image IDs/checksum](../evidence/B14a-image-sbom-pr178-20261204.json).
SBOM đầy đủ theo image nằm cục bộ tại
`/tmp/opencode/b14a-<name>-image.cdx.json`; chưa đưa raw artifacts lên
GitHub trước khi kiểm đường dẫn/metadata nhạy cảm. Nhiều component không
có license được scanner nhận diện: cần reviewer đối chiếu SBOM, notices,
nghĩa vụ phân phối và registry digest **của đúng build triển khai**. D1
tiếp tục mở, không coi quét tự động là legal sign-off.

## Mẫu quyết định nhà cung cấp và model

| Vai trò | Provider/model | Tài khoản/điều khoản/region/retention | Kích thước vector/API contract | Benchmark tiếng Việt | Duyệt bởi |
| --- | --- | --- | --- | --- | --- |
| Embedding | Cloudflare `@cf/baai/bge-m3` — model ID được người yêu cầu phê duyệt 04/12 | Người yêu cầu xác nhận Workers Free; chưa duyệt account/điều khoản chuyển dữ liệu | Batch 2 vector 1024 chiều do người yêu cầu báo; adapter live index 1 chunk synthetic đạt | Một số câu tiếng Việt đạt; benchmark rộng chưa thử | Chờ reviewer và duyệt bộ cấu hình D0 |
| Inference | Cloudflare `@cf/aisingapore/gemma-sea-lion-v4-27b-it` — model ID được người yêu cầu phê duyệt 04/12 | Người yêu cầu xác nhận Workers Free; chưa duyệt account/điều khoản chuyển dữ liệu | Chat live synthetic trả answered/no_evidence/suggestion có citation qua adapter | Smoke câu phép/lương đạt; benchmark rộng chưa thử | Chờ reviewer và duyệt bộ cấu hình D0 |
