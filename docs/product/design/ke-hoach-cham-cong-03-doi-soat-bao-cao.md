# Gói 03 — Đối soát, kỳ công, báo cáo và tích hợp

**Người phụ trách: Người 3.** Làm việc với hợp đồng ca từ [gói 01](ke-hoach-cham-cong-01-phan-lich.md) và sự kiện/đơn từ [gói 02](ke-hoach-cham-cong-02-su-kien-don.md); có thể phát triển **song song bằng contract fixtures**. Nguồn quyết định và thứ tự chung: [kế hoạch tổng](ke-hoach-remake-cham-cong.md).

**Đối chiếu 09/12/2026:** nhánh daily API đã chặn ca >24 giờ lúc tạo/gán/review nhưng **chưa giải quyết** ca qua đêm vượt kỳ tháng, correction đã duyệt, giới hạn nguồn hoặc snapshot giờ nghỉ. Nhánh daily UI không bổ sung bảng công/lưới báo cáo. Không đánh dấu gói này hoàn tất chỉ vì ca theo ngày đã sinh được.

## Kết quả cần bàn giao

HR thấy bảng công chi tiết theo nhân viên/ngày/ca, truy về nguồn và xử lý ngoại lệ có chứng cứ; bảng tổng hợp theo kỳ chỉ xác nhận khi đủ nguồn/không còn ngoại lệ. Snapshot đã chốt bất biến; thay đổi sau chốt tạo revision có lý do. Báo cáo chỉ bật khi định nghĩa và dữ liệu nguồn đã được chốt; Payroll đọc bản công xác nhận qua quyền riêng, không tự nạp/tính.

## Hợp đồng nhận/bàn giao

- **Nhận Người 1:** `DailyShift` theo ngày bắt đầu, khoảng UTC, phiên bản và lịch sử sửa/hủy; tra ca theo ID, truy vấn đầy đủ theo kỳ, gồm ca qua tháng.
- **Nhận Người 2:** `AttendanceEvent` gốc và `AttendanceRequest`/quyết định; truy vấn đầy đủ cả giờ ra sau cuối tháng. Nếu nguồn bị cắt trang, thu hồi hoặc không hợp lệ phải báo **không đủ nguồn**, không coi là danh sách rỗng.
- **Bàn giao Payroll/báo cáo:** snapshot có `periodId`, revision, rule version, lines theo ca, ID nguồn, người/thời điểm xác nhận và checksum. Không chuyển GPS/ảnh, đơn chưa duyệt hoặc phút quan sát như tiền lương. Hợp đồng Payroll có quyền chia sẻ riêng và idempotency nguồn/revision.

## Nhiệm vụ backend

1. Chốt với nghiệp vụ kỳ của ca đêm 31/12–01/01, quy tắc giờ nghỉ/đến muộn/làm thêm, điều kiện nghỉ được công nhận, chứng cứ correction. Pin phiên bản quy tắc trên ca/kỳ và snapshot; không dùng baseline `vn-office-v1` như luật chung chưa duyệt.
2. Refactor `reconcile()` theo contract ca/sự kiện/đơn để ra **dòng theo ca** gồm phút quan sát, ID nguồn, trạng thái và ngoại lệ. Thiếu vào/ra/đơn chờ/ngoài lịch đều rõ nghĩa; không suy ra vắng mặt. Correction đã duyệt chưa đủ: thêm **bút toán điều chỉnh** có người, lý do, quyết định, chứng cứ và audit; không sửa sự kiện gốc.
3. Bảng chi tiết và tổng hợp query phân trang/nhóm theo quyền; tổng và drill-down dùng **cùng tập nguồn và rule version**. Cung cấp trạng thái nguồn/độ đầy đủ và thời điểm tính. Không lấy `LIMIT 1000/5000` làm “đủ dữ liệu”; nếu vượt ngưỡng phải phân trang hoặc chặn xác nhận với lỗi rõ.
4. Giữ snapshot revision bất biến. Review → confirm chỉ khi đã qua cutoff và hết ngoại lệ; reconfirm không ghi đè. Sự kiện/đơn/ca thay sau chốt yêu cầu reconciliation có `expectedRevision`, lý do, checksum và lineage.
5. Báo cáo đợt đầu từ dữ liệu đã đối soát: danh sách cần chấm, đi muộn/về sớm/nghỉ theo trạng thái đã duyệt, theo ca, giờ làm theo người/thời gian. Sau khi có đơn/sổ phép/làm thêm/công tác mới mở các báo cáo còn lại trong 14 tên của kiểm kê. Mỗi chỉ số cần định nghĩa công thức, kỳ, timezone, nguồn, phiên bản, quyền và truy xuống dòng gốc; không kết luận “nghỉ không phép” từ punch thiếu.
6. Lịch gửi báo cáo, gửi xác nhận công, xuất tệp, tích hợp Payroll chỉ triển khai khi có quyền, kênh và hợp đồng riêng; kiểm quyền lại lúc gửi/xuất/nạp. Không hiện nhãn “đã tính lương” sau confirm.

