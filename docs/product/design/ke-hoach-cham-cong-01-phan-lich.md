# Gói 01 — Phân lịch và lưới lịch ca

**Người phụ trách: Người 1.** Làm song song với [gói 02](ke-hoach-cham-cong-02-su-kien-don.md) và [gói 03](ke-hoach-cham-cong-03-doi-soat-bao-cao.md). Bản đồ và các quyết định chưa chốt: [kế hoạch tổng](ke-hoach-remake-cham-cong.md). **Không làm lại trang Mẫu ca** đang có người triển khai.

## Tiến độ đã có từ hai nhánh daily (09/12/2026)

- **API `andev/attendance-daily-api` (`d1321ed5`):** đã có bảng `attendance_shift_templates` (tên, giờ vào/ra, giờ nghỉ tùy chọn, múi giờ), endpoint tạo/đọc mẫu và lập lịch **cho một nhân viên**. Sinh từng shift/assignment theo thứ và ngày loại trừ (tối đa 62 ngày), hỗ trợ qua đêm, kiểm xung đột và hiệu lực nhân viên trong giao dịch, chặn ca kéo dài >24 giờ khi tạo/gán/review. Chưa có `batchId`, snapshot mẫu/giờ nghỉ trên từng ca, lịch lễ hay idempotency.
- **UI `andev/attendance-daily-ui` (`dd1dcf40`):** đã có form tạo mẫu và phân lịch, chọn thứ Hai–thứ Sáu mặc định, nhập ngày loại trừ, liệt kê ngày dự kiến và checkbox xác nhận trước POST; kết quả hiện dạng danh sách. Đây là **tính ngày trên client**, không phải API `preview` kiểm tra ca trùng/quyền/hiệu lực trước khi lưu. Chưa có lưới tháng/tuần, lịch cá nhân, phân theo nhóm hay sửa một ngày.
- **Đã chạy:** 18 test API unit/service và 28 test Web component đều qua. Chưa có kiểm chứng luồng phân lịch thật xuyên Web → Gateway → API → PostgreSQL.

**Ưu tiên kế tiếp cho Người 1:** (1) thống nhất `DailyShift`/ngày bắt đầu/giờ nghỉ và provenance từ mẫu; (2) preview từ server + apply idempotent/batch để có kết quả xác thực trước khi xác nhận; (3) API đọc lịch theo quyền/phân trang; (4) lưới tháng–tuần/danh sách và lịch của tôi; (5) điều chỉnh riêng ngày/history. Không làm lại phần chọn thứ, nhập ngày loại hoặc hàm sinh ca đã có.

## Kết quả cần bàn giao

Người phân ca chọn mẫu, nhân viên/nhóm và quy tắc ngày, xem trước, xác nhận **một đợt phân lịch**; hệ thống tạo từng ca của nhân viên theo ngày. Người quản lý xem **lưới lịch tháng** và danh sách; nhân viên xem lịch của mình. Thêm/thay/hủy một ngày có lịch sử, không thay mẫu hoặc các ngày khác. Ca qua đêm gắn ngày bắt đầu.

## Hợp đồng nhận/bàn giao (chốt trước khi code)

- **Nhận từ trang Mẫu ca:** hiện đã có ID, tên, giờ `HH:mm`, múi giờ Việt Nam và giờ nghỉ tùy chọn cho ca trong ngày; **chưa có phiên bản mẫu/trạng thái/hiệu lực**. Chốt cách chụp thông số khi áp dụng, không tham chiếu động để sửa ca cũ. Không đòi người làm Mẫu ca mở rộng form theo suy đoán.
- **Nhận từ Employee:** `{ tenantId, sourceAppId, employeeId }`, trạng thái/hiệu lực và phạm vi được cấp; kiểm cho **từng ngày** khi apply, không dùng danh sách trình duyệt làm bằng chứng quyền.
- **Bàn giao cho Người 2/3:** contract đọc `DailyShift` gồm `id`, `employeeRef`, `localStartDate`, `startsAt`, `endsAt` (ISO UTC), `timeZone`, snapshot thông số ca/nghỉ, `templateId?`, `batchId?`, `status`, `lockVersion`, `ruleVersion?`; query theo ngày bắt đầu và tra ca theo ID. Không phát sự kiện công từ phân lịch. Khóa ca/hủy ca có history và trạng thái đủ để Người 3 đối soát theo phiên bản.
- **Chưa chốt phải quyết định với nghiệp vụ:** nhiều ca không chồng trong một ngày; quy tắc ngày nghỉ/lễ, ca qua tháng, quyền sửa sau khi có sự kiện/đơn/snapshot. Nếu chưa chốt, chỉ cho sửa ca **chưa có nguồn và chưa chốt**, không tự xử lý các trường hợp còn lại.

