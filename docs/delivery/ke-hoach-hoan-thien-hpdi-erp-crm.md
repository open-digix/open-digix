# Tiến độ và kế hoạch hoàn thiện HPDI cho ERP/CRM

**Ngày đối chiếu:** 2026-12-06. **Trạng thái:** đang triển khai, **chưa nghiệm thu**. Đối chiếu trên workspace hiện tại (các thay đổi HPDI chưa commit), không coi fixture, mock hoặc unit test là bằng chứng runtime đạt SRS. Đặc tả giao diện: [ERP](../product/design/erp-hpdi-thiet-ke-giao-dien.md), [CRM](../product/design/crm-hpdi-thiet-ke-giao-dien.md); tiêu chí SRS: `TC-HPDI-01..03`. Mô hình tham chiếu: `~/vault/01 - Notes/DX-OS 2 - Chương 2 - Mô hình HPDI và Phương pháp đánh giá năng lực số (DTI).md` §2.1–2.3. Không suy ra điểm/% HPDI từ số khối hoặc màn hình.

## 1. Đối chiếu năm giai đoạn

| Giai đoạn | Đã có trong workspace | Còn thiếu để đóng giai đoạn |
| --- | --- | --- |
| **1. Thiết kế** | Hai đặc tả ERP/CRM có IA, vai trò, wireframe H/P/D/I, AI-off, lỗi và mobile (`docs/product/design/*-hpdi-thiet-ke-giao-dien.md`). | Chốt contract *theo dữ liệu thật* cho trạng thái `submitted`/`pending`, stage `new/qualified/proposal/won`, workflow version khác lock version, phạm vi role/row và điều kiện chuyển bước; thống nhất đường dẫn trang theo preset/fixture. |
| **2. Backend** | CRM AI context có phân miền và scope theo tenant/app/quyền; API CRM workflow/history và metrics; ERP requests/stock metrics. | Kiểm tra âm bằng DB và token thật; buộc rào chắn CRM ở server (không theo cờ client); đồng bộ metadata và hành vi advance; thống nhất filter của metrics với list và quyền row; bổ sung thử nghiệm 403/409/422/idempotency. |
| **3. Runtime** | Có `hpdi_overview`, `my_tasks`, `process_guard`, `context_assistant`, metric và 4 nhãn trên chi tiết. | Nối `ApiDataSource.getMetrics` và mock tương ứng; bỏ đếm `limit: 100` như số liệu thật; filter drill-down phải được list tiêu thụ; H/P dùng dữ liệu đầy đủ theo người được giao/quyền, không chỉ 25/50 bản ghi đầu; P dùng điều kiện workflow thực và chặn nút; I không bịa gợi ý/citation và phải có trạng thái hết hạn. |
| **4. Builder/fixtures** | Preset, validator/schema, ví dụ và fixture đã được chỉnh cho trang tổng quan HPDI. | Kiểm thử tạo mới → lưu nháp → validate → preview → publish → mở trên app thật với từng tập feature/role; kiểm tra tương thích các app v1/v2.5 đã xuất bản, đặc biệt hybrid và app chỉ có một feature. |
| **5. Kiểm thử** | `hpdi-erp-crm.spec.tsx`: 6/6; `runtime-ai-context.crm.spec.ts`: 3/3; `app-v2.validator.spec.ts`: 32/32 (chạy tại ngày đối chiếu). | E2E API + web với hai app, hai tenant và nhiều vai trò; desktop 1280/mobile 375 bằng trình duyệt thực, kiểm tra thứ tự DOM/focus và nút P; bằng chứng AI-off, vượt quyền, dữ liệu >100, filter/count khớp, retry. Type-check API còn lỗi (xem bên dưới). |

**Không gắn nhãn “đạt TC-HPDI” cho bất cứ giai đoạn nào** trước khi có log và bằng chứng nghiệm thu theo [kế hoạch nghiệm thu v2.5](ke-hoach-nghiem-thu-v2.5.md).

## 2. Các chặn đã xác minh (ưu tiên theo rủi ro)

