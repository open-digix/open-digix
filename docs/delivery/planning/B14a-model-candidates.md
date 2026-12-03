# B14a — đề xuất AI dùng API bên thứ ba (03/12/2026)

**Thay hướng triển khai:** không chạy llama.cpp hoặc tải weights nội bộ. Adapter
gọi trực tiếp Gemini API hoặc Cloudflare Workers AI qua HTTPS, dùng Bearer API
key/token từ secret của môi trường. Đây là phương án kỹ thuật, **chưa** được
phê duyệt chuyển dữ liệu tenant cho nhà cung cấp; giữ `AI_ENABLED=false` và
`AI_PROVIDER_APPROVED=false` cho đến khi có quyết định. Gateway smoke
[03/12](https://github.com/open-digix/open-digix/pull/169) không thử dịch vụ AI bên thứ ba.

| Nhà cung cấp | Endpoint cố định trong code | Model cần chọn | Điều kiện |
| --- | --- | --- | --- |
| [Gemini](https://ai.google.dev/gemini-api/docs/openai) | `https://generativelanguage.googleapis.com/v1beta/openai` | embedding: `gemini-embedding-001` hoặc phiên bản được duyệt; chat: model Gemini được duyệt | Xác nhận dimensions thực tế và khả năng batch qua endpoint OpenAI-compatible; xác nhận điều khoản xử lý/lưu dữ liệu theo tài khoản/tier sử dụng. |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/) | `https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1` | chọn **cặp** model embedding/chat hỗ trợ tiếng Việt; không lấy ví dụ model tiếng Anh trong tài liệu làm mặc định | Kiểm model cụ thể, dimensions, batch, chính sách dữ liệu, khu vực xử lý và quota. |

## Cấu hình triển khai

- Chọn `AI_PROVIDER=gemini` hoặc `cloudflare`; đặt `AI_API_KEY` bằng secret
  được cấp qua môi trường triển khai, **không** ghi vào Git/Compose/evidence.
  Cloudflare cần thêm `AI_CLOUDFLARE_ACCOUNT_ID` (32 ký tự hex).
- `AI_PROVIDER_APPROVED=true` **chỉ áp dụng cho một bộ cấu hình đã được owner
  duyệt**: `AI_PROVIDER`, `AI_CLOUDFLARE_ACCOUNT_ID` (nếu dùng Cloudflare),
  `AI_EMBEDDING_MODEL`, `AI_INFERENCE_MODEL` và
  `AI_EMBEDDING_DIMENSIONS`. Biên bản/ticket duyệt phải ghi **giá trị cụ thể**
  của từng trường, tài khoản/tier, danh mục dữ liệu tenant được gửi, mục đích
  sử dụng, điều khoản xử lý, region/retention, owner và ngày duyệt; không ghi
  key. Hiện chưa có bộ nào được duyệt. Thay provider, account, model hoặc
  dimensions phải duyệt lại, đặt cờ về `false` trước khi đổi và rebuild index
  khi đổi embedding. Cờ trong code là **gate vận hành**, không tự đối chiếu
  với ticket/pháp chế; người triển khai chịu trách nhiệm kiểm đúng bộ đã duyệt.
  Chỉ sau đó mới bật `AI_ENABLED=true` trên **stack riêng**.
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
  đã duyệt qua proxy. Bài thử cũ cho thấy API container đi được `example.com`
  HTTP 200; **chưa** có bằng chứng network policy đạt.
- `compose.ai.yaml` truyền `AI_API_KEY` vào **cả** API và worker qua cùng
  environment anchor; ở môi trường triển khai, secret manager/CI cấp biến
  môi trường cho tiến trình Compose lúc deploy, không đặt key trong file
  `.env`, lệnh shell lưu history, log CI hay PR. Compose interpolation có thể
  in key khi chạy `docker compose config`; Docker daemon/`inspect` cũng có
  thể đọc environment container. Hạn chế quyền truy cập host/daemon/CI,
  **không công bố output config/inspect**, xoay và thu hồi key khi lộ; nếu
  chính sách không cho phép secret dạng environment, cần bổ sung cơ chế
  secret-file/orchestrator trước khi bật AI.
- Dữ liệu gửi ra gồm chunks tài liệu đã chọn để index, câu hỏi và trích đoạn
  bằng chứng để trả lời/gợi ý; không chỉ metadata. Rà soát phân loại/PII,
  hợp đồng DPA, retention, quota/chi phí, rotation/revoke key và audit **không
  lưu prompt, answer hay key**. Không gửi dữ liệu thật để smoke khi chưa duyệt.
- Đổi model hoặc dimensions cần revision index mới và re-index, không trộn
  vector cũ. Test với mock chỉ xác nhận giao thức; cần kiểm thực tế embedding
  (batch, thứ tự, dimensions), tiếng Việt, citation, cách xử lý từ chối/rate
  limit, isolation theo tenant và không bịa khi không có nguồn.

`TC-AI-01..05` và R04/R05 tiếp tục **Chưa thử/Bị chặn** đến khi đủ phê duyệt
và bằng chứng E2E. Không dùng kết quả DB synthetic/Gateway smoke thay thế.