## Nhiệm vụ backend

1. **Tiếp nối commit đã có**, giữ `scheduleOccurrences`, kiểm tra ca ≤24 giờ, ngày hợp lệ, overlap, tenant/app và nguồn Employee. Thêm `schedule_batch` có người lập, idempotency key, phiên bản mẫu/lịch nghỉ, danh sách đối tượng/quy tắc ngày; ca theo ngày gắn batch và snapshot thông số; history append-only. Migration mới, không sửa migration đã chạy.
2. `preview` **không ghi**: ngày được chọn/bỏ, số ca sẽ tạo, ca đã có, xung đột, hồ sơ ngoài hiệu lực/quyền và lý do theo dòng. `apply` kiểm lại mọi nguồn trong giao dịch; stale preview trả 409, có lỗi thì không tạo nửa đợt, retry cùng khóa không tạo đôi.
3. API đọc lịch đội và `me` theo phạm vi/ngày bắt đầu; phân trang nhân viên, giới hạn khoảng ngày; xử lý ca vắt tháng (ca 31/12 vẫn thuộc 31/12). API sửa/hủy riêng ngày có `expectedVersion`, lý do và audit; không ghi đè dữ liệu đã xác nhận.
4. Tách logic gói trong module/file scheduling riêng và test riêng; **không tự ý chỉnh đồng thời** controller/service/repository tổng, migration registry và catalog/role presets. Ghi danh sách thay đổi điểm nối cần Người 3 tích hợp và review payload với Người 2/3.

## Nhiệm vụ UI

- Trang **Phân lịch**: tái sử dụng form chọn mẫu, một nhân viên, khoảng ngày, thứ áp dụng, ngày loại trừ và xác nhận đã có; mở rộng chọn nhóm, preview **do API trả về** với số ca/ngày loại/xung đột/hiệu lực chi tiết, 409 yêu cầu preview lại; danh sách đợt và liên kết tới lịch. Checkbox hiện tại không thay được bước kiểm tra server.
- Trang **Bảng phân ca**: lưới tháng hàng = nhân viên, cột = ngày; ô hiển thị ca, giờ, nhãn `+1 ngày`, ngày nghỉ/lễ, chưa phân và xung đột bằng **chữ/icon**, không chỉ màu. Bấm/Enter xem panel ca, lịch sử, thao tác riêng ngày theo quyền. Chế độ tuần/ngày cho ca qua đêm; chế độ danh sách có tìm/lọc/phân trang.
- **Lịch của tôi**: xem tuần/tháng trên mobile, chỉ ca của mình và đường dẫn tới chấm công/đơn. Không lộ người khác qua tải dữ liệu hoặc bộ lọc. Trên màn hẹp mặc định tuần/danh sách, không ép lưới 31 cột.
- Chỉ tải nhóm và khoảng nhìn thấy, không tải cả công ty. Có loading, rỗng, 403, 409, mất nguồn, đổi app/tenant; xóa dữ liệu cũ sau thu hồi quyền. Chưa gắn menu vào chức năng chưa hoạt động.

## Ranh giới file/nhánh

- Ưu tiên module API và component riêng (`attendance-scheduling.*`, `AttendanceSchedule*` hoặc tên phù hợp), test và migration **mới**. Hai commit daily hiện nằm ở `AttendanceShifts.tsx` và `attendance.schedule.ts`; chỉ chỉnh tiếp khi đã thống nhất với người sở hữu phần Mẫu ca, không nhân đôi form/hàm đã có.
- Tạo server actions/types riêng cho lịch. Khi cần sửa `AttendanceWorkspace.tsx`, route/nav, `attendance.controller.ts`, catalog hoặc registry, giao patch/contract hoặc phối hợp thứ tự tích hợp với Người 3; không merge ba bản chỉnh cùng file.

## Kiểm thử và xong việc

- Unit: thứ áp dụng, ngày loại, lịch lễ phiên bản, 29/02, ca đêm, trùng/giáp ca, hai ca hợp lệ nếu chính sách cho phép.
- API + PostgreSQL: preview không ghi, apply atomic, retry/idempotency, nhân viên đổi đơn vị giữa kỳ, nguồn/phiên bản đổi, tenant/app khác, 403 theo hàng, sửa stale 409, kỳ đã chốt.
- UI: 31 cột có thể cuộn và cột tên cố định, bàn phím/focus, màn nhỏ, 100+ nhân viên có phân trang, `+1 ngày`, lọc/URL, trạng thái lỗi và thu hồi quyền. Bàn giao contract + tests + demo thao tác từ mẫu tới lịch; Người 3 chạy luồng tích hợp sau khi nối module.
