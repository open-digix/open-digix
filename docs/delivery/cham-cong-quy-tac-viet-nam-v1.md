# Quy tắc Chấm công Việt Nam — `vn-office-v1`

Đã thống nhất làm **mặc định cho app Chấm công**; khi đổi chính sách, tạo phiên bản mới thay vì sửa nghĩa của kỳ đã chốt. Đây là quy tắc ghi nhận/đối soát công, **không phải** công thức lương, định mức phép hay tư vấn tuân thủ pháp luật.

| Nội dung | Quy tắc v1 |
| --- | --- |
| Múi giờ/kỳ | `Asia/Ho_Chi_Minh`; tháng dương lịch từ 00:00 ngày 1 đến 00:00 ngày 1 tháng sau (giờ địa phương). |
| Ca mẫu | 08:00–17:00, nghỉ 12:00–13:00; lịch ca thực tế do người quản lý phân công, không tự tạo ca từ mẫu. |
| Ân hạn | 5 phút chỉ để cảnh báo đến muộn; không sửa sự kiện, không tự trừ công/lương. |
| Hạn bổ sung | 17:00 ngày làm việc thứ 3 sau kỳ. Hệ thống tính thứ Hai–thứ Sáu; HR phải kiểm tra ngày nghỉ lễ trước khi xác nhận. Không cho xác nhận sớm hơn hạn. |
| Nghỉ phép/làm thêm | Chỉ đơn đã duyệt mới tham gia đối soát; không tự tính phép còn lại, giờ hưởng lương hay phụ cấp. |
| Người duyệt | Theo Employee projection được cấp quyền; người tạo không tự duyệt. |
| Điều chỉnh công | Đơn yêu cầu lý do và duyệt; chứng cứ/việc áp dụng điều chỉnh có phiên bản chưa triển khai nên vẫn là ngoại lệ, **không chốt**. Sau khi chốt, thay đổi phải tạo revision có audit. |
| Thiếu chấm | Ngoại lệ cần xử lý, không suy vắng mặt. |

Nguồn cấu hình: `apps/api/src/attendance/attendance.policy.ts`; app lấy qua `GET /v1/apps/:appId/attendance/policy` (quyền `hr.attendance.periods.read`). UI dùng `version` này khi tạo kỳ; API kiểm tra ranh giới tháng/múi giờ và hạn tối thiểu trước xác nhận. Gate integration hiện hành **không thay đổi**: văn bản này không cho phép bật Attendance production.
