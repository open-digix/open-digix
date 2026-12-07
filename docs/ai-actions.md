# Thao tác ứng dụng qua trợ lý AI

Phiên bản đầu tiên chỉ hỗ trợ **tạo một khách hàng CRM**. Tại trợ lý của ứng dụng,
nhập yêu cầu có tên và mã khách hàng, chọn **Xem trước tạo khách hàng**, kiểm tra
hai trường, rồi chọn **Xác nhận tạo**. Gửi câu hỏi thông thường không ghi dữ liệu.

- Server lấy tenant, ứng dụng và thành viên từ phiên đăng nhập; yêu cầu đồng thời
  quyền `ai.ask` và `crm.customers.customers.create`, cùng chính sách AI cho phép
  gửi dữ liệu runtime. Quyền được kiểm tra lại khi xác nhận.
- Model chỉ trích xuất hai trường dữ liệu; đầu ra được kiểm tra bằng cùng bộ
  kiểm tra của API CRM. Không có quyền truy cập database hoặc tự chọn endpoint.
- Bản xem trước được ký, ràng buộc với người dùng/ứng dụng và hết hạn sau 5 phút.
  Mã thao tác được dùng làm khóa idempotency của CRM để tránh tạo hai lần khi gửi lại.
- Log audit ghi người yêu cầu và kết quả preview/confirm, không lưu nội dung
  yêu cầu hoặc dữ liệu khách hàng vào metadata.
- Chưa có sửa, xoá hàng loạt hoặc hoàn tác: các API CRM hiện không cung cấp
  các thao tác tương ứng. Tạo khách hàng không có nút hoàn tác; cần kiểm tra
  kỹ bản xem trước trước khi xác nhận.
