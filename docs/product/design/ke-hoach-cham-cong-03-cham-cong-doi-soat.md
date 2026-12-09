# Người 3 — Chấm công, đơn và đối soát kỳ

**Phạm vi đợt này:** sự kiện công → đơn/duyệt → kết quả đối soát theo ca → bảng công chi tiết/tổng hợp → snapshot kỳ. **Không làm lại lịch ca, không ôm 14 báo cáo, sổ phép, thiết bị/nhập khẩu hay tích hợp Payroll**. Các phần sau vẫn ở [backlog tổng](ke-hoach-remake-cham-cong.md). Nhận contract `DailyShift` từ [Người 1](ke-hoach-cham-cong-01-api-lich-ca.md); Người 2 chỉ làm UI lịch.

## Nền đã có và contract C0

- Nền API/UI hiện có: self punch web `in/out` với idempotency; đơn `leave`, `correction`, `overtime` nháp → gửi → duyệt/từ chối; kỳ công review/confirm/reconcile snapshot bất biến. Hai commit daily **không** hoàn tất nghiệp vụ mới của gói này.
- Chốt với Người 1: `DailyShift` theo ID/ngày bắt đầu, khoảng UTC/timezone, snapshot giờ nghỉ, status/version, truy vấn đủ ca theo kỳ; ca qua đêm 31/12–01/01 thuộc kỳ nào và lấy event giờ ra thế nào. Phát triển bằng fixture hợp đồng đã chốt khi API lịch chưa xong.
- Đầu ra cho đối soát: punch gốc bất biến `{ employeeRef, kind, eventAt, receivedAt, source, sourceKey }`; đơn có loại/hiệu lực/status/approver/version/history; `AttendanceLine` theo `dailyShiftId` với event/request/adjustment IDs, phút quan sát, trạng thái và exception; snapshot có ruleVersion/revision/checksum.
- Nguồn phân trang bị thiếu/cắt hoặc quyền Employee bị thu hồi **không** được coi như 0 sự kiện/0 công. Giờ nghỉ trong mẫu hiện chỉ tham chiếu, không tự khấu trừ.

## Thực hiện theo các lát cắt nhỏ, kiểm chứng từng lát

1. **Sự kiện công/nguồn:** giữ self-only/idempotency, bổ sung danh sách `me` và đọc theo phạm vi/nguồn/ngày có phân trang, truy sự kiện tới ca; hiển thị `eventAt` khác `receivedAt`. Punch ngoài lịch vẫn lưu và đánh dấu khi review, không ép phải có ca mới được chấm. API chặn truy vấn trái tenant/app/quyền, dữ liệu cũ bị xóa sau thu hồi.
2. **Đơn và inbox:** UI/API chi tiết đơn của mình và người được giao, lịch sử, ca/ngày liên quan; giữ trạng thái nháp/gửi/duyệt/từ chối, `expectedVersion`, lý do từ chối, cấm tự duyệt. Không tự sinh punch từ đơn duyệt. Đợt này chỉ ba loại đang có; đổi ca, đi muộn/về sớm, công tác, từ xa, phép là backlog tiếp theo.
3. **Giải quyết ngoại lệ:** `reconcile()` hiện báo thiếu vào/ra, ngoài lịch, đơn chờ; correction đã duyệt vẫn `UNRESOLVED_CORRECTION`. Thiết kế bút toán điều chỉnh có bằng chứng/lý do/người duyệt/phiên bản thay vì sửa sự kiện gốc. Chốt quy tắc giờ nghỉ, đến muộn, overtime/leave theo hiệu lực trước khi công nhận phút/ngày công.

   **Hợp đồng correction đang triển khai:** người được giao duyệt đơn ghi tối đa một bút toán `in` và một bút toán `out` cho mỗi đơn đã duyệt, gắn đúng ca, thời điểm nằm trong khoảng đơn và ca. Mỗi bút toán lưu bằng chứng, lý do, người duyệt và phiên bản đơn; bản ghi append-only. Đối soát giữ `observedMinutes` từ punch gốc và tính riêng `adjustedMinutes` để kiểm tra cặp vào/ra. Snapshot có bút toán dùng schema v2; consumer Payroll v1 từ chối schema này cho tới task tích hợp riêng. Đây chưa phải quy tắc công được công nhận hay phút trả lương.
