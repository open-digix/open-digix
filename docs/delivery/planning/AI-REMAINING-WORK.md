# Tổng hợp phần còn lại của AI và hướng triển khai

## 1. Phạm vi tài liệu

Tài liệu này tổng hợp các điểm còn lại sau khi hoàn thiện luồng hỏi đáp AI, nguồn, citation, lịch sử hội thoại, popup và phân quyền.

Mục tiêu là giữ đúng kiến trúc open-core của DigiX:

```text
Web → API Gateway → API kiểm tra quyền → dữ liệu/adapter → AI provider
```

AI không được kết nối trực tiếp từ trình duyệt hoặc provider vào PostgreSQL. Mọi dữ liệu đưa vào AI phải đi qua API, có tenant scope, application scope, permission và audit phù hợp.

## 2. Trạng thái hiện tại

### Đã xử lý

- Web gọi API AI thật qua Gateway.
- API kiểm tra tenant, app, membership, role và `ai.ask`.
- Nguồn file/published config chỉ được đọc khi được chọn, còn hiệu lực, đã index và người dùng còn quyền đọc.
- Runtime AI có adapter riêng cho vật tư, tồn kho, yêu cầu mua hàng và phiếu nhập.
- Runtime AI có thêm adapter Builder cho `business_records`: đọc theo tenant/app, giữ được dữ liệu từ các version đã publish/retired, giới hạn 25 bản ghi và không tự khám phá bảng.
- Dữ liệu Builder chỉ được đưa vào prompt khi câu hỏi có ý định hỏi dữ liệu và role có `ai.runtime_data.read`; adapter lọc key nhạy cảm trước khi gửi đi.
- Quyền `ai.runtime_data.read` đã có nhãn trong Builder và được thêm vào layout mặc định cùng `ai.ask`.
- AI recheck quyền và nguồn sau inference trước khi trả answer/citation.
- Lịch sử hội thoại được lưu theo tenant, application và membership.
- AI tùy biến hiện có endpoint gợi ý workflow; suggestion được validate và không tự publish.
- Web server mặc định gọi APISIX Gateway; cấu hình trỏ trực tiếp vào API container bị từ chối.
- Có thể chạy AI Cloudflare bằng `compose.ai.yaml` và secret file riêng ngoài repository.
- Có policy egress theo tenant: bật/tắt AI, provider và allowlist runtime/config/file; mặc định fail-closed nếu tenant chưa cấu hình.
- Có migration `0015_application_data_scope`: tạo ownership scope theo tenant/app, backfill, trigger tương thích writer cũ, foreign key và kiểm tra row bị thiếu scope.
- Runtime ERP và Builder đọc theo tenant/app, không lọc mất bản ghi cũ chỉ vì `application_version_id`; vẫn giữ cột version để tương thích và rollback.
- Runtime có row-level mặc định theo membership; `ai.runtime_data.read_all` là quyền riêng để đọc toàn bộ bản ghi trong app.
- Builder có field allowlist từ schema, lọc key nhạy cảm, giới hạn dòng/field/evidence và không nhận SQL tùy ý.
- AI Builder nhận catalog server-owned, trả suggestion đã validate cùng JSON Patch, preview/diff, apply-to-draft bằng lock/checksum; không tự publish và không sửa dữ liệu thật.
- Sidebar phân biệt runtime live snapshot với file/published config; UI policy egress chỉ hiện cho người có quyền quản trị.

### Chưa hoàn thiện

- Cần chạy migration/backfill trên database production theo runbook và lưu backup/đối soát thực tế; không nên tự động xóa các khóa version cũ.
- Cần bổ sung smoke test provider thật theo từng tenant sau khi cấp policy, không dùng secret trong test hoặc log.
- Các module catalog mới phải đăng ký metadata/permission/schema trước khi runtime adapter đọc; AI không được tự khám phá bảng PostgreSQL.

## 3. Dữ liệu nghiệp vụ và vòng đời application version

### Ý nghĩa vấn đề

Hiện vật tư, tồn kho, yêu cầu mua hàng và phiếu nhập có `application_version_id`. Khi tạo version mới, Builder copy cấu hình `definition`, nhưng không copy các bản ghi nghiệp vụ.

Ví dụ:

```text
Version 4: vật tư VT-001 thuộc version 4
Version 5: cấu hình được copy, nhưng VT-001 vẫn thuộc version 4
AI version 5: không đọc thấy VT-001
```