1. **P0 — Rào chắn CRM không bắt buộc:** `apps/api/src/crm/crm.input.ts` mặc định `requirePrimaryContact: false`; `crm.repository.ts` chỉ kiểm tra liên hệ khi client gửi `true`. `crm.service.ts` vẫn trả `blockedReasons` nhưng `canAdvance` có thể là `true`. Bỏ cờ client, xác định quy tắc từng chuyển bước tại server, kiểm tra trong transaction trước cập nhật; thử gọi API trực tiếp không gửi cờ.
2. **P0 — Số liệu D chưa đi qua runtime thật:** `apps/api/src/{crm,purchase-requests,inventory}` có metrics, nhưng `apps/web/lib/app-runtime/api-data-source.ts` không triển khai `getMetrics`; `MetricComponent.tsx` rơi về `list(limit: 100)` và gán `updatedAt = now()` dù chỉ đọc trang đầu. Nối action/API metrics có quyền; khi lỗi hiển thị “Không thể tải chỉ số”, không hiển thị con số xấp xỉ như chính xác. Xác định `total` là *toàn bộ* hay *đã lọc*; đồng bộ nhãn, `definition` và `filterQuery`.
3. **P0 — Drill-down chưa chứng minh được lineage:** `MetricComponent.tsx` đẩy `filterQuery` lên URL nhưng `AppRenderer.tsx` chưa chuyển nó vào list; `ApiDataSource.list` chỉ nhận `status`/`materialId`, API list CRM chưa nhận `stageNot`; slug cứng `purchase/stock/pipeline/customers` khác đường dẫn preset `yeu-cau-mua/vat-tu/co-hoi/khach-hang`. Dùng path của trang được publish và filter allowlist chung metrics/list; kiểm count bằng cách đi hết cursor trong đúng quyền.
4. **P1 — H/P hiện là bản xem mẫu:** `MyTasksComponent.tsx` lấy 25 bản ghi đầu rồi lọc client; `ProcessGuardComponent.tsx` đếm 50 bản ghi đầu và in rào chắn tĩnh. Backend request dùng `submitted` trong khi khối H/P tìm `pending`; request chờ duyệt có thể không hiện. Cấp API inbox/summary được lọc theo actor/assignee và quyền trước phân trang, hoặc paginate có giới hạn và nói rõ “mẫu” nếu chưa đủ; không biến mẫu thành tổng số. P lấy `currentStage`, `nextStages`, `blockedReasons`, `workflowVersion` từ server.
5. **P1 — Chi tiết và AI:** `RecordDetailView.tsx` đặt nút advance ở header dù chưa kiểm quyền advance/các `blockedReasons`; gán `lock_version` thành “phiên bản quy trình”; kiểm tra `404 || !record` trước `403` khiến lỗi 403 có thể hiển thị thành “không tìm thấy”. `ContextAssistantCard.tsx` dựng lời gợi ý/citation mẫu trong mock/preview, chỉ đọc citation đầu, không có timeout cho fetch. Tách nhãn “mô phỏng” khỏi bằng chứng thật; AI thiếu nguồn/lỗi/hết hạn phải hiển thị lý do; H/P/D không phụ thuộc request AI.
6. **P1 — Cổng build:** `npx tsc --noEmit` tại `apps/web` qua; `apps/api` hiện lỗi trong `employees.service.spec.ts` (2 chỗ `Date | null` so với `string | null`, có thể là công việc song song) và `app-v2.validator.spec.ts:174` (`featureId` không có trong type loader). Không sửa phần Employees không thuộc phạm vi khi chưa xác định chủ sở hữu; sửa type fixture validator trong nhánh HPDI sau khi kiểm tra ảnh hưởng.

## 3. Thứ tự thực hiện và tiêu chí xong

### Cổng A — Contract và quyền (trước khi mở rộng UI)

- Chốt bảng trạng thái ERP/CRM dựa trên schema và endpoint đang chạy, không dùng tên stage/role chỉ có trong wireframe. Quy định rõ actor nào xem/tác động bản ghi, yêu cầu contact/value trước từng bước, lý do chuyển bước, hành vi tự duyệt, 409 stale state và 422 thiếu điều kiện. `workflowVersion` phải do quy trình xác định, `lockVersion` là phiên bản bản ghi.
- Viết contract metrics `{ value/total, source, definition, updatedAt, filterQuery }` cho *mỗi chỉ số*. Filter do server chấp nhận phải trả đúng tập bản ghi được đếm trong phạm vi tenant/app/role/row; nếu count “chờ tôi duyệt” thì filter phải bao gồm chính actor và trạng thái. Không coi `updatedAt = now()` là dấu thời gian nguồn khi dữ liệu trống.
- **Xong khi:** test API chứng minh giả mạo payload, đổi role/tenant/app, thiếu feature, stale version và gọi lại cùng idempotency key không vượt rào chắn/không tạo trùng; list theo filter có cùng số với count khi đi hết cursor.

### Cổng B — Dữ liệu và UI runtime