4. **Bảng công chi tiết:** ma trận nhân viên × ngày/ca, dự kiến ↔ punch ↔ đơn ↔ điều chỉnh, ngoại lệ và trạng thái đủ/thiếu nguồn; drill-down theo quyền tới bản ghi gốc. Tách phút quan sát khỏi công được công nhận. Phân trang server, không tính tổng từ 1.000 dòng đầu.
5. **Bảng tổng hợp/kỳ:** tổng từ cùng dòng/phiên bản quy tắc của bảng chi tiết; review → confirm chỉ khi qua cutoff, nguồn đầy đủ và hết ngoại lệ; thay sau chốt tạo revision mới có lý do, không ghi đè. Giải quyết ca đêm vượt kỳ tháng và sự kiện đến sau; link Payroll chỉ dẫn kiểm tra đầu vào, không tự nạp/tính.

   **Phần đã nối trong đợt này:** `GET periods/:id/timesheet` phân trang ca ở server (25 dòng mặc định, tối đa 50), đọc sự kiện/đơn/bút toán theo từng ca và từ chối trang nếu bất kỳ nguồn nào chạm giới hạn hoặc quyền Employee bị thu hồi. UI mở sự kiện/đơn qua endpoint chi tiết có kiểm tra quyền riêng. `review` trả tổng số ca, phút quan sát và ngoại lệ từ cùng toàn bộ dòng đối soát với `ruleVersion`; không cộng từ trang đầu. Nếu nguồn toàn kỳ chạm giới hạn an toàn, review/confirm từ chối thay vì báo tổng thiếu. Chưa có quy tắc công được công nhận nên bảng không hiển thị ngày công hay phút trả lương.

   **Bổ sung:** `GET periods/:id/timesheet/matrix` trả ma trận nhân viên × ngày địa phương của kỳ, phân trang theo nhân viên (20 mặc định, tối đa 50); mỗi ô chứa các ca bắt đầu trong ngày đó, ngoại lệ và bút toán kèm bằng chứng/lý do. Hàng nào thiếu nguồn hoặc bị thu hồi quyền thì cả trang bị từ chối. `review` có thêm `summary.employees`: tổng số ca, phút quan sát, phút sau điều chỉnh và ngoại lệ theo từng nhân viên, tính từ cùng toàn bộ dòng đối soát. Danh sách sự kiện lọc được theo một nhân viên (`sourceAppId` + `employeeId`); nhân viên bị thu hồi quyền trả lỗi chứ không trả 0 sự kiện.

**Để không quá tải:** giao theo thứ tự 1→5; mục 4/5 chỉ bắt đầu sau khi contract nguồn và chính sách xử lý correction được phê duyệt. Nếu chưa chốt các quy tắc tính công, UI có thể hiển thị *phút quan sát và ngoại lệ*, **không** giả lập số công/lương.

## Ranh giới file/nhánh và tích hợp

- Tách module/query/UI event-request và reconcile-period để hạn chế file chung. Không sửa logic sinh/sửa ca, trang Mẫu ca hoặc lưới lịch. Các file `attendance.controller.ts`, `attendance.service.ts`, `attendance.repository.ts`, migration registry, catalog/role presets, `AttendanceWorkspace.tsx`, route/nav cần ghép theo thứ tự với Người 1/2; **không mặc định Người 3 tự tích hợp toàn bộ hoặc sửa hợp đồng gói khác**.
- Bàn giao cho đợt báo cáo sau: snapshot và dòng công có provenance, định nghĩa field, timezone/ruleVersion/quyền; không implement 14 loại báo cáo hoặc lịch gửi trong đợt ba người này.

## Nghiệm thu

Unit: ranh giới `[start,end)`, ca nối nhau/qua đêm/cuối tháng, nghỉ phủ toàn ca, correction được xử lý bằng bút toán, sự kiện không ca; source limit không thành 0. API + PostgreSQL: self/team scope, tự duyệt, retry, concurrency/409, thu hồi nguồn, snapshot bất biến, revision stale, kỳ có nguồn đến muộn. UI → API thật: lịch ca đã phân → punch/đơn/duyệt → ngoại lệ → bảng chi tiết → confirm/reconcile → drill-down; không lấy test Web mock làm bằng chứng quyền API.