Dữ liệu cũ thường không bị xóa, nhưng có thể bị ẩn khỏi runtime của version mới. Đây là vấn đề vòng đời dữ liệu, không phải lỗi permission và cũng không phải vi phạm open-core.

### Kiến trúc nên chốt

Tách rõ hai loại dữ liệu:

| Loại | Phạm vi sở hữu | Thay đổi theo version? |
| --- | --- | --- |
| Cấu hình page, component, role, permission, workflow | `application_version_id` | Có |
| Vật tư, tồn kho, yêu cầu mua, phiếu nhập, hồ sơ | `application_id` + `tenant_id` | Không |

Version chỉ quyết định feature nào được bật, giao diện nào được hiển thị và policy nào có hiệu lực. Dữ liệu nghiệp vụ tiếp tục tồn tại xuyên suốt các version của cùng application.

### Cách triển khai an toàn

1. Tạo migration bổ sung khóa sở hữu theo `tenant_id + application_id`.
2. Backfill dữ liệu cũ từ version hiện tại sang phạm vi application.
3. Chạy đối soát số lượng, SKU, foreign key và lịch sử giao dịch.
4. Chuyển repository nghiệp vụ sang đọc/ghi theo application scope.
5. Chuyển runtime AI sang cùng scope.
6. Giữ compatibility view hoặc cột cũ trong một giai đoạn chuyển tiếp.
7. Chỉ xóa cột version sau khi đã kiểm thử backup/restore và rollback.

Không nên sửa trực tiếp bằng một migration ngắn vì có thể làm mất liên kết giữa material, receipt line và purchase request line.

### Điều kiện nghiệm thu

- Tạo version mới không làm mất hoặc ẩn vật tư cũ.
- Tồn kho và lịch sử phiếu nhập vẫn giữ nguyên sau publish.
- AI version mới đọc được dữ liệu nghiệp vụ hợp lệ của app.
- Dữ liệu tenant khác và application khác không thể truy cập chéo.
- Có backup, backfill report và rollback procedure.

## 4. Runtime data và quản trị nguồn AI

### Chính sách đề xuất

Runtime data nên là **nguồn động**, khác với file hoặc published config:

- Không cần index tĩnh vì dữ liệu thay đổi liên tục.
- Không cần quản trị viên chọn từng dòng vật tư làm source.
- Chỉ đọc khi feature đã bật và người dùng có permission tương ứng.
- Truy vấn qua adapter cố định, giới hạn số dòng và field trả về.
- Citation phải ghi rõ `runtime_data`, domain và version snapshot.

Luồng này phù hợp với các câu hỏi như tồn kho hiện tại hoặc yêu cầu mua gần đây. Nếu muốn bắt buộc quản trị viên chọn runtime source, cần tạo thêm source registry cho từng domain; không nên cho AI tự suy luận tên bảng.

### Việc cần làm tiếp

- Hiển thị trong sidebar nhóm `Dữ liệu nghiệp vụ động`.
- Hiển thị feature, permission và trạng thái `live snapshot` thay vì trạng thái index.
- Phân biệt rõ:
  - `runtime_data`: đọc live qua adapter.
  - `published_config`: đọc snapshot đã publish/index.
  - `file`: đọc file được chọn và scan sạch.
- Thêm test khi feature bị tắt, permission bị thu hồi và version thay đổi trong lúc inference.

Generic Builder Data Adapter đã hoàn thiện ở phạm vi storage hiện tại:

- Đọc metadata từ published definition và catalog đã pin: feature, resource, component binding và permission đọc.
- Suy ra danh sách field an toàn từ `business_records.data`, loại bỏ key nhạy cảm trước khi đưa vào evidence.
- Query xuyên các version `published`/`retired` của cùng tenant và application, không phụ thuộc version hiện tại của cấu hình.
- Hỗ trợ danh sách bản ghi, lọc trạng thái, đếm chính xác và tổng trường số `quantity`/`amount` với giới hạn truy vấn.
- Không cần viết adapter riêng cho từng feature catalog; mọi dữ liệu Builder dùng chung contract `business_records`.
- Trả citation `runtime_data` và recheck `ai.runtime_data.read` trước khi trả lời.

Ranh giới vẫn giữ nguyên: adapter không được tự dò hoặc cấp quyền đọc tùy ý bảng PostgreSQL. Catalog mới muốn có bảng nghiệp vụ riêng vẫn phải đăng ký contract, permission và adapter/domain tương ứng; đó là chủ ý để giữ open-core và tenant isolation.

