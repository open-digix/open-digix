# Gói 02 — Sự kiện chấm công, đơn và phê duyệt

**Người phụ trách: Người 2.** Độc lập với [gói 01](ke-hoach-cham-cong-01-phan-lich.md) (nguồn ca) và [gói 03](ke-hoach-cham-cong-03-doi-soat-bao-cao.md) (đối soát). Xem [kế hoạch tổng](ke-hoach-remake-cham-cong.md) để biết phạm vi và quyết định nghiệp vụ còn mở.

**Đối chiếu 09/12/2026:** hai commit `andev/attendance-daily-api` và `andev/attendance-daily-ui` chỉ bổ sung mẫu/phân lịch, **không hoàn thành đầu việc mới của gói này**. Luồng web punch `in/out`, ba loại đơn và hộp duyệt đã có từ nền tảng trước; giữ nguyên các việc mở rộng dưới đây. Khi liên kết ca vào sự kiện/đơn, dùng ca theo ngày mới, không giả định sự kiện phải nằm trong một ca.

## Kết quả cần bàn giao

Nhân viên thấy ca/ngày liên quan, chấm vào–ra bằng nguồn web có quyền, tra sự kiện gốc và gửi đơn. Người được giao xử lý đơn qua inbox, xem ca/bằng chứng được phép, duyệt/từ chối theo phiên bản; không tự duyệt. Gói này **không kết luận đủ công hoặc tính lương**.

## Hợp đồng nhận/bàn giao

- **Nhận từ Người 1:** `DailyShift`/tra ca theo ID và `localStartDate`, khoảng UTC, timezone, trạng thái; nếu API ca chưa nối, dùng contract fixture cố định để phát triển/test. Một sự kiện ngoài mọi ca vẫn là sự kiện thật, để Người 3 đánh dấu cần đối soát.
- **Bàn giao cho Người 3:** `AttendanceEvent` bất biến `{ id, employeeRef, kind, eventAt, receivedAt, source, sourceKey, sourceMetadata? }`; `AttendanceRequest` có ID, người nộp/người nghỉ, loại, khoảng hiệu lực hoặc ca liên quan, status, approver, `lockVersion`, quyết định và lịch sử. Trả danh sách có phân trang/đủ nguồn theo khoảng **bao gồm giờ ra của ca qua đêm cuối kỳ**. Đơn duyệt không biến thành sự kiện.
- Không yêu cầu Người 3 tạo các loại đơn chưa có chính sách. Correction đã duyệt vẫn là yêu cầu/nguồn chứng cứ; Người 3 thiết kế bút toán điều chỉnh riêng.

## Nhiệm vụ backend

1. Hoàn thiện chấm vào/ra web self-only, xác minh định danh server, idempotency key, `eventAt`/`receivedAt`, chống sự kiện lặp, audit và kiểm nguồn Employee khi ghi/đọc. Không ép nhân viên có ca mới được lưu punch; ngoài lịch sẽ được đối soát sau.
2. API sự kiện của mình và người có quyền trong phạm vi đội: phân trang, lọc ngày/nguồn, metadata được phép, liên kết ca nếu ghép được; tách thời điểm máy đồng bộ khi thực sự có nguồn máy. Trạng thái thiếu sự kiện ≠ vắng mặt.
3. Đơn đợt đầu: `leave`, `correction`, `overtime`. Có form nháp/gửi, xem lịch sử, kiểm ca/ngày, người duyệt, `expectedVersion` và lý do từ chối. Người nộp không tự quyết định, người duyệt chỉ xử lý hồ sơ được giao; API từ chối gọi trực tiếp trái quyền. Tệp chứng cứ chỉ thêm khi có hợp đồng lưu trữ/quyền/retention.
4. Giữ workflow và bảng audit hiện có; bổ sung theo migration mới nếu thật cần. Loại mở rộng (đổi ca, đi muộn/về sớm, từ xa, công tác, đăng ký ca, phép) **chưa nằm trong gói nghiệm thu đầu**, chỉ ghi rõ hợp đồng cần thiết; riêng đổi ca sẽ gọi luồng thay lịch của Người 1 **sau duyệt**, không sửa ca trực tiếp từ form đơn.
5. Import, thiết bị, GPS/ảnh/khuôn mặt, QR, AI không làm trong gói này. Nếu bổ sung import về sau phải có preview, quyền, chống trùng, audit và xử lý dòng lỗi; không đưa nút giả lên UI.

## Nhiệm vụ UI

- **Hôm nay / Chấm công của tôi**: ca hiện tại/sắp tới, giờ chấm gần nhất, chấm vào/ra và trạng thái phản hồi từ API. Khi không có phương thức được cấu hình/không có hồ sơ, giải thích rõ và không tạo sự kiện giả.
- **Dữ liệu chấm công**: danh sách/filter sự kiện nguồn theo ngày, người, nguồn (theo quyền), `eventAt`, `receivedAt`, múi giờ, tình trạng ghép ca; panel truy xuất nguồn. Không hiện GPS/ảnh chỉ vì API có tên trường.
- **Đơn của tôi**: tạo nháp nghỉ/cập nhật công/làm thêm, xem ca liên quan, gửi và theo dõi trạng thái/lịch sử; lỗi validation/409 không xóa bản nhập chưa lưu.
- **Việc cần duyệt**: inbox của đúng người, thông tin tối thiểu đủ quyết định, lý do từ chối bắt buộc, refresh phiên bản sau thao tác; không tải toàn bộ đơn của app để lọc trên client.
- Giữ loading/rỗng/403/409/mất nguồn riêng, quyền được kiểm lại ở API; thay app/tenant/thu hồi quyền làm mất dữ liệu cũ.

## Ranh giới file/nhánh

Tách service/repository/controller nghiệp vụ event và request thành module/file riêng (hoặc chuẩn bị patch hẹp cho Người 3 nối route); component `AttendanceEvents`, `AttendanceApprovals` và server actions/types chỉ trong gói này. Không sửa các file phân lịch của Người 1; không chỉnh `reconcile()` hoặc logic snapshot của Người 3. Với `AttendanceWorkspace.tsx`, controller tổng, catalog/role presets, migration registry, route/nav, ghi hợp đồng điểm nối để Người 3 tích hợp theo thứ tự thay vì cùng chỉnh một file.

## Kiểm thử và xong việc

- Unit/contract: self-only, hồ sơ chưa liên kết, thời điểm chấm quá cũ phải dùng đơn, idempotency cùng/different payload, ca qua đêm, sự kiện không ca, trạng thái đơn và `expectedVersion`.
- API + PostgreSQL: tenant/app và phạm vi đội, nguồn Employee bị thu hồi, tự duyệt, hai người duyệt đồng thời, retry, lịch sử append-only, tệp không có quyền, phân trang sự kiện không thiếu giờ ra.
- UI → API thật: nhân viên chấm và gửi đơn, người duyệt chỉ thấy đơn được giao, bị từ chối có lý do, 403/409 và trạng thái sau khi API xác nhận. Bàn giao API/events/requests contract + test fixtures cho Người 3, không tự tuyên bố bảng công đã đúng.
