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
- Chỉ sau khi owner duyệt nhà cung cấp, điều khoản, danh mục dữ liệu được gửi,
  region/retention và quyền truy cập mới đặt `AI_PROVIDER_APPROVED=true`.
  Điền `AI_EMBEDDING_MODEL`, `AI_INFERENCE_MODEL`, `AI_EMBEDDING_DIMENSIONS`
  đúng hợp đồng response; rồi mới bật `AI_ENABLED=true` trên **stack riêng**.
  Cờ duyệt không tự chứng minh pháp lý.
- Chỉ cho phép hai endpoint cố định; chặn redirect, không hỗ trợ URL tùy ý.
  Egress của API **và worker** phải giới hạn DNS/IP theo chính sách mạng tới
  provider được chọn và các dịch vụ cần thiết, không chỉ rely vào code.
  Bài thử cũ cho thấy API container đi được `example.com` HTTP 200.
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