## 5. Cloudflare egress theo tenant

### Ý nghĩa vấn đề

`AI_PROVIDER_APPROVED=true` hiện là approval cấp hệ thống. Nó chưa trả lời được:

- Tenant nào cho phép gửi dữ liệu ra provider.
- Domain dữ liệu nào được phép gửi.
- Có được gửi file nội bộ hay chỉ cấu hình/policy.
- Tenant có yêu cầu không lưu dữ liệu ngoài hệ thống hay không.

Đây là vấn đề privacy/governance, không phải vi phạm open-core nếu request vẫn đi qua API và có permission.

### Giải pháp đề xuất

Tạo policy cấp tenant, ví dụ:

```text
tenant_ai_policies
- tenant_id
- enabled
- provider
- allow_runtime_data
- allow_files
- allow_published_config
- updated_by_membership_id
- updated_at
```

Trước khi gọi embedding hoặc chat provider, API phải:

1. Kiểm tra tenant đã bật AI.
2. Kiểm tra domain evidence có nằm trong allowlist.
3. Loại bỏ secret, token, prompt audit và dữ liệu ngoài scope.
4. Ghi audit policy decision nhưng không ghi nội dung prompt/answer.
5. Trả lỗi rõ ràng nếu tenant chưa cho phép egress.

### UI cần có

- Trang quản trị tenant bật/tắt AI.
- Hiển thị provider đang dùng.
- Hiển thị loại dữ liệu có thể gửi.
- Cảnh báo trước khi bật provider bên thứ ba.
- Hiển thị trạng thái `AI chưa được tenant cho phép` khác với `no_evidence`.

## 6. AI tùy biến Builder

### Trạng thái hiện tại

Endpoint hiện có:

```text
POST /v1/apps/:appId/drafts/:version/ai-suggestions
```

Luồng hiện chỉ yêu cầu `app.draft.write` cùng scope tenant/application hợp lệ; không yêu cầu `ai.ask` vì đây là quyền riêng của Trợ lý AI runtime. Builder AI luôn đọc bản nháp hiện tại và catalog server-owned, đồng thời có thể đọc thêm tệp quy trình đã chọn ở cấp application. Tệp bổ sung được lưu qua Storage/SeaweedFS, chỉ đọc khi đã quét sạch và được kiểm tra policy egress `file`. API trả suggestion kèm citation để người dùng xem; AI không tự ghi draft và không tự publish.

### Nguồn mặc định và nguồn bổ sung

- `builder_draft`: bản nháp hiện tại của version đang chỉnh sửa.
- `builder_catalog`: catalog Builder do server quản lý, gồm feature, resource, component và permission hợp lệ.
- `builder_file`: tài liệu `.txt` tùy chọn, gắn với `tenant_id + application_id`, không gắn với `application_version_id`.

Nguồn bổ sung được quản lý qua `app.draft.write`:

```text
GET    /v1/apps/{appId}/builder-ai/sources
POST   /v1/apps/{appId}/builder-ai/files
POST   /v1/apps/{appId}/builder-ai/sources        { fileId }
DELETE /v1/apps/{appId}/builder-ai/sources/{id}
```

Ứng dụng chưa publish vẫn có thể dùng Builder AI nếu tenant đã bật provider/egress policy và bản nháp hợp lệ. Nguồn `published_config` của Trợ lý AI runtime vẫn là luồng riêng, không được dùng để quyết định sự tồn tại của nguồn mặc định Builder AI.

### Phạm vi MVP nên làm

AI được đề xuất:

- Page và menu.
- Field trên schema đã được Builder hỗ trợ.
- Component và bố cục.
- Nhãn, mô tả và hướng dẫn sử dụng.
- Role/permission từ catalog đã đăng ký.
- Workflow sử dụng trigger/action đã có.

Chưa cho AI:

- Tạo bảng tùy ý.
- Sinh mã chạy tùy ý.
- Cấp quyền vượt role hiện tại.
- Sửa dữ liệu nghiệp vụ thật.
- Sửa published version trực tiếp.
- Tự publish hoặc tự duyệt workflow.

### Luồng an toàn

