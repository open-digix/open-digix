# Không gian Nhân sự — luồng vận hành và kiểm chứng

**Phạm vi triển khai UI:** các feature `hr.employees`, `hr.attendance`, `hr.payroll` trong **cùng một app đã xuất bản**. UI gộp đường vào, không gộp dữ liệu hoặc quyền của ba feature. Kết nối giữa **các app độc lập** vẫn theo thiết kế đề xuất tại [luồng Employee → Chấm công → Tiền lương](luong-du-lieu-employee-cham-cong-tien-luong-hpdi.md), không được coi là đã triển khai chỉ vì có menu chung.

| Người dùng / công việc | Màn chính | Nguồn và chốt chặn |
| --- | --- | --- |
| Nhân viên — xem/chấm công, gửi đơn | `/app/:id/cham-cong/events`, `/requests` | `attendance/me/employee`, events/requests; API tự xác minh định danh, không lấy employee ID từ biểu mẫu. |
| Người phụ trách — ca/phân ca | `/app/:id/cham-cong/shifts`, `/assignments` | API shifts, assignments và danh sách nhân viên có quyền; không suy ra quyền quản lý chỉ từ vai trò tenant. |
| Người duyệt — đơn chờ xử lý | Tổng quan Nhân sự → `/cham-cong/approvals` | `attendance/requests/inbox`; không tải cả danh sách công/đơn nếu chỉ có quyền duyệt; API quyết định lại quyền và lock version. |
| HR — đối soát/xác nhận kỳ công | `/app/:id/cham-cong/periods?period=:id` | Review đối chiếu phân ca ↔ sự kiện ↔ đơn được duyệt; còn ngoại lệ thì khóa xác nhận; phiên đối soát mới không sửa bản chốt cũ. |
| Người lập lương — nạp/tính nháp | Tổng quan Nhân sự → `/app/:id/tien-luong?tab=periods&period=:id` | Quyền `periods.read`, `inputs.import`, `runs.compute`; không biến thiếu nguồn thành 0. |
| Người duyệt lương — rà soát lần tính | `/app/:id/tien-luong?tab=run_detail&period=:id&run=:id` | Quyền `runs.read` và duyệt riêng; không cần `periods.read` nếu có liên kết/mã lần tính. UI không cho đọc lần tính dưới kỳ không khớp, API ngăn tự duyệt/duyệt lại. |
| Nhân viên — phiếu của mình | `/app/:id/tien-luong?tab=my_payslips` | `payslips/me`; không cần quyền xem kỳ lương hoặc bảng lương của người khác. |

## Điều hướng và tương thích

- `/app/:id/nhan-su/tong-quan` chỉ tải tổng hợp theo quyền hiện hành: số đơn đang chờ, kỳ công đã có phiên xác nhận, kỳ lương đã chọn, số lô đầu vào và lần tính mới nhất. Không chứa số tiền hoặc tên người khác. Trạng thái nguồn là **đã nạp**, không suy diễn đã đối soát đầy đủ.
- Trang Chấm công dạng `?view=...` cũ chuyển tới `/cham-cong/:view`; các trang resource Chấm công/Payroll đã xuất bản được chuyển tới màn chuyên dụng. Không sửa định nghĩa của phiên bản đã xuất bản.
- Người chỉ có quyền nghiệp vụ (xem phiếu/lần tính, duyệt đơn hoặc đọc kỳ công) có thể không có trang runtime chung: khi mở app từ danh mục, chỉ sau khi API Payroll hoặc Chấm công xác nhận quyền mới chuyển vào tổng quan; nếu bị từ chối, giữ màn không tìm thấy/không có quyền.
- Builder vẫn tạo các trang resource cho hợp đồng phiên bản đã xuất bản (validator yêu cầu tối thiểu một trang); runtime ẩn các trang trùng **chỉ khi có màn chuyên dụng tương ứng**. Menu theo feature và quyền, không tự mở dữ liệu vì nhìn thấy URL.
- Kỳ công và kỳ/lần tính lương có URL mở lại được; nút quay về tổng quan giữ người dùng trong app hiện tại. Đổi app/tenant làm remount màn nghiệp vụ; API vẫn kiểm tra tenant/app cho mọi request.
- Màn Chấm công gồm các module giao diện chuyên trách `AttendanceShifts`, `AttendanceEvents`, `AttendanceApprovals`, `AttendancePeriods`; `AttendanceWorkspace` tải theo app/kỳ, giữ trạng thái đọc riêng cho từng nguồn và điều phối màn. Khi toàn bộ nguồn lỗi, các màn dữ liệu được gỡ; khi riêng một nguồn mất quyền, dữ liệu của nguồn đó bị xóa và màn liên quan remount/báo không có quyền thay vì báo danh sách rỗng.

## Ranh giới sản phẩm

Payroll hiện là **bản tính demo**, chưa gồm thuế, bảo hiểm hay chi trả; không có màn/nút tuyên bố “đã chi”. Không tự chuyển toàn bộ hồ sơ hoặc dữ liệu công giữa hai app. Đồng bộ đầu vào hiện có chỉ chạy theo quyền, nguồn và điều kiện phía API. UI gợi mở “kiểm tra đầu vào” sau xác nhận công, **không** tự nạp, tính hoặc duyệt.

