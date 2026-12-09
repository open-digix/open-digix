# Người 2 — UI phân lịch và lưới lịch ca

**Bắt đầu từ:** `andev/attendance-daily-ui` (`dd1dcf40`), xếp trên nhánh daily API. **Không viết lại quy tắc sinh ca ở client** và không chỉnh backend của Người 1. Xem [kế hoạch tổng](ke-hoach-remake-cham-cong.md), [hợp đồng API lịch ca](ke-hoach-cham-cong-01-api-lich-ca.md).

## Đã có — giữ, không làm lại

- `AttendanceShifts.tsx` có tạo mẫu và lập lịch cho **một nhân viên**, mặc định thứ Hai–thứ Sáu, nhập ngày loại trừ, liệt kê ngày/giờ dự kiến, checkbox xác nhận rồi POST.
- Server action `scheduling-actions.ts`; danh sách phân ca hiện hiển thị dạng dòng. Web component tests liên quan đã chạy 28/28.
- **Chưa** có preview server: số ca hiện là phép đếm trên client, không báo xung đột/nguồn đổi/không hiệu lực trước khi lưu. Checkbox không thay thế được xác nhận kết quả API.

## Contract C0 và cách làm song song

Nhận từ Người 1 `DailyShift`, preview/apply/list/me/detail/change/cancel cùng lỗi và version; dựng fixture của đúng contract để code UI và test sớm, không tự tạo endpoint khác. Chốt quyền xem self/team, ngày nghiệp vụ và ca đêm. Khi API đổi contract, trao đổi trước khi thay UI; không sửa module Người 1. Trang Mẫu ca vẫn thuộc người đang triển khai, không gộp backlog form mẫu vào gói này.

## Phần còn làm — theo thứ tự

1. **Phân lịch đúng quy trình:** tái dùng chọn mẫu/thứ/ngày loại; chọn nhiều nhân viên hoặc nhóm **nếu API có quyền và hiệu lực**. Nút Xem trước gọi API, hiển thị số ca/ngày loại/ca trùng/nhân viên không hợp lệ và nguyên nhân theo dòng; mọi thay đổi đầu vào làm preview hết hiệu lực. Chỉ xác nhận preview hợp lệ, gửi token/version/idempotency; khi 409/stale phải preview lại, không hiển thị “đã phân” nếu API chưa xác nhận.
2. **Lưới tháng đội:** hàng = nhân viên, cột = ngày; cố định cột tên/header, ô có tên/mã ca, giờ, `+1 ngày` với ca đêm, ngày nghỉ/lễ (chỉ khi API cung cấp), ngày trống, xung đột bằng chữ/icon + màu. Click/Enter vào ô mở panel có nguồn mẫu/đợt, lịch sử, trạng thái và thao tác theo quyền.
3. **Tuần/ngày và danh sách:** tuần/ngày hiển thị khoảng giờ, ca xuyên đêm không tách thành hai ID; danh sách mỗi dòng một ca/người/ngày, lọc/search/phân trang. Dùng cùng query/URL/filter; chỉ tải khoảng nhìn thấy/nhóm được phép, không tải cả công ty.
4. **Lịch của tôi:** tuần mặc định trên mobile, tháng dạng danh sách, ca và đơn liên quan theo contract; chỉ dữ liệu self. Dẫn tới chấm công/đơn, không tự lập punch hoặc đơn trong gói này.
5. **Sửa một ngày:** panel hiển thị preview tác động theo API, `expectedVersion`, reason; nếu ca có sự kiện/đã chốt thì hiện chặn/quy trình điều chỉnh, không cho ghi đè. Có loading/rỗng/403/409/mất nguồn; đổi app/tenant hoặc thu hồi quyền xóa dữ liệu cũ.

## Ranh giới và bàn giao

- Sở hữu component lịch, actions/types UI, test và state/URL của lịch. Không chạm `attendance.schedule.ts`, service/repository/controller API hoặc xử lý kỳ công của Người 3. Các file `AttendanceWorkspace.tsx`, route/nav, role menu là điểm nối dùng chung; bàn giao patch nhỏ và phối hợp ghép theo thứ tự, không ghi đè cùng lúc.
- Chỉ hiển thị nút có API/permission thật; `assignments.read` hiện khá rộng nên không suy ra quyền xem đội từ quyền tạo. Server mới là nguồn quyết định quyền theo bản ghi.
- Bàn giao demo form → preview API → apply → lưới, và fixture/test cho 403/409, ca đêm, 31 ngày, 100+ nhân viên, màn hẹp/bàn phím. Không đánh dấu đã nghiệm thu vì test HTTP giả lập qua.

## Nghiệm thu

Component test các trạng thái, reset preview khi đổi đầu vào, xác nhận sau API, stale 409, quyền; test responsive và keyboard/focus. Sau khi Người 1 nối API, chạy Web → Gateway → API thật với một và nhiều nhân viên, ngày loại, chồng ca, nhân viên hết hiệu lực, retry; không kết luận Gói 02 hoàn tất nếu chưa có lưới và lịch self.
