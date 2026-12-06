# B13b PR1 — hợp đồng API AI (chưa có endpoint chạy thật)

OpenAPI: [ai-v1.openapi.json](ai-v1.openapi.json). DTO TypeScript:
[`ai-api.contract.ts`](../../../apps/api/src/ai/ai-api.contract.ts).
PR1 **không** đăng ký HTTP controller, không tìm kiếm index, không gọi model
và không chứng nhận `TC-AI-01..05` đạt. F09 có thể dựng client/ba trạng thái
từ hợp đồng này nhưng không được coi đường API là đang hoạt động.

| Tác vụ            | Route                                                   | Request                 |
| ----------------- | ------------------------------------------------------- | ----------------------- |
| Hỏi đáp           | `POST /v1/apps/{appId}/ai/ask`                          | `{ "question": "..." }` |
| Đề xuất quy trình | `POST /v1/apps/{appId}/drafts/{version}/ai-suggestions` | Body tùy chọn: bản nháp chưa lưu + lock/checksum |

Khi người dùng đang chỉnh Builder, client có thể gửi `definition` hiện tại cùng
`baseLockVersion` và `baseSnapshotChecksum` để AI phân tích lỗi trước khi lưu.
Endpoint chỉ tạo preview/JSON Patch, không ghi bản nháp và không publish. Người
dùng chỉ ghi thay đổi sau khi xem diff và bấm áp dụng qua API draft bình thường.

- `appId`/`version` từ path; tenant và membership từ token/tenant context, không
  nhận từ body. `version` là version draft B10, không có `draftId` riêng.
- `ask` không nhận `applicationVersionId` từ client: server lấy bản
  `application_versions` có `status = published` và `version` lớn nhất trong
  tenant/app đã xác minh, cố định `application_version_id` đó cho toàn request
  (truy xuất, kiểm quyền và hậu kiểm). Không có bản published trả
  `409 VERSION_UNAVAILABLE`; app không tồn tại trong tenant trả `404 NOT_FOUND`.
- Citation có `sourceId` + `sourceVersion` + `chunkRef`, vì nguồn B13a còn gồm
  `published_config` (không có `recordId`/`fileId`). Chỉ trả `recordId`/`fileId`
  nếu nguồn tương ứng thực sự có và người hỏi được phép xem metadata đó.
  `title`, owning `appId` cũng chỉ công bố sau khi hậu kiểm quyền. Không bao giờ
  trả `authRevision`, `policyStamp` hay nguồn bị loại.
- Không đủ bằng chứng **hoặc** nguồn tồn tại nhưng không đủ quyền đọc đều trả
  cùng `200 {"status":"no_evidence","citations":[]}`. `answered` chỉ khi có
  câu trả lời và ít nhất một citation hợp lệ. `answered.segments[]` là ánh xạ
  **duy nhất** giữa từng đoạn `text` và `citationIndexes[]` (chỉ số 1-based
  trong `citations[]`); `answer` phải đúng bằng phép nối các `text` theo thứ
  tự. Mọi chỉ số phải nằm trong mảng citation và mọi đoạn phải có ít nhất một
  nguồn hợp lệ. UI hiển thị từng đoạn và nguồn tương ứng, không tự suy đoán
  theo thứ tự mảng. Nếu thu hồi quyền trong lúc sinh, bỏ **cả đoạn** có nội
  dung dựa trên nguồn bị thu hồi rồi dựng lại answer/index; nếu không chứng
  minh được phần còn lại an toàn, trả `no_evidence` thay vì để lộ câu cũ.
- AI tắt trả `200 {"status":"unavailable","reason":"disabled","retryable":false,"citations":[]}`;
  lỗi/timeout tạm thời trả `200 {"status":"unavailable","reason":"temporarily_unavailable","retryable":true,"citations":[]}`.
  Không trả chi tiết model/adapter. `no_evidence` không có nút “Thử lại”.
