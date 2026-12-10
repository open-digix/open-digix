# Hướng dẫn tạo ứng dụng trong DigiX Lab

Hướng dẫn này dành cho người thiết kế ứng dụng trong một doanh nghiệp (tenant), sử dụng giao diện Builder hiện có. Để bắt đầu, đăng nhập và chọn đúng doanh nghiệp; tài khoản cần vai trò **Thiết kế** (`designer`) hoặc **Quản trị doanh nghiệp** (`tenant_admin`). Việc **xuất bản** yêu cầu quyền riêng trong ứng dụng.

## Tạo bản nháp

1. Mở **Thiết kế ứng dụng** (`/builder`) và chọn **Tạo ứng dụng mới**.
2. Chọn một lối vào: **Bắt đầu với ERP**, **Bắt đầu với CRM** hoặc **Tạo từ trống**. ERP/CRM chỉ gợi ý chức năng ban đầu, không khóa loại ứng dụng.
3. Ở bước **Lựa chọn chức năng nghiệp vụ**, chọn các chức năng cần dùng. Chỉ những chức năng được hệ thống hỗ trợ mới có thể chọn; xem thông tin tài nguyên, hành động và phụ thuộc của từng chức năng trước khi tiếp tục.
4. Nhập **Tên ứng dụng** và **Mã ứng dụng**, rồi bấm **Lưu bản nháp**. Mã phải duy nhất trong doanh nghiệp, dài 2–64 ký tự, bắt đầu bằng chữ thường không dấu. Nếu trùng hoặc sai định dạng, chỉnh mã theo thông báo trên màn hình.

## Hoàn thiện và xuất bản

1. Trong trang thiết kế vừa mở, kiểm tra các thẻ **Chức năng**, **Vai trò** và **Trang & menu**; điều chỉnh quyền, trang và thành phần theo nhu cầu, rồi lưu bản nháp. Nếu có cảnh báo chức năng ở bước tạo chưa lưu được, chọn lại tại thẻ **Chức năng** và bấm **Lưu**.
2. Mở thẻ **Xem trước** để kiểm tra giao diện trước khi phát hành.
3. Mở thẻ **Xuất bản**. Làm theo danh sách kiểm tra: mục nào báo **Thiếu** có nút **Đi tới sửa** hoặc **Lưu bản nháp**. Khi đủ điều kiện và có quyền, bấm **Xuất bản phiên bản …** rồi xác nhận.
4. Quay lại **Ứng dụng** (`/apps`) để mở ứng dụng đã xuất bản. Quản trị doanh nghiệp có thể dùng thẻ **Thành viên** trong Builder để gán vai trò ứng dụng cho người cần sử dụng.

**Lưu ý:** Lưu bản nháp chưa làm ứng dụng sẵn sàng cho người dùng cuối. Chức năng hiển thị và thao tác trong ứng dụng phụ thuộc vào cấu hình đã xuất bản và quyền được cấp. Trợ lý AI là tùy chọn, mặc định tắt; không cần bật AI để tạo hoặc dùng các chức năng H/P/D.

Xem thêm [hợp đồng dữ liệu Builder](../engineering/builder/DigiX%20Lab%20-%20H%E1%BB%A3p%20%C4%91%E1%BB%93ng%20d%E1%BB%AF%20li%E1%BB%87u%20Builder.md) nếu cần tìm hiểu cấu hình ứng dụng ở mức kỹ thuật.