```text
Người dùng mô tả nhu cầu
        ↓
API lấy draft + catalog + policy được phép
        ↓
AI trả JSON patch có citation
        ↓
Backend validate schema/dependency/permission
        ↓
UI hiển thị preview và diff
        ↓
Người dùng xác nhận
        ↓
API ghi vào draft bằng lock/checksum
        ↓
Builder validate và publish như luồng bình thường
```

Suggestion phải được kiểm tra `tenantId`, `appId`, `version`, checksum và lock version. Nếu draft đổi trong lúc AI xử lý, phải trả conflict và yêu cầu tạo suggestion lại.

## 7. Phân quyền và open-core

### Ranh giới phải giữ

- Browser không có database credential.
- Web chỉ gọi API qua Gateway.
- API là nơi kiểm tra tenant, app, membership, role và permission.
- Runtime adapter chỉ truy vấn bảng đã đăng ký.
- AI provider chỉ nhận evidence đã được API lọc.
- Worker chỉ xử lý source đã chọn và có trạng thái hợp lệ.
- Published version không bị sửa ngầm.

Việc API nội bộ dùng `Pool` để đọc dữ liệu không phải vi phạm open-core. Vi phạm chỉ xảy ra nếu AI provider hoặc browser được cấp quyền truy cập DB trực tiếp, hoặc nếu một app tự dựng đường truy cập bỏ qua Gateway/API kiểm tra quyền.

## 8. Thứ tự triển khai đề xuất

Các giai đoạn dưới đây là trạng thái thực thi của nhánh `feat/ai-remaining-work`, không chỉ là kế hoạch:

### Giai đoạn 1 — an toàn và policy — đã thực hiện

- Hoàn thiện tenant AI egress policy và enforcement trước embedding/chat.
- Hiển thị runtime source, trạng thái live snapshot và policy trên UI.
- Có test egress denied, feature denied, permission revoked và recheck sau inference.
- Chỉ các evidence được allowlist mới được gửi provider.

### Giai đoạn 2 — vòng đời dữ liệu — đã thực hiện theo compatibility window

- Migration `0015_application_data_scope` tạo scope theo tenant/app, backfill và fail-closed khi thiếu scope.
- Trigger giữ writer cũ hoạt động; khóa version chưa bị xóa để rollback/restore.
- Runtime adapter đã chuyển sang đọc theo app scope, giữ dữ liệu cũ qua version mới.
- Runbook backup, đối soát và rollback nằm ở `AI-DATA-SCOPE-ROLLBACK.md`.

### Giai đoạn 3 — AI tùy biến — đã thực hiện MVP đầy đủ

- Catalog server-owned được đưa vào context: feature, resource, action, permission, dependency và component.
- API trả suggestion v2.5 đã validate cùng JSON Patch; UI có preview/diff/citation.
- Apply dùng draft API với lock/checksum và conflict; publish vẫn là thao tác riêng.
- Không có đường để AI tự publish hoặc ghi dữ liệu nghiệp vụ thật.

### Giai đoạn 4 — nghiệm thu end-to-end

- Hai tenant không đọc chéo dữ liệu.
- Hai app trong cùng tenant không đọc chéo dữ liệu.
- Version mới vẫn đọc đúng dữ liệu nghiệp vụ.
- Tenant tắt egress thì AI không gọi Cloudflare.
- Người không có permission không thấy source/runtime evidence.
- AI suggestion không thể tự publish hoặc ghi dữ liệu thật.

Các lệnh kiểm tra tối thiểu:

```text
apps/api: npm test -- --runInBand
apps/api: npm run lint -- --no-fix
apps/api: npx tsc --noEmit -p tsconfig.json
apps/web: npm test -- --run
apps/web: npm run type-check
apps/web: npm run lint -- --no-fix
apps/web: npm run check:css
```

Trước khi merge production cần chạy thêm smoke test với hai tenant, hai app trong cùng tenant, publish version mới và tenant tắt egress. Kết quả phải kiểm tra qua Gateway, không gọi API container trực tiếp từ browser.

## 9. Kết luận

Hướng đúng không phải là cho AI quyền đọc toàn bộ database. Hướng đúng là mở rộng các adapter và policy có kiểm soát:

```text
feature + permission + tenant/app scope + adapter + audit + provider policy
```

Phần code còn lại sau nhánh này chủ yếu là vận hành migration/backfill trên dữ liệu thật và smoke test provider theo tenant. Không xóa khóa version cũ hoặc mở quyền đọc toàn database chỉ để rút ngắn việc triển khai.