**Kiểm chứng:** test điều hướng/role và URL, dữ liệu sau thu hồi quyền, nguồn kỳ công, payroll 403 và link giả mạo kỳ–lần tính, tổng quan cho người chỉ có quyền xem phiếu. Hai test luồng trong `apps/web/lib/attendance/attendance.integration.spec.tsx` và `apps/web/lib/payroll/payroll-workflow.integration.spec.tsx` chạy **UI → server actions → HTTP giả lập có tenant/token/quyền** cho nhân viên, người duyệt công, HR, người lập/duyệt lương; đây là kiểm thử tích hợp đầu-cuối *trong web*, không thay kiểm thử browser với API thật trên deployment. Chạy `npm run type-check`, `npm run lint`, `npm run build`, `npm test` trong `apps/web`.

## Đối chiếu ma trận vai trò

| Hàng | Đường vào và quyền API | Bằng chứng kiểm thử trong Web |
| --- | --- | --- |
| Nhân viên chấm công/gửi đơn | `/cham-cong/events`, `/requests`; `events.record_self`, `requests.create_self` và endpoint `me/employee` tự xác minh định danh | `attendance.integration.spec.tsx` kiểm tra nguồn employee, token/tenant, idempotency, hành động chấm công; `AttendanceWorkspace.spec.tsx` kiểm tra biểu mẫu và dữ liệu sau thu hồi quyền. |
| Phụ trách ca/phân ca | `/cham-cong/shifts`, `/assignments`; `shifts.create` và `assignments.create` độc lập, đọc nguồn và danh sách nhân viên qua API | `AttendanceRoute.spec.tsx` kiểm tra quyền độc lập; `AttendanceWorkspace.spec.tsx` kiểm tra nút theo từng quyền; `attendance.integration.spec.tsx` kiểm tra nguồn employee và HTTP tạo/phân ca. |
| Người duyệt đơn | Tổng quan → `/cham-cong/approvals`; `requests.approve` cho inbox, version khi ghi | `hr-entry.spec.tsx`, `nhan-su/tong-quan/page.spec.tsx`, `AttendanceRoute.spec.tsx` kiểm tra lối vào cả khi runtime không có trang chung; `attendance.integration.spec.tsx` kiểm tra duyệt từ inbox không tải toàn bộ danh sách và gửi `expectedVersion`. |
| HR kỳ công | Danh mục app → Tổng quan → `/cham-cong/periods?period=:id`; `periods.read/create/review/confirm/reconcile` độc lập | `hr-entry.spec.tsx` kiểm tra đường vào cho người chỉ có `periods.read` và fail-closed khi bị từ chối; `AttendanceRoute.spec.tsx` kiểm tra kỳ liên kết và quyền; `AttendanceWorkspace.spec.tsx` kiểm tra ngoại lệ, quyền từng nút và thu hồi quyền; `attendance.integration.spec.tsx` kiểm tra đọc kỳ và review → chặn ngoại lệ → xác nhận qua HTTP. |

Lưu ý: `/apps` dùng `/v1/runtime/apps`. API liệt kê app HR đã xuất bản cho người có quyền đọc nghiệp vụ tương ứng, kể cả khi không còn trang runtime hiển thị; response runtime lúc đó có `pages: []`, `features: []`. Web xác nhận lại qua API nghiệp vụ trước khi vào Tổng quan/kỳ công. `runtime.repository.integration.spec.ts` kiểm tra danh sách, quyền runtime và guard `periods.read` với PostgreSQL cô lập (người chỉ đọc kỳ và người không có quyền). Kiểm chứng này **chưa** thay thế lượt chạy đăng nhập thật xuyên Web → Gateway → API trên bản triển khai mới.
| Người lập lương | Tổng quan → `/tien-luong?tab=periods&period=:id`; `periods.read`, `inputs.import`, `runs.compute` | `payroll-workflow.integration.spec.tsx` kiểm tra đường nạp nguồn chỉ chạy khi bấm nút (không tự nạp khi mở kỳ), nguồn thiếu không thành lô 0, và người lập gửi bản tính; test UI Payroll kiểm tra nút tính bị khóa khi thiếu đầu vào. |
| Người duyệt lương | Tổng quan → `/tien-luong?tab=run_detail` (nhập mã) hoặc liên kết `?period=:id&run=:id`; `runs.read`, `runs.approve`, không cần `periods.read` | `hr-entry.spec.tsx` và `nhan-su/tong-quan/page.spec.tsx` kiểm tra lối vào; `payroll-workflow.integration.spec.tsx` kiểm tra người duyệt *không có* `periods.read` vẫn duyệt qua HTTP theo lock version; `PayrollWorkspace.spec.tsx` kiểm tra lần tính đúng kỳ và chặn URL giả mạo. |
| Người xem phiếu | `/tien-luong?tab=my_payslips`; `payslips.read`, API `/payslips/me` | `hr-entry.spec.tsx` và `nhan-su/tong-quan/page.spec.tsx` kiểm tra vào app không có trang runtime; `payroll-workflow.integration.spec.tsx` kiểm tra chỉ thấy phiếu của mình và không có tab kỳ/lần tính. |

Các decorator quyền nằm ở `apps/api/src/attendance/attendance.controller.ts` và `apps/api/src/payroll/payroll.controller.ts`. HTTP giả lập trong test Web **không chạy các decorator hoặc database thật**; kiểm thử UI không được dùng làm bằng chứng rằng API đã xử lý các luật bảo mật nội bộ. Khi đưa lên deployment vẫn cần kiểm thử browser với API thật theo tenant, app và quyền đã xuất bản.
