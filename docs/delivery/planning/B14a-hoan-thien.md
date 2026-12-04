# Kế hoạch hoàn thiện B14a — smoke, license/model và AI go/no-go

**Lập ngày:** 04/12/2026
**Owner thực hiện/tổng hợp:** An
**Reviewer kỹ thuật và chứng kiến:** Dũng (hoặc người độc lập được đội chỉ định; An không tự ký phần mình làm).
**Nguồn:** [kế hoạch triển khai](../ke-hoach-trien-khai-chi-tiet-v2.5.md) §R5, [checklist](../checklist-doi-chieu-ke-hoach-v2.5.md), [SRS v2.5](../../product/requirements/SRS%20DigiX%20Lab%20-%20%C4%90%E1%BA%B7c%20t%E1%BA%A3%20y%C3%AAu%20c%E1%BA%A7u%20ph%E1%BA%A7n%20m%E1%BB%81m.md) FR-AI-05/NFR-AI-01.

## Hiện trạng và quyết định chặn

- Đã merge script DB/Gateway smoke và kiểm kê (#164, #169).
  [Lần chạy trên stack riêng](B14a-live-smoke-20261203.md) đạt read-only 9/9 và disposable 22/22 với token thật, nhưng app/role/version là fixture DB synthetic, không phải Builder publish E2E.
  DB sạch đã kiểm migrations 0200–0202. Đây là **bằng chứng kỹ thuật một phần**, không đóng các cổng R04/R05.
- Bài thử outbound từ API tới `example.com` vẫn trả HTTP 200; chưa có chính sách egress đạt.
  Đã chọn model ID và người yêu cầu báo thử trực tiếp REST synthetic thành công;
  chưa có benchmark tiếng Việt, kiểm tích hợp adapter/Gateway hoặc bằng chứng đầy đủ license/SBOM.
- **Quyết định phạm vi ngày 04/12 ([issue #173](https://github.com/open-digix/open-digix/issues/173)):** người yêu cầu đã chọn sửa SRS FR-AI-05/NFR-AI-01 và [roadmap v2.5](../roadmap-v2.5.md) sang API AI bên thứ ba có kiểm soát thay cho yêu cầu model nội bộ.
  PR #172 thêm adapter Gemini/Cloudflare; nay đã duyệt model ID Cloudflare nhưng chưa duyệt [bộ cấu hình/điều khoản đầy đủ](B14a-model-candidates.md). Sửa SRS không tự cấp quyền gửi dữ liệu tenant hoặc bật AI.

**Cổng D0 — quyết định triển khai cụ thể, chưa đạt:** An trình một bộ provider/account/model/dimensions, loại dữ liệu tenant được phép chuyển, mục đích, điều khoản xử lý/retention/region, quota/chi phí, người có thẩm quyền và ngày duyệt.
Quyết định của người yêu cầu về **phương án** đã ghi trong SRS/roadmap, nhưng không thay thế phê duyệt dữ liệu/provider cụ thể, review kỹ thuật và đánh giá khả thi của đội.
**Cập nhật 04/12:** người yêu cầu đã chọn Cloudflare Workers AI và phê duyệt **model ID**
embedding `@cf/baai/bge-m3`, chat `@cf/aisingapore/gemma-sea-lion-v4-27b-it`
(xem [hồ sơ D0](B14a-model-candidates.md)). Người yêu cầu xác nhận Workers Free
và báo kết quả REST synthetic: batch 2 embedding `[0, 1]`, mỗi vector 1024
chiều; chat có nội dung (161 ký tự). Chưa có bằng chứng độc lập, chưa kiểm qua
adapter, chưa chốt account ID, điều khoản dữ liệu hoặc egress. Token từng bị
lộ trong chat; cần chủ tài khoản xác nhận đã thu hồi trước khi dùng tiếp.
Không đánh dấu D0 đạt chỉ từ quyết định này.

Giữ `AI_ENABLED=false`, `AI_PROVIDER_APPROVED=false` và không cấp key/dữ liệu thật tới khi D0 và ranh giới mạng D2 đạt.
Nếu chỉ chứng minh AI-off, ghi rõ FR-AI-05 còn thiếu và trình quyết định no-go/điều chỉnh phạm vi; không đổi checkbox để hợp hạn.

## Các chặng và bằng chứng bàn giao

| Chặng                     | Việc cụ thể / phụ thuộc                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Người làm → người xác nhận                                                          | Điều kiện qua chặng                                                                                                                                                                                                                                                                            |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D0 — duyệt bộ cấu hình AI | Theo hướng đã quyết định trong SRS/roadmap, đề nghị một provider/account/tier và cặp model embedding/chat, dimensions, loại dữ liệu/PII được gửi, mục đích, điều khoản region/retention/huấn luyện, quota/chi phí, owner/ngày duyệt. | An soạn → người có thẩm quyền duyệt dữ liệu/provider; đội xác nhận khả thi | Biên bản/ticket có giá trị cụ thể và link điều khoản; không suy phê duyệt từ merge #172 hoặc `AI_PROVIDER_APPROVED`. |
| D1 — cấu hình + license | Pin provider/account, model/revision/dimensions, xác minh API embedding batch và tiếng Việt; rà DPA, quota/chi phí, key qua secret (không để trong repo), license/SBOM/notices đúng phiên bản image Keycloak/APISIX/ClamAV/SeaweedFS/PostgreSQL/pgvector. Không cần weights nội bộ; không lấy license adapter làm license model/provider. | An tổng hợp → Dũng/reviewer độc lập kiểm; người có thẩm quyền duyệt license/dữ liệu | Bảng [license](B14a-license-inventory.md) điền phiên bản **thực chạy**, URL điều khoản/license đúng phiên bản, nghĩa vụ/phương án thay thế; chưa xác minh phải để mở. |
| D2 — ranh giới triển khai | Stack Compose riêng với project/ports/volumes riêng; môi trường không chia sẻ DB/secret. Deny-by-default outbound cho API **và** worker, chỉ cho phép proxy/host/path provider đã duyệt; kiểm DNS/TLS, redirect, key rotation. Không công bố `docker compose config`/`inspect` có secret. | An + người phụ trách hạ tầng → reviewer | Test âm `example.com` từ **cả API lẫn worker** bị từ chối, kết nối nội bộ hoạt động; chỉ endpoint đã duyệt kết nối được. Lưu chính sách và kết quả đã che secret. |
| D3 — DB + Gateway smoke   | Trên source commit cuối cùng, chạy [script DB sạch](B14a-smoke.md) (core + AI migrations, `db:verify`, chạy lại/idempotency); dựng stack riêng và chạy runner read-only/disposable qua APISIX, token thật, hai tenant. Không dùng `down -v` trên project nhóm; fixture/hủy dữ liệu chỉ trong project thử.                                                                                                                                                                                                                         | An chạy → người khác chứng kiến/đối chiếu                                           | Manifest image/commit/env không có secret; ca DB đạt và Gateway 9/9 + 22/22 (hoặc bản runner mới có danh sách ca/đếm mới rõ ràng). Bất kỳ FAIL nào giữ log và chạy lại trên commit sửa; kết quả 03/12 không tự áp cho build mới.                                                               |
| D4 — AI-on + quyền        | Chỉ sau D0–D2: dùng **dữ liệu synthetic** và model/provider đúng bản được duyệt; kiểm batch/thứ tự/dimensions embedding, build/rebuild index, hỏi đáp tiếng Việt có citation thật, `no_evidence`, gợi ý nháp không tự publish, disabled/timeout/rate limit. Qua Gateway thử owner-app và nguồn chia sẻ; JWT cũ, đổi app/tenant, nguồn/role/grant/share bị thu hồi **trước prompt và trong khi sinh**; kiểm kết quả, citation, log/audit không lộ nội dung. Kiểm worker dừng/khởi động và AI lỗi không dừng H/P/D.                 | An triển khai/chạy → Dũng hoặc reviewer độc lập chứng kiến                          | Báo cáo riêng `TC-AI-01..05`, `TC-AI-REV`, `TC-AI-ISO`, `TC-AI-OFF` theo [ma trận nghiệm thu](../ke-hoach-nghiem-thu-v2.5.md): từng ca Đạt/Không đạt/Chưa thử, thời điểm, commit/env, bước thực tế, evidence đã che dữ liệu, người chạy/chứng kiến. Không lấy unit/mock hay AI-off thay AI-on. |
| D5 — kết luận             | Rà kết quả license/SBOM, D0–D4 và blocker; reviewer độc lập ký nhận phần kỹ thuật. Cập nhật checklist B14a và bàn giao R04/R05/B14b/F10 các ca phụ thuộc; quyết định go/no-go theo phạm vi đã duyệt.                                                                                                                                                                                                                                                                                                                              | An tổng hợp → reviewer + người quyết go/no-go                                       | Chỉ `[x]` B14a khi đúng phạm vi được duyệt, automation/DB/Gateway/AI-on và giấy phép/egress có bằng chứng; không tự đánh dấu R04/R05 chỉ vì B14a `[x]`.                                                                                                                                        |

## Thứ tự ưu tiên và lịch đề nghị (không phải cam kết nghiệm thu)

1. **Ngay 04/12:** quyết định hướng API bên thứ ba đã được người yêu cầu ghi vào SRS/roadmap; tiếp theo trình D0 **provider/dữ liệu cụ thể**. Song song lập danh sách phiên bản/license/SBOM còn thiếu, chuẩn bị stack và testcase **AI-off** không có dữ liệu thật gửi ngoài. Chỉ định reviewer độc lập nếu Dũng không rảnh.
2. **Sau D0:** D1/D2 là điều kiện bắt buộc trước AI-on; kiểm tra tích hợp thật D3/D4 sau khi có model/key/tài nguyên và chính sách mạng. Ghi thời gian thực tế, không hồi tố.
3. **Trước hạn nộp 17:00 06/12:** nếu D0–D4 không kịp, công bố blocker, FR-AI-05/TC-AI còn thiếu và xin quyết định phạm vi/go-no-go. Không biến “provider được hỗ trợ trong code”, smoke AI-off hay CI xanh thành bằng chứng AI đạt.

**Không thuộc B14a một mình:** B14b backup/restore, F10 Web regression và biên bản R00–R05 phải có owner/bằng chứng riêng; B14a bàn giao log và blocker cho các luồng đó, không ký thay.

## Tiến độ thực hiện 04/12/2026 (chưa phải biên bản nghiệm thu)

- **D0:** người yêu cầu báo đã lưu Account ID trong hồ sơ private; không sao chép
  ID/token sang repo. Chưa có bằng chứng reviewer đối chiếu account/tier, ký
  phạm vi dữ liệu, điều khoản/region/retention hoặc xác nhận thu hồi token từng
  lộ. Xem [hồ sơ đề xuất](B14a-model-candidates.md); **chưa đạt D0**.
- **D1:** đã có model ID và kết quả REST synthetic do người yêu cầu báo, 1024
  chiều. Bảng [license](B14a-license-inventory.md) vẫn còn image SBOM/notices,
  điều khoản model và benchmark tiếng Việt phải được reviewer rà. Chưa pin
  model revision do provider không cung cấp bằng chứng revision trong kết quả.
  Unit test `ai.config.spec.ts` + `third-party-ai.adapter.spec.ts` (gồm 429,
  timeout, vector sai, tool-call, output quá lớn): 20/20 đạt trên mã hiện tại;
  `apps/api` build đạt; toàn bộ Jest: 120 suite/814 test đạt, 6 suite/33 test
  bị skip. Model đã chạy live với dữ liệu synthetic (embedding 1024 chiều,
  chat tiếng Việt có citation), nhưng chưa có benchmark tiếng Việt, pin
  revision hay review license; test mock không chứng minh chất lượng.
- **D2:** đã thêm `compose.ai-isolated.yaml` (chỉ dùng cùng `compose.yaml` và
  `compose.ai.yaml` trên project Compose **riêng**), mạng mặc định `internal`,
  sidecar CONNECT proxy chỉ cho `api.cloudflare.com:443` và test
  `infra/ai/check-egress.sh` cho cả API/worker. Node 24 `fetch` đã có test xác
  nhận đi qua proxy; unit test proxy chặn host khác và DNS private.
  **Cập nhật cuối 04/12:** đã chạy `infra/ai/check-egress.sh` trên project
  riêng `b14a-manual-d2-01` với API **và** worker: HTTP/HTTPS `example.com`
  bị chặn, kết nối trực tiếp (kể cả Cloudflare) bị chặn, Cloudflare qua proxy
  trả 405 khi GET không token, DB nội bộ truy cập được; chỉ sidecar
  `ai-egress` vào mạng outbound. Người yêu cầu đã chấp nhận **host-only**
  `api.cloudflare.com:443` (D2) với điều kiện token mới giới hạn đúng
  account. Đây là bằng chứng kỹ thuật trên stack riêng; **chưa có reviewer
  độc lập chứng kiến** và chưa xác minh độc lập scope/revocation của token,
  nên D2 vẫn **chưa ký đạt**. Phép thử Docker tạm với mạng `--internal` xác
  nhận Node 24 không truy cập trực tiếp `example.com`; phép thử sidecar tách
  riêng xác nhận chặn `example.com` và tới host Cloudflare (HTTP 405 khi GET
  không token). DNS Cloudflare trả nhiều IP, có IP không bắt tay TLS được;
  proxy đã bổ sung thử các IP công khai kế tiếp. Proxy chỉ giới hạn **host**,
  không nhìn thấy HTTPS path vì CONNECT không giải mã TLS; nếu bắt buộc khóa
  `/client/v4/accounts/{id}/ai/v1`, cần proxy kiểm path có TLS
  termination/giải pháp hạ tầng khác. Chỉ dùng token giới hạn account và
  không dùng sidecar làm căn cứ cho phép dữ liệu thật. Mạng internal mặc định
  cũng chặn dịch vụ khác cập nhật ra ngoài (ví dụ ClamAV); chuẩn bị signature
  DB thích hợp trên stack riêng trước Gateway smoke.
- **D3 (DB):** chạy lại DB disposable bằng
  `sh infra/smoke/b14a-prepare-db.sh`: PASS core migrate/verify + AI migrations
  0200–0202 và lặp idempotent, PostgreSQL/pgvector version tại
  `/tmp/opencode/b14a-db-20261204-sol/` (local, không công bố raw log).
  Manifest: source `0fd8d1f`, 04/12/2026 02:35:54 UTC; script và schema không
  thay đổi sau lần chạy. **Đã chạy lại DB disposable** trên PR head
  `37f561d5` và PASS core migrate/verify, AI migrations 0200–0202,
  idempotency (evidence private
  `/tmp/opencode/b14a-db-pr178-20261204/`). Bộ `ai-index.integration.spec.ts`
  chạy trên DB `_test` disposable riêng: 20/20 PASS, gồm truy vấn shared
  grant/link/revoke ở tầng DB (model vẫn là test double). Gateway unit runner 4/4.
  **Cập nhật:** runner `infra/smoke/b14a-gateway.mjs` đã chạy lại trên
  image API/worker build từ `ee2a512` (runtime source AI không đổi đến
  `d1f2aa5`), project riêng `b14a-manual-d2-01`: **read-only 9/9,
  disposable 22/22 PASS** qua APISIX với 2 tenant, 3 Keycloak user
  synthetic, ERP/CRM, share, upload file sạch và EICAR. Fixture chèn
  app/role/published version trực tiếp trên DB riêng; **không chứng minh**
  Builder publish E2E. Keycloak user/client tạm đã xóa; bản ghi DB synthetic
  còn trên volume project thử. Evidence chỉ status/duration/error code tại
  `/tmp/opencode/b14a-d3-pr178-repro/`; không chứa token/body.
- **D4 (synthetic, 04/12):** trên commit `ee2a512`, image API
  `sha256:a92ad5bb…` và worker `sha256:f04df66f…`, project riêng
  `b14a-manual-d2-01`, đã chạy các smoke trong `infra/ai/` với dữ liệu
  synthetic:
  - service-level và HTTP qua Gateway: hỏi đáp tiếng Việt `answered` + 1
    citation, câu lương `no_evidence`; thiếu/sai/hết hạn JWT 401; sai
    tenant/role bị thu hồi 403; sai app 404; Gateway trả 429 khi burst.
  - gợi ý nháp live trả `suggested` + 1 citation, không ghi revision và
    version vẫn `draft`.
  - worker dừng: job `queued`, `/health` 200, ask `no_evidence`; worker chạy
    lại: job `succeeded`, 1 chunk, ask `answered` + citation. Tiếp tục
    thử inject HTTP 429/timeout ở adapter: ask
    `unavailable/temporarily_unavailable`, `/health` 200, audit không lộ
    câu hỏi/upstream body. Đây là **fault injection**, không phải lỗi thật
    từ Cloudflare.
  - Bắt đầu inference **Cloudflare thật** rồi lần lượt thu hồi `ai.ask`
    và nguồn own-app trên DB khi mỗi request chưa hoàn thành: cả hai trả
    `no_evidence`, 0 citation, không trả nội dung. Ca thu hồi quyền/nguồn
    owner-app trong lúc sinh đã đạt ở mức service-level.
  - File `text/plain` synthetic được upload và scan sạch qua Gateway, liên
    kết material/share/AI grant trên DB thử; resolver thực tìm thấy 1 nguồn
    chia sẻ và ask ở target app trả `answered` + citation `shared`. Thu hồi
    AI grant trong DB sau khi inference Cloudflare đã bắt đầu: trả
    `no_evidence`, 0 citation; resolver không còn trả nguồn, audit không lộ
    nội dung. Đây là smoke service-level của nguồn shared với fixture grant
    DB, **không phải** ca cấp/revoke AI grant qua HTTP.
  - **Review Dũng #178:** các assertion revoke trước đây chưa chứng minh
    chính lượt inference bị thu hồi đã sinh câu trả lời. Bản smoke sửa kiểm
    output JSON không rỗng, nội dung có căn cứ và citation index hợp lệ trước
    khi xác nhận response sau revoke `no_evidence`; rerun trên image mới:
    owner role, owner source, shared grant đều `grounded_inference true`,
    `no_evidence`, 0 citation. Đây là bằng chứng kỹ thuật synthetic,
    **chưa có reviewer D4 ký**. Image mới và giới hạn xem
    [báo cáo D2/D3/D4](B14a-d2-live-smoke-20261204.md).
  - `AI_ENABLED=false`: ask `unavailable/disabled`, 0 provider call, Builder
    read và `/health` vẫn hoạt động.
  - audit không chứa nội dung câu hỏi/câu trả lời.
  Chi tiết và giới hạn ở
  [báo cáo D2/AI-on](B14a-d2-live-smoke-20261204.md). **Còn mở kỹ thuật:**
  timeout/429 thật từ Cloudflare (đã fault-inject + 429 ở Gateway), bộ câu
  tiếng Việt mở rộng và reviewer độc lập chứng kiến/ký.
  - **Retest reviewer trên main `9a9ae54`:** tạo app → lưu nháp → xuất bản →
    mở runtime **qua API** đạt; cấp và thu hồi quyền nguồn AI **qua HTTP API**
    đạt (đóng khoảng trống lifecycle grant trước đây); bộ tích hợp AI trên
    PostgreSQL 20/20. Luồng duyệt yêu cầu mua bị chặn bởi lỗi ERP 500
    (`42P08`) nên **TC-AI-05 chưa tích**. Vì vậy D4 vẫn **chưa ký đạt** và
    chưa đủ điều kiện dùng dữ liệu thật.
- **D5:** chưa có người độc lập chứng kiến hoặc ký go/no-go. **Đề nghị no-go
  dùng dữ liệu thật ở thời điểm ghi nhận** vì D0/D1/D2/D4 chưa ký; đây không
  phải quyết định thay người có thẩm quyền. Giữ `AI_ENABLED=false`,
  `AI_PROVIDER_APPROVED=false` ngoài project thử và checklist B14a/R04/R05
  mở.

Để kiểm D2 sau khi có stack tách biệt và secret an toàn: đặt project name
`b14a-<tên-riêng>`, dùng cả ba file Compose nêu trên, `--profile ai-worker`,
**không** chạy `down -v` trên project chung. Khi API, DB và worker đã chạy,
chạy `COMPOSE_PROJECT_NAME=b14a-<tên-riêng> sh infra/ai/check-egress.sh`.
Script không dùng token: thử `example.com` qua proxy và trực tiếp (phải bị
chặn), tới Cloudflare (chỉ xác nhận kết nối host, không xác nhận model/account)
và DB nội bộ. Lưu kết quả đã che secret + chính sách firewall/Compose và có
reviewer đối chiếu. Chỉ sau khi D0–D2 đạt mới thử D4 bằng synthetic.
