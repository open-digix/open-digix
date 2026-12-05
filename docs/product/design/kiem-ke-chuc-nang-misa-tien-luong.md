# Kiểm kê giao diện AMIS Tiền lương

**Nguồn khởi đầu:** [amisapp.misa.vn/payroll/start-guide](https://amisapp.misa.vn/payroll/start-guide).  
**Ngày khảo sát:** 05/12/2026 · **Trạng thái:** hiện trạng quan sát qua tài khoản đã đăng nhập; không phải đặc tả DigiX.

> Chỉ khảo sát giao diện và mở thử biểu mẫu rồi hủy. Không sửa công thức, lập/chốt bảng lương, duyệt, gửi phiếu, tính thuế, chi tiền, kết nối ngân hàng hay nhập/xuất dữ liệu. Tên mục trên menu/hướng dẫn chứng minh **có điểm truy cập**, không chứng minh nghiệp vụ chạy đầu-cuối. Không sao chép dữ liệu cá nhân, số lương hoặc công thức/thuế suất mẫu từ tài khoản khảo sát.

## 1. Bản đồ menu

| Nhóm | Mục nhìn thấy |
| --- | --- |
| **Tổng quan** | Trung tâm AI, Báo cáo, Quy trình nghiệp vụ, lời nhắc AVA, bắt đầu sử dụng; ô hỏi trợ lý và danh mục tính năng AI. |
| **Thành phần lương** | Danh mục thành phần và công thức/giá trị; tìm kiếm, lọc trạng thái/đơn vị, xem danh mục hệ thống, thêm, xuất và chỉnh cột. |
| **Mẫu bảng lương** | Thư viện mẫu, thêm mẫu, lọc trạng thái/đơn vị; mẫu áp dụng theo đơn vị/vị trí/nhân viên. |
| **Dữ liệu tính lương** | Chấm công; Doanh số; KPI; Sản phẩm; Thu nhập khác; Khấu trừ khác. |
| **Tính lương** | Bảng lương; Tạm ứng; Tổng hợp lương; Phân bổ lương; Ngân sách lương. |
| **Thuế TNCN** | Bảng thuế; Quyết toán thuế. |
| **Chi trả** | Bảng chi trả; Tổng hợp chi trả. |
| **Báo cáo** | Tất cả báo cáo; Lịch gửi báo cáo định kỳ. |
| **Nhân viên** | Danh sách dữ liệu nhân sự phục vụ tính lương. |

### Màn đã mở

- **Tổng quan:** lời nhắc từ AVA; các chủ đề “Tình hình lương tháng này”, “Cơ cấu thu nhập tháng này”, “Tình hình thực hiện ngân sách lương”. Danh mục AI nhìn thấy: tạo/kiểm tra công thức, tạo mẫu bảng lương, giải thích công thức, phân tích tình hình lương, nhắc nhở, cảnh báo bất thường, hỏi đáp 360, hỏi đáp phiếu lương/phản hồi, gửi báo cáo định kỳ, tra cứu văn bản luật. Chỉ ghi nhận nội dung UI, **không xác minh năng lực AI hoặc độ đúng của nội dung pháp lý**.
- **Thành phần lương:** danh sách có mã/tên, đơn vị áp dụng, loại (ví dụ lương, chấm công, thuế, bảo hiểm–công đoàn), tính chất (thu nhập/khấu trừ/khác), kiểu giá trị, giá trị/công thức, nguồn tạo và trạng thái. Màn hiển thị một số thành phần mặc định; **không tái sử dụng công thức hay con số mặc định làm quy tắc cho DigiX**.
- **Mẫu bảng lương:** tìm/lọc, thư viện mẫu, tạo mới; bảng có đơn vị, vị trí, nhân viên áp dụng, trạng thái. Không có mẫu đang áp dụng trên màn khảo sát.
- **Bảng lương:** nút **Quy tắc tính lương**, **Thêm**; lọc loại bảng/đơn vị, các cột kỳ lương, phạm vi áp dụng, loại bảng, tính vào báo cáo, quy tắc và trạng thái. Màn chưa có bảng lương. Popup thêm bảng lương có kỳ, đơn vị, vị trí, tính chất lao động, tùy chọn “không tính vào báo cáo”, **Thêm dữ liệu**, **Hủy bỏ/Lưu**; đã hủy, không lưu.
- **Bảng thuế:** trạng thái rỗng và nút **Thêm mới** để lập bảng tạm tính thuế TNCN hàng kỳ. Không thử tính/quyết toán thuế.
- **Chi trả:** trạng thái “Chưa có bảng tổng hợp chi trả lương”, nút **Thêm mới**, **Thiết lập ban đầu** và lời giới thiệu kết nối ngân hàng điện tử. Không xác minh kết nối hoặc chuyển tiền.
- **Nhân viên:** tìm/lọc trạng thái/đơn vị, **Lấy lại dữ liệu**, **Nhập khẩu** và xuất trang. Các nhóm cột gồm mã/vị trí, thông tin thuế và bảo hiểm, thời gian làm việc, lương cơ bản/lương đóng BH, người phụ thuộc… Đây là dữ liệu nhạy cảm, không ghi giá trị bản ghi mẫu.
- **Báo cáo:** tab “Tất cả báo cáo” có các báo cáo bên dưới; tab “Lịch gửi báo cáo định kỳ” có “Thêm lịch” và trạng thái chưa có lịch.

### Tên báo cáo quan sát được

1. Tổng hợp thu nhập nhân viên.
2. Thống kê lương theo thời gian.
3. Phân tích cơ cấu thu nhập.
4. Tổng hợp chi phí lương.
5. Tổng hợp chi trả lương.
6. Lịch sử lương của nhân viên.
7. Tổng hợp công nợ.
8. Tình hình thực hiện ngân sách lương.

Các báo cáo chỉ được đọc **tên**, chưa thử công thức, phân quyền, drill-down hay gửi.

## 2. Trang “Bắt đầu sử dụng” (`start-guide`)

| Bước | Nội dung hướng dẫn nhìn thấy |
| --- | --- |
| **1. Phân quyền người dùng** | Khai báo người dùng; phân quyền. |
| **2. Thiết lập ban đầu** | Thông tin lương, thuế TNCN, bảo hiểm; chính sách phụ cấp; chính sách khấu trừ. |
| **3. Công thức tính lương** | Danh mục thành phần lương; mẫu bảng lương. |
| **4. Dữ liệu tính lương** | Tổng hợp bảng chấm công, doanh số, KPI, sản phẩm, thu nhập khác, khấu trừ khác. |
| **5. Tính và chi trả** | Lập bảng lương, gửi xác nhận và phê duyệt; lập bảng chi trả lương. |
| **6. Báo cáo** | Biểu đồ tổng quan; báo cáo chi tiết. |
| **7. Tiện ích** | Mẫu email, mẫu in phiếu lương, mẫu xuất khẩu. |
| **8. Thiết lập nâng cao** | Mức lương tối thiểu, số kỳ lương, thang bảng lương, mức thuế suất, quy định bảo hiểm/công đoàn. |

Trang còn giới thiệu ứng dụng mobile, kết nối với ứng dụng khác, phim hướng dẫn, bài viết, giảng viên và hỗ trợ/AVA. Số tiến độ `0/n` là tiến độ hướng dẫn của tài khoản khảo sát, **không phải kiểm chứng chức năng không hoạt động**. Thanh ứng dụng AMIS bên ngoài không được tính vào module Tiền lương.

## 3. Giới hạn

- Bản dùng thử báo còn 14 ngày tại thời điểm khảo sát; quyền và menu có thể thay đổi.
- Các màn **Dữ liệu tính lương** con, **Tạm ứng/Tổng hợp/Phân bổ/Ngân sách lương**, **Quyết toán thuế**, **Tổng hợp chi trả** mới khảo sát tên menu, chưa mở sâu.
- Chưa kiểm chứng phê duyệt, quyền xem phiếu lương, tích hợp Chấm công/nhân sự, ngân hàng, gửi email hoặc độ đúng của thuế/bảo hiểm.
- Không dùng công thức hoặc thông số mặc định của bên thứ ba để suy ra nghĩa vụ pháp lý hay thiết kế thuật toán tính lương DigiX.