## Nhiệm vụ UI

- **Bảng chấm công chi tiết**: ma trận người × ngày/ca, ca dự kiến ↔ punch ↔ đơn ↔ điều chỉnh, trạng thái ngoại lệ; click vào dòng tới ID sự kiện/đơn đúng quyền. Thời gian gốc và thời gian nhận khác nhau.
- **Kỳ công/bảng tổng hợp**: số ca, phút quan sát, công được công nhận *nếu đã có chính sách*, số ngoại lệ, snapshot revision; review, confirm, lập revision mới có lý do. Khoá nút khi thiếu nguồn/ngoại lệ; backend luôn kiểm lại.
- **Hôm nay/Việc của tôi cho HR**: số ca thiếu, đơn cần duyệt, ngoại lệ và kỳ cần chốt theo phạm vi, click tới danh sách lọc; chỉ số không tính từ phần trang client.
- **Báo cáo**: danh mục tìm kiếm, filter theo quyền, mô tả từng số liệu, kỳ/timezone/nguồn/cập nhật; chỉ xuất hoặc lên lịch gửi khi thực sự có dịch vụ hoạt động.

## Chủ sở hữu điểm tích hợp dùng chung

Người 3 chịu trách nhiệm nối ba gói **sau khi contract G0 đã đóng băng và các module của Người 1/2 đã bàn giao**: controller/service/repository tổng, `AttendanceWorkspace.tsx`, route/nav, migration registry, catalog và role presets. Trước khi merge, đối chiếu patch với Người 1/2; nếu payload/permission khác hợp đồng, yêu cầu hai bên thống nhất rồi mới sửa. Không lấy quyền tích hợp làm quyền đổi nghiệp vụ gói khác. Dùng nhánh riêng, không ghi đè thay đổi chưa commit của người đang làm trang Ca.

## Kiểm thử và xong việc

- Unit: giờ ra cuối tháng, biên `[start,end)`, ca nối nhau, đơn nghỉ phủ toàn/không phủ, correction được giải quyết bằng bút toán, ngoại lệ bị chặn, checksum ổn định.
- API + PostgreSQL: review/confirm cùng tập nguồn; nguồn vượt giới hạn, 403/thu hồi chia sẻ, kỳ đã chốt có dữ liệu đến muộn, revision stale, hai người confirm đồng thời, snapshot cũ bất biến.
- Báo cáo: quyền theo hàng và khi xuất, nguồn chưa đủ không thành 0/vắng, công thức cùng rule version với bảng công. Payroll chỉ nạp phiên xác nhận có quyền riêng.
- Tích hợp Web → Gateway → API thật với các gói 1/2: mẫu → phân lịch → punch/đơn/duyệt → xử lý ngoại lệ → xác nhận → truy nguồn/báo cáo; ca đêm cuối tháng và tenant/app khác là ca kiểm thử bắt buộc. Test giả HTTP trong Web **không** đủ làm bằng chứng quyền API.