- `401 AUTHENTICATION_REQUIRED` (thiếu token) hoặc `INVALID_ACCESS_TOKEN`;
  `403 APP_PERMISSION_REQUIRED` (thiếu `ai.ask`/`app.draft.write`) hoặc
  `APP_ROLE_REQUIRED`; `404 APP_NOT_FOUND` (app/draft không có trong tenant);
  `409 VERSION_UNAVAILABLE` (ask chưa có bản published) hoặc
  `VERSION_CONFLICT` (snapshot draft xung đột); `422 INVALID_INPUT`
  (câu hỏi rỗng sau trim, quá 4000 ký tự hoặc input không hợp lệ). Các mã
  401/403/404 và `VERSION_CONFLICT` bám guard/B10 hiện hành; hai mã AI mới
  `VERSION_UNAVAILABLE`/`INVALID_INPUT` phải được triển khai đúng ở PR2.
  Không đưa metadata nguồn bị từ chối vào thông báo.
- Theo [quyết định #128](https://github.com/open-digix/open-digix/issues/128),
  cả hai route phải gọi `canUseAi({tenantId, applicationId, membershipId})`,
  triển khai bằng `AppAuthorizationService.requirePermission(scope, 'ai.ask')`.
  Tenant/membership lấy từ context đã xác minh; app phải resolve thuộc tenant;
  không tin tenant, app hay role do client cung cấp làm bằng chứng quyền.
  `ai.sources.manage` chỉ cấp quyền quản lý/index nguồn, **không** thay `ai.ask`.
  Phải bổ sung `ai.ask` vào permission/catalog contract trước production.
- Trước khi đưa từng chunk vào prompt, kiểm quyền đọc hiện hành trong PostgreSQL
  bằng `canReadRecord({tenantId, applicationId, applicationVersionId,
membershipId, recordId})`, `canReadFile({tenantId, applicationId,
applicationVersionId, membershipId, fileId})` hoặc
  `canReadPublishedConfig({tenantId, applicationId, applicationVersionId,
membershipId})` theo loại nguồn. Mỗi hàm trả `Promise<AppAuthorizationResult>`.
  Owner-app theo policy đọc hiện hành; chính sách ban đầu B03a chỉ cho requester,
  không tự cấp cho assignee/manager. B03/B03a sở hữu contract chung, domain
  record/file sở hữu predicate; B13b gọi adapter, không tự viết SQL ACL.
  `ai.ask`, app role và JWT claim không suy ra quyền đọc nguồn.
- Với nguồn chia sẻ, B13c cung cấp
  `resolve(scope, requestedSourceIds): Promise<ResolvedSharedSource[]>`
  **trước prompt** và
  `recheck(scope, references): Promise<ResolvedSharedSource[]>`
  **ngay trước response**. Kiểm role, source revision, grant/share revision
  và `auth_revision` hiện hành; JWT còn hạn không giữ quyền đã thu hồi.
  Trước khi trả, kiểm lại quyền đọc owner-app theo từng citation, đối chiếu
  citation với chunk đã cấp vào prompt và loại nguồn/citation bị thu hồi; không
  trả lời chứa nội dung từ nguồn bị loại. Nếu không còn citation hợp lệ,
  trả `no_evidence` không lộ metadata. Không đổi query owner-app thành
  “cùng tenant thì được đọc”.
- Đề xuất trả manifest draft v2.5 **hoàn chỉnh** theo
  [`digix-app-draft-v2.5.schema.json`](../schema/digix-app-draft-v2.5.schema.json)
  cùng `snapshotChecksum` và `lockVersion` của snapshot B10. Bản triển khai
  phải gắn tenant/app/version từ server và chạy validator B05 trước khi trả;
  model không quyết định các định danh này. API **không ghi draft**; chỉ khi
  người dùng xác nhận, UI mới lưu qua PATCH draft thường với `lockVersion`.
  `suggested` bắt buộc có ít nhất một citation hợp lệ (`minItems: 1`); hết
  citation sau hậu kiểm thì trả `no_evidence`, không trả đề xuất. Giá trị
  `snapshotChecksum` là SHA-256 đúng 64 ký tự hex thường (`^[0-9a-f]{64}$`).
- Nguồn chia sẻ thực sự/revoke giữa request chờ B12/B13c; resolver hiện có
  `DenySharedSourceResolver` chỉ fail-closed. Không bật demo hay ký TC-AI với
  resolver tạm. Contract `recheck` trả danh sách nguồn còn hợp lệ theo #128;
  B13c phải triển khai kiểm quyền thật trước khi nối sharing.

## Quản lý nguồn AI trong Builder

Chính sách gửi dữ liệu AI là chính sách cấp tenant. `tenant_admin` được xem và
cập nhật policy sau khi API xác nhận `appId` thuộc tenant hiện tại; không cần
gán thêm quyền app `ai.egress.manage`. Quyền này không cấp quyền đọc dữ liệu
nghiệp vụ và không thay thế `ai.ask`, `ai.runtime_data.read` hoặc
`ai.runtime_data.read_all`.

`GET /v1/apps/{appId}/ai/sources` trả danh sách nguồn AI phù hợp với người dùng.
Người có `ai.sources.manage` nhận danh sách quản trị đầy đủ; người chỉ có `ai.ask`
nhận các nguồn còn active, đã qua policy, khớp reader role và còn quyền đọc.
Endpoint tự lấy tenant từ context, không tin `tenantId` do client gửi. Response có `sourceId`, `kind`, `version`,
`applicationVersionId`, trạng thái nguồn, revision quyền, các role được đọc và
trạng thái generation/index job mới nhất. UI dùng dữ liệu này để khôi phục danh
sách nguồn sau khi tải lại trang; `sessionStorage` chỉ còn là fallback hiển thị.

### Nguồn riêng cho AI Builder

AI Builder không phụ thuộc vào nguồn `published_config` đã index. Khi gọi endpoint
gợi ý, API luôn cung cấp bản nháp hiện tại và catalog Builder do server quản lý.
Người có `app.draft.write` có thể quản lý thêm tài liệu quy trình `.txt` ở cấp
application; quyền `ai.ask` chỉ dành cho Trợ lý AI runtime và không bắt buộc cho
Builder AI.

```text
GET    /v1/apps/{appId}/builder-ai/sources
POST   /v1/apps/{appId}/builder-ai/files
POST   /v1/apps/{appId}/builder-ai/sources        { fileId }
DELETE /v1/apps/{appId}/builder-ai/sources/{sourceId}
```

Tệp được lưu qua Storage/SeaweedFS, phải là `text/plain`, được quét sạch trước
khi đưa vào evidence và được kiểm tra theo policy egress cấp tenant. Nguồn tệp
không gắn với `application_version_id`, nên vẫn dùng được khi tạo draft/version
mới. Builder AI chỉ trả suggestion có citation và không tự ghi draft hoặc publish.

## Quyết định phối hợp F09 trước khi ký mốc 1

1. **Cột “Nguồn đang dùng”:** Có thể hiển thị khi Web chạy chế độ API sau khi
   gọi `GET /v1/apps/{appId}/ai/sources`; endpoint đã kiểm quyền tương ứng.
   Citation của câu trả lời vẫn hiển thị theo quyền hiện hành.
2. **Citation theo từng ý:** Dùng `segments[{text,citationIndexes[]}]`, chỉ số
   1-based, không dùng marker `[n]` trong câu hoặc `items[].citeNum` của mock.
   F09 đọc `segments` để gắn số nguồn vào đúng đoạn; `answer` giữ để tương
   thích nhưng phải bằng phép nối `segments[].text`.
3. **Lý do `unavailable`:** Chỉ công bố `disabled`/`temporarily_unavailable`
   cùng `retryable: false`/`true` tương ứng; không công bố `model_error`,
   `timeout` hay thông tin nội bộ. F09 ẩn nút thử lại khi `disabled`.

Ba quyết định đã được biểu diễn trong DTO/OpenAPI; vẫn cần Duy Anh xác nhận
chúng dùng được cho F09 trước khi ký mốc 1. Không coi dữ liệu mock hay route
danh sách nguồn trong Web là API đã triển khai.

**Bàn giao:** Dũng review quyền, citation và điểm nối B13c; Duy Anh xác nhận
F09 dùng được hai route, ba trạng thái, ví dụ và mã lỗi. Chỉ đánh dấu mốc 1 sau
khi OpenAPI merge và có xác nhận của Duy Anh.
