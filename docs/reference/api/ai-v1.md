# B13b PR1 — hợp đồng API AI (chưa có endpoint chạy thật)

OpenAPI: [ai-v1.openapi.json](ai-v1.openapi.json). DTO TypeScript:
[`ai-api.contract.ts`](../../../apps/api/src/ai/ai-api.contract.ts).
PR1 **không** đăng ký HTTP controller, không tìm kiếm index, không gọi model
và không chứng nhận `TC-AI-01..05` đạt. F09 có thể dựng client/ba trạng thái
từ hợp đồng này nhưng không được coi đường API là đang hoạt động.

| Tác vụ            | Route                                                   | Request                 |
| ----------------- | ------------------------------------------------------- | ----------------------- |
| Hỏi đáp           | `POST /v1/apps/{appId}/ai/ask`                          | `{ "question": "..." }` |
| Đề xuất quy trình | `POST /v1/apps/{appId}/drafts/{version}/ai-suggestions` | Không có body           |

- `appId`/`version` từ path; tenant và membership từ token/tenant context, không
  nhận từ body. `version` là version draft B10, không có `draftId` riêng.
- Citation có `sourceId` + `sourceVersion` + `chunkRef`, vì nguồn B13a còn gồm
  `published_config` (không có `recordId`/`fileId`). Chỉ trả `recordId`/`fileId`
  nếu nguồn tương ứng thực sự có và người hỏi được phép xem metadata đó.
  `title`, owning `appId` cũng chỉ công bố sau khi hậu kiểm quyền. Không bao giờ
  trả `authRevision`, `policyStamp` hay nguồn bị loại.
- Không đủ bằng chứng **hoặc** nguồn tồn tại nhưng không đủ quyền đọc đều trả
  cùng `200 {"status":"no_evidence","citations":[]}`. `answered` chỉ khi có
  câu trả lời và ít nhất một citation hợp lệ; AI tắt/model lỗi/timeout trả
  `200 {"status":"unavailable","citations":[]}`. Các ví dụ nằm trong OpenAPI.
- `401`: chưa xác thực; `403`: không có quyền sử dụng AI trong app hoặc không
  được sửa draft; `404`: app/draft không có trong tenant; `409`: snapshot draft
  xung đột; `422`: câu hỏi rỗng/quá dài (hoặc input không hợp lệ).
  Chữ ký/permission để kiểm AI-use và quyền đọc từng nguồn **chờ
  [#128](https://github.com/open-digix/open-digix/issues/128)**; không coi
  `AppAuthorizationService.requirePermission` là quyền đọc record/file.
- Đề xuất trả manifest draft v2.5 **hoàn chỉnh** theo
  [`digix-app-draft-v2.5.schema.json`](../schema/digix-app-draft-v2.5.schema.json)
  cùng `snapshotChecksum` và `lockVersion` của snapshot B10. Bản triển khai
  phải gắn tenant/app/version từ server và chạy validator B05 trước khi trả;
  model không quyết định các định danh này. API **không ghi draft**; chỉ khi
  người dùng xác nhận, UI mới lưu qua PATCH draft thường với `lockVersion`.
- Nguồn chia sẻ thực sự/revoke giữa request chờ B13c; resolver hiện có
  `DenySharedSourceResolver` chỉ fail-closed. Không bật demo hay ký TC-AI với
  resolver tạm.

**Bàn giao:** Dũng review quyền, citation và điểm nối B13c; Duy Anh xác nhận
F09 dùng được hai route, ba trạng thái, ví dụ và mã lỗi. Chỉ đánh dấu mốc 1 sau
khi OpenAPI merge và có xác nhận của Duy Anh.
