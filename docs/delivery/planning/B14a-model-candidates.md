# B14a — đề xuất AI dùng API bên thứ ba (03/12/2026)

**Thay hướng triển khai:** không chạy llama.cpp hoặc tải weights nội bộ. Adapter
gọi trực tiếp Gemini API hoặc Cloudflare Workers AI qua HTTPS, dùng Bearer API
key/token từ secret của môi trường. Đây là phương án kỹ thuật, **chưa** được
phê duyệt chuyển dữ liệu tenant cho nhà cung cấp; giữ `AI_ENABLED=false` và
`AI_PROVIDER_APPROVED=false` cho đến khi có quyết định. Gateway smoke
[03/12](https://github.com/open-digix/open-digix/pull/169) không thử dịch vụ AI bên thứ ba.

**Quyết định người yêu cầu ngày 04/12/2026 — chỉ phê duyệt cặp model đề xuất:**
chọn Cloudflare Workers AI với embedding
[`@cf/baai/bge-m3`](https://developers.cloudflare.com/workers-ai/models/bge-m3/)
và chat
[`@cf/aisingapore/gemma-sea-lion-v4-27b-it`](https://developers.cloudflare.com/workers-ai/models/gemma-sea-lion-v4-27b-it/).
Người yêu cầu cho biết account là Workers Free và đã thử trực tiếp hai endpoint
với dữ liệu synthetic (chi tiết dưới đây). Phê duyệt model ID **không** phê
duyệt chuyển dữ liệu tenant thật, region/retention, egress hay bật AI; D0 vẫn
mở. Chỉ dùng dữ liệu synthetic cho các thử nghiệm tiếp theo.

## Hồ sơ D0 — Cloudflare Workers Free (đang chờ duyệt đầy đủ)

| Mục | Giá trị / bằng chứng | Còn thiếu |
| --- | --- | --- |
| Provider/account | Cloudflare Workers AI; chủ tài khoản xác nhận **Workers Free** và báo đã lưu Account ID trong hồ sơ private. Không đưa ID/token vào repo/chat/evidence. | Reviewer **chưa có bằng chứng đã đối chiếu độc lập** account/tier với dashboard và hồ sơ private; cần ghi người xác nhận/ngày. |
| Cặp model | Embedding `@cf/baai/bge-m3`; chat `@cf/aisingapore/gemma-sea-lion-v4-27b-it` — người yêu cầu đã duyệt hai model ID. | Xác nhận revision/điều khoản license từng model và khả năng triển khai thực tế; thay model phải duyệt lại. |
| API contract, vector | Người yêu cầu báo thử trực tiếp batch 2 embedding `indices: [0, 1]`, 1024 chiều; adapter/worker đã index live synthetic với 1024 chiều, ask tiếng Việt có citation và `no_evidence`. Compose/loader nay yêu cầu **khai báo dimensions rõ ràng khi AI-on**, bge-m3 chỉ nhận 1024. | Chưa có benchmark tiếng Việt đủ rộng/batch lớn hơn 2 hoặc reviewer độc lập chứng kiến; đây là smoke synthetic, không phải phê duyệt dữ liệu thật. |
| Dữ liệu/mục đích | Thử REST với hai câu embedding và một câu chat **synthetic**; đề xuất chỉ synthetic để kiểm tương thích, tìm kiếm và trả lời có dẫn nguồn. Không cho phép PII, chunk tài liệu/câu hỏi tenant thật. | Người có thẩm quyền phê duyệt phạm vi chuyển dữ liệu và mục đích bằng văn bản trước khi dùng dữ liệu thật; reviewer kiểm prompt/log. |
| Điều khoản dữ liệu | [Data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/) (đối chiếu 04/12/2026): Cloudflare nói không dùng Customer Content để huấn luyện; request inference thông thường không lưu input/output sau xử lý, trừ tính năng lưu trạng thái/log/cache và ngoại lệ an toàn, pháp lý; metadata vận hành có thể được lưu. [Self-Serve Agreement](https://www.cloudflare.com/terms/) áp dụng tùy tài khoản. | Người có thẩm quyền rà hợp đồng/DPA, license/AUP của từng model, region xử lý và retention theo tài khoản/tính năng thực tế; không suy ra cam kết residency hay chấp thuận dữ liệu tenant từ trang giới thiệu. Không bật AI Gateway logging/caching. |
| Quota/chi phí | [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) (đối chiếu 04/12/2026): Workers Free có **10.000 Neurons/ngày**, reset 00:00 UTC; vượt giới hạn request lỗi, không tự nâng Paid. Hai model đã thử trả response; không có bằng chứng số Neurons đã dùng. Ngân sách chủ ý **0 USD**, không mua gói/credit. | Owner theo dõi dashboard, giới hạn lượt thử và dừng khi hết quota; reviewer xác nhận không bật billing/paid feature. |
| An toàn token/egress | **Chủ tài khoản đã xác nhận** token từng lộ đã thu hồi và token mới giới hạn account (xem [báo cáo D2](B14a-d2-live-smoke-20261204.md)). Đã thử egress host-only API/worker trên stack riêng. | Đây là **lời xác nhận của owner**, **chưa có evidence reviewer đối chiếu riêng** quyền/scope/revocation trên dashboard và firewall triển khai. Không dùng lại token cũ. |
| Quyết định D0 | Người yêu cầu đã duyệt model ID; owner báo account/tier và rotation. Bộ Cloudflare/Workers Free/1024 chỉ được thử với synthetic trên stack riêng. | **Chưa có chữ ký người có thẩm quyền về loại dữ liệu tenant được gửi**, mục đích và điều khoản; reviewer account/token chưa xác nhận riêng. D0 chưa đạt cho dữ liệu thật. |

| Nhà cung cấp | Endpoint cố định trong code | Model cần chọn | Điều kiện |
| --- | --- | --- | --- |
| [Gemini](https://ai.google.dev/gemini-api/docs/openai) | `https://generativelanguage.googleapis.com/v1beta/openai` | embedding: `gemini-embedding-001` hoặc phiên bản được duyệt; chat: model Gemini được duyệt | Xác nhận dimensions thực tế và khả năng batch qua endpoint OpenAI-compatible; xác nhận điều khoản xử lý/lưu dữ liệu theo tài khoản/tier sử dụng. |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/) | `https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1` | **Đã chọn model ID:** embedding `@cf/baai/bge-m3`, chat `@cf/aisingapore/gemma-sea-lion-v4-27b-it`; chưa duyệt cấu hình triển khai đầy đủ | Batch 2 qua REST báo 1024 chiều; cần kiểm adapter thực, chính sách dữ liệu, khu vực xử lý, quota và chất lượng tiếng Việt. |

## Cấu hình triển khai

- Chọn `AI_PROVIDER=gemini` hoặc `cloudflare`; cấp key qua
  `AI_API_KEY_FILE`/Docker secret (không để token trong environment
  container), **không** ghi vào Git/`.env`/Compose config/evidence.
  Cloudflare cần thêm `AI_CLOUDFLARE_ACCOUNT_ID` (32 ký tự hex).
- `AI_PROVIDER_APPROVED=true` **chỉ áp dụng cho một bộ cấu hình đã được owner
  duyệt**: `AI_PROVIDER`, `AI_CLOUDFLARE_ACCOUNT_ID` (nếu dùng Cloudflare),
  `AI_EMBEDDING_MODEL`, `AI_INFERENCE_MODEL` và
  `AI_EMBEDDING_DIMENSIONS`. Biên bản/ticket duyệt phải ghi **giá trị cụ thể**
  của từng trường, tài khoản/tier, danh mục dữ liệu tenant được gửi, mục đích
  sử dụng, điều khoản xử lý, region/retention, owner và ngày duyệt; không ghi
  key. Mới duyệt model ID cho synthetic; **chưa duyệt phạm vi dữ liệu thật**.
  Thay provider, account, model hoặc
  dimensions phải duyệt lại, đặt cờ về `false` trước khi đổi và rebuild index
  khi đổi embedding. Cờ trong code là **gate vận hành**, không tự đối chiếu
  với ticket/pháp chế; người triển khai chịu trách nhiệm kiểm đúng bộ đã duyệt.
  Chỉ sau đó mới bật `AI_ENABLED=true` cho **phạm vi được duyệt**. Stack
  disposable đã bật AI với dữ liệu synthetic để kiểm thử, không suy ra quyền
  bật ở môi trường dữ liệu thật.
- Các biến cũ **đã bỏ**: `AI_MODEL_APPROVED`, `AI_EMBEDDING_URL`,
  `AI_INFERENCE_URL`. Chúng không còn trong `.env.example`/`compose.ai.yaml`;
  `loadAiConfig` từ chối nếu biến cũ còn tồn tại (kể cả chuỗi rỗng/`false`).
  Không thay URL provider bằng URL tùy ý; lấy đúng endpoint cố định trong code.
- Chỉ cho phép hai endpoint cố định; chặn redirect, không hỗ trợ URL tùy ý.
  Trước khi bật AI, áp **deny-by-default outbound** cho cả `api` và
  `ai-index-worker`: chỉ cho phép kết nối nội bộ cần thiết và TCP 443 tới
  `generativelanguage.googleapis.com` (Gemini) **hoặc** `api.cloudflare.com`
  (Cloudflare), qua egress proxy/firewall có kiểm soát DNS và TLS; không mở
  cả hai provider nếu chỉ duyệt một. Với Cloudflare, host dùng chung nhiều API
  nên nếu cần giới hạn đường dẫn `/client/v4/accounts/{id}/ai/v1`, đặt proxy
  kiểm soát path. DNS/IP có thể đổi, không pin IP tĩnh mù quáng. Test âm từ
  **cả API và worker** tới `example.com` phải bị từ chối; kiểm kết nối provider
  đã duyệt qua proxy. Bài thử trên stack riêng đã chặn `example.com` cho
  cả API/worker; **reviewer hạ tầng chưa ký** điều kiện token account và
  firewall môi trường dự kiến triển khai. Host-only Cloudflare đã được
  chấp nhận có điều kiện, không phải chấp nhận path-aware.
- Stack thử dùng `compose.ai-secret.yaml`, mount token ngoài repo vào
  `/run/secrets/ai_api_key` cho API/worker. `AI_API_KEY` trong môi trường
  container để rỗng; không lưu token trong `.env`, lệnh shell lưu history,
  log CI hay PR. Giới hạn quyền host/daemon/CI; **không công bố output
  config/inspect**; có quy trình xoay và thu hồi key.
- Dữ liệu gửi ra gồm chunks tài liệu đã chọn để index, câu hỏi và trích đoạn
  bằng chứng để trả lời/gợi ý; không chỉ metadata. Rà soát phân loại/PII,
  hợp đồng DPA, retention, quota/chi phí, rotation/revoke key và audit **không
  lưu prompt, answer hay key**. Không gửi dữ liệu thật để smoke khi chưa duyệt.
- Đổi model hoặc dimensions cần revision index mới và re-index, không trộn
  vector cũ. Test với mock chỉ xác nhận giao thức; cần kiểm thực tế embedding
  (batch, thứ tự, dimensions), tiếng Việt, citation, cách xử lý từ chối/rate
  limit, isolation theo tenant và không bịa khi không có nguồn.

Các ca TC-AI đã có smoke synthetic, nhưng vẫn cần reviewer đối chiếu ma trận
nghiệm thu và phê duyệt D0–D4; R04/R05 chưa được ký. Không dùng kết quả DB
synthetic/Gateway smoke thay quyết định gửi dữ liệu thật.
