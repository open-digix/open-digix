# Kiểm kê giao diện AMIS Chấm công

**Nguồn khởi đầu:** [amisapp.misa.vn/timesheet/self-study](https://amisapp.misa.vn/timesheet/self-study).  
**Ngày khảo sát:** 05/12/2026 · **Trạng thái:** hiện trạng quan sát qua tài khoản đã đăng nhập; không phải đặc tả DigiX.

> Đây là ứng dụng **AMIS Chấm công** (ca làm việc, dữ liệu chấm công và đơn liên quan), không phải timesheet ghi thời lượng theo dự án. Phân biệt **mục thấy ở menu/hướng dẫn** với **màn đã mở**. Chỉ xem, mở biểu mẫu rồi hủy; không lưu, duyệt, gửi, nhập khẩu, thay đổi cài đặt hay thử kết nối máy chấm công. Các khả năng AI, mobile, thiết bị, tính lương và tích hợp chỉ được ghi nhận từ UI/hướng dẫn, chưa chứng minh chạy đầu-cuối.

## 1. Bản đồ menu

| Nhóm | Các mục hiển thị |
| --- | --- |
| **Tổng quan** | Trung tâm AI, Báo cáo, Quy trình nghiệp vụ; lời nhắc từ AVA, Bắt đầu sử dụng, ô hỏi AVA và câu hỏi gợi ý về tuân thủ/đi muộn. |
| **Ca làm việc** | Danh mục ca; Phân ca chi tiết; Bảng phân ca tổng hợp; Đăng ký ca. |
| **Chấm công** | Bảng chấm công chi tiết; Bảng chấm công tổng hợp; Dữ liệu chấm công. |
| **Quản lý đơn** | Đơn xin nghỉ; Đăng ký đi muộn, về sớm; Đăng ký làm thêm; Đăng ký làm việc từ xa; Đề nghị đi công tác; Đề nghị cập nhật công; Đề nghị đổi ca; Phê duyệt chấm công; Bảng tổng hợp ngày nghỉ; Bảng tổng hợp làm thêm; Kế hoạch nghỉ phép. |
| **Báo cáo** | Tất cả báo cáo; Lịch gửi báo cáo định kỳ. |
| **Nhân viên** | Danh sách nhân viên dùng cho chấm công, lọc/tìm kiếm và một số thao tác dữ liệu. |

### Các màn đã mở

- **Danh mục ca:** tìm kiếm/lọc đơn vị, danh sách mã/tên/loại ca, giờ bắt đầu/kết thúc, khung chấm vào/ra, giờ nghỉ, ngày/giờ công, hệ số và trạng thái; có **Thêm**, **Thiết lập mặc định**, **Thêm bằng AI**. Biểu mẫu “Thêm mới ca làm việc” có thông tin chung, giờ/khung chấm công, tùy chọn nghỉ giữa ca, tính công, hệ số hưởng lương/nghỉ bù, điều kiện thiếu giờ vào/ra và tab thiết lập nâng cao. Chỉ mở rồi hủy.
- **Phân ca chi tiết:** danh sách bảng phân ca theo ca, thời gian, đơn vị, đối tượng và trạng thái; có **Thêm** và **Thêm bằng AI**. Màn đang rỗng khi khảo sát.
- **Bảng chấm công chi tiết:** tìm/lọc khoảng thời gian, đơn vị; danh sách tên bảng, hình thức chấm công, nơi áp dụng, nguồn tạo và trạng thái; có **Thêm**. Màn đang rỗng.
- **Dữ liệu chấm công:** tìm/lọc thời gian, đơn vị, **Nhập khẩu**; trường nguồn gồm mã/người chấm công, ngày giờ, múi giờ, tệp đính kèm, **nguồn dữ liệu**, tên máy, thời điểm đồng bộ, GPS, ảnh và ghi chú. UI có thông báo “Dữ liệu chấm công chỉ được lưu trữ tối đa 6 tháng” — **đây là thông báo của MISA, không phải chính sách lưu trữ đề xuất cho DigiX**. Màn đang rỗng.
- **Đơn xin nghỉ:** danh sách có người nộp/người nghỉ, thời gian, loại nghỉ, số ngày/giờ, người duyệt, người thay thế, tệp, trạng thái và quy trình duyệt; có tìm kiếm, **Thêm**, **Thêm bằng AI**, ô gợi ý AVA. Biểu mẫu mở được với người nộp, khoảng ngày, múi giờ, loại nghỉ, số ngày phép đã dùng/còn lại, lý do, người duyệt, người thay thế, trạng thái, tệp đính kèm, ghi chú/nhật ký; các trường bắt buộc có dấu `*`. Chỉ mở rồi hủy.
- **Đăng ký đi muộn, về sớm:** danh sách có ngày, ca, lý do, số phút đi muộn/về sớm theo đầu/giữa/cuối ca, người duyệt, tệp, trạng thái và quy trình duyệt; có **Thêm** và **Thêm bằng AI**. Màn đang rỗng.
- **Nhân viên:** tìm/lọc theo đơn vị/trạng thái; danh sách mã, tên, vị trí, khu vực, mã/ảnh chấm công, số ngày phép/công chuẩn, trạng thái lao động và quản lý. Có **Lấy lại dữ liệu**, **Nhập khẩu**; menu thêm có **Quản lý dữ liệu sử dụng**, **Thiết lập số ngày phép**, **Tải QR Code chấm công**. Không ghi thông tin cá nhân của bản ghi mẫu vào tài liệu.
- **Báo cáo:** tab **Tất cả báo cáo** có tìm kiếm; tab **Lịch gửi báo cáo định kỳ** có **Thêm lịch** và hiện chưa có lịch.

### Danh mục báo cáo nhìn thấy

1. Danh sách nhân viên chưa chấm công.
2. Danh sách nhân viên đi muộn, về sớm, nghỉ.
3. Danh sách nhân viên nghỉ dài ngày không có đơn.
4. Danh sách nhân viên nghỉ, làm thêm, đi công tác theo đơn.
5. Tổng hợp tình hình đi muộn, về sớm của nhân viên.
6. Thống kê tình hình đi làm, vắng mặt theo ca làm việc.
7. Tổng hợp tình hình nghỉ phép theo kế hoạch.
8. Tổng hợp số giờ làm việc của nhân viên.
9. Tổng hợp số giờ làm việc theo thời gian.
10. Danh sách nhân viên làm thêm giờ.
11. Phân tích tình hình làm thêm của phòng ban theo thời gian.
12. Tổng hợp tình hình làm thêm của nhân viên.
13. Danh sách nhân viên đi công tác.
14. Tổng hợp tình hình đi công tác của nhân viên.

Các báo cáo chỉ được **nhìn thấy tên**; không kiểm tra công thức, dữ liệu hay quyền xuất báo cáo.

## 2. Trang “Bắt đầu sử dụng” (`self-study`)

Trang hướng dẫn chia thành tám nhóm; các số `0/n` trên giao diện là tiến độ hướng dẫn tại tài khoản khảo sát, **không** phải bằng chứng tính năng chưa hoạt động:

| Bước | Mục được hướng dẫn |
| --- | --- |
| **1. Phân quyền người dùng** | Khai báo người dùng; phân quyền. |
| **2. Thiết lập hình thức chấm công** | Kết nối máy chấm công; tổng quan cách chấm công qua ứng dụng; nhận diện khuôn mặt, GPS, Wi‑Fi. |
| **3. Thiết lập ca** | Danh mục ca; phân ca chi tiết; phân ca tổng hợp. |
| **4. Thực hiện chấm công** | Nhân viên chấm công; lập/duyệt đơn nghỉ, công tác… |
| **5. Lập bảng công** | Bảng chấm công chi tiết; bảng tổng hợp, gửi xác nhận công và chuyển tính lương; theo dõi dữ liệu chấm công. |
| **6. Báo cáo** | Biểu đồ tổng quan; báo cáo chi tiết. |
| **7. Tiện ích khác** | Mẫu email, mẫu in phiếu công, mẫu văn bản, mẫu xuất khẩu. |
| **8. Thiết lập nâng cao** | Nhóm liên kết thấy được: thiết lập nhân viên; quy định chấm công/làm thêm/nghỉ/đi muộn về sớm/làm đơn; hình thức chấm công. Trang hiển thị `0/20` nhưng chỉ khảo sát tên bảy nhóm, **không suy diễn 20 cấu hình cụ thể**. |

Ngoài ra có giới thiệu phần mềm/mobile/kết nối ứng dụng khác; phim hướng dẫn, bài viết, học với giảng viên, trợ lý số AVA và các kênh hỗ trợ. Thanh bên của bộ AMIS có lối tới các ứng dụng khác; **không tính chúng là chức năng Chấm công**.

## 3. Giới hạn và lưu ý

- Trạng thái dùng thử hiển thị còn 14 ngày tại thời điểm khảo sát; quyền/tính năng có thể thay đổi.
- **Thêm bằng AI**, AVA và các lời nhắc chỉ được xác nhận là hiện trên giao diện; không đánh giá chất lượng, nguồn, quyền hoặc khả năng tự động thực hiện.
- Không thử thiết bị, xác thực khuôn mặt, GPS, Wi‑Fi, đồng bộ máy, quy trình duyệt, gửi xác nhận công, xuất/tính lương, lịch gửi báo cáo hoặc API.
- Dữ liệu định vị và ảnh/nhận diện khuôn mặt là nhạy cảm; tài liệu này không chứa dữ liệu người dùng hay cấu hình tài khoản khảo sát.