- Nối `getMetrics` trong `ApiDataSource` qua action server-side tới endpoint metrics; không fallback sang đếm trang đầu trong runtime thật. Bổ sung inbox/summary và workflow metadata theo quyền để H/P không khẳng định số liệu chưa đầy đủ.
- Chuyển `filterQuery` qua URL vào bảng `TableComponent`/`dataSource.list`, dùng page path từ cấu hình đã publish; lỗi 403 phân biệt với rỗng; nút P chỉ bật khi quyền + metadata server cho phép, server vẫn quyết định cuối. Lịch sử/audit và lineage liên kết đúng bản ghi theo quyền.
- I gửi context app/page/record có kiểm tra scope ở server; không tự duyệt/sửa. Với preview/mock ghi rõ mô phỏng, với runtime không có nguồn không tự tạo citation. AI-off/lỗi/hết hạn không khóa thao tác H/P/D.
- **Xong khi:** ERP và CRM chạy thật từ app xuất bản, count >100 khớp danh sách nguồn, người thiếu quyền không thấy dữ liệu/nút; 403/409/422 và AI-off hiển thị đúng; không cần AI để hoàn tất giao dịch.

### Cổng C — Builder, tương thích và nghiệm thu

- Kiểm thử preset theo feature đã chọn (ERP thiếu kho, CRM thiếu cơ hội, hybrid), quyền từng resource, schema draft/published và vòng đời publish. Giữ runtime đọc được app v1/v2.5 cũ, không tự thêm quyền hoặc nguồn AI cho app đã xuất bản.
- Test component hành vi thực (click, chặn P, lọc/drill-down), test API tích hợp DB cho isolation và concurrency, E2E trên viewport 1280/375 bằng browser; mobile DOM/focus **H → P → D → I** và hành động P không bị cắt. Chạy test, type-check/build của cả hai app trước demo.
- **TC-HPDI-01:** ERP A và CRM B: tổng quan + chi tiết có câu trả lời H/P/D/I theo feature/quyền; thao tác vòng đời mua → duyệt → nhập → tồn và khách hàng → cơ hội → chuyển bước + truy vết nguồn.
- **TC-HPDI-02:** tắt AI và thử nguồn bị thu hồi/timeout trên cả hai app; I báo lý do, tạo/xem/duyệt/chuyển bước/drill-down H/P/D vẫn thực thi, không spinner vô hạn.
- **TC-HPDI-03:** ERP A ↔ CRM A cùng tenant và CRM B tenant khác; hỏi câu có tên bản ghi chéo app; không lộ nội dung/citation/metadata; role hạn chế chỉ thấy record được phép, kể cả sau đổi quyền hoặc app version. Bằng chứng gồm request/response đã che token, log/audit, screenshot, commit/env/role/ngày và kết quả **Đạt/Không đạt/Chưa thử**.

**Quy tắc báo cáo:** chỉ đánh dấu “đã có code” khi thấy implementation, “qua test đơn vị” khi có lệnh và kết quả, “đạt nghiệm thu” khi chạy các ca trên ứng dụng đã xuất bản với bằng chứng. Mọi thay đổi chưa commit ở workspace cần được chủ sở hữu rà soát trước khi tách/ghi commit; không gộp công việc song song ngoài phạm vi.

## 4. Cập nhật sau sửa code (2026-12-06)

- Đã buộc kiểm tra liên hệ CRM ở server trước khi advance, không nhận cờ bỏ qua từ client; `canAdvance` ở chi tiết thống nhất với lý do chặn. Test âm `crm.hpdi.spec.ts`.
- Đã nối `ApiDataSource.getMetrics` qua server action có xác thực; khi API metrics lỗi không giả số từ 100 bản ghi đầu. Chỉ số tổng và drill-down toàn bộ cùng phạm vi (`filterQuery: {}`); các số phụ “chờ duyệt/đang mở/tồn thấp” **chưa có drill-down riêng**. Đường dẫn drill-down lấy từ trang được publish. Không tuyên bố số đếm từ `ProcessGuard` là tổng.
- Trợ lý nhúng dùng `askAction` theo appId thật, có trạng thái AI-off/không nguồn/timeout 15 giây, không tạo citation giả trong mock/preview. UI 403 và nút CRM advance đã được chỉnh.
- Kiểm tra: API build qua, web build qua; API unit **963 passed, 37 skipped**; web unit **633 passed**; suite HTTP e2e có mock **19 passed** khi cung cấp `CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS`, `FILE_URL_SIGNING_KEY` dùng riêng cho test. Đây **không phải** E2E trên app xuất bản/DB thật. API `tsc --noEmit` vẫn còn 2 lỗi type trong `employees.service.spec.ts` (công việc song song); API build không vướng.
- **Chưa nghiệm thu TC-HPDI-01..03:** chưa có trình duyệt được kết nối và bằng chứng DB/API thật với các app/role/tenant demo. Cần thêm kiểm thử màn hình 1280/375, count >100, quyền âm, AI-off và source isolation trên ứng dụng đã xuất bản; H “Việc của tôi” hiện chỉ lấy tối đa 100 bản ghi gần đây nên chưa thay thế inbox phân trang lọc server theo actor; P ở tổng quan là luồng tham khảo, rào chắn thực nằm ở chi tiết và server. Những khoảng trống này không được ghi là “đạt”.
