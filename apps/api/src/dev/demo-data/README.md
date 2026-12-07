# Bộ dữ liệu giao diện demo

Seed này chỉ dùng cho môi trường local. Nó sử dụng các tài khoản synthetic `demo_a`/`demo_b` từ [demo-users](../demo-users/README.md), không sửa các ứng dụng ở tenant khác. Chạy `demo-users:seed` trước nếu chưa có tài khoản demo.

## Bật Chấm công trên Docker local

Đặt `APP_ENV=development` và `ATTENDANCE_ENABLED=true` trong `.env`, sau đó khởi động lại `api`, `web`, `web-app`. API sẽ áp dụng hai migration Chấm công khi khởi động. Seed không tự bật tính năng này.

## Xem trước và nạp dữ liệu

```sh
docker compose -f compose.yaml -f compose.dev.yaml exec -T -e DEMO_DATA_ENABLED=true api npm run demo:data:seed -- --showcase --dry-run
docker compose -f compose.yaml -f compose.dev.yaml exec -T -e DEMO_DATA_ENABLED=true api npm run demo:data:seed -- --showcase
```

`--dry-run` tạo dữ liệu trong một transaction rồi rollback. Lệnh có thể chạy lại: mã demo và khóa nghiệp vụ được dùng để bỏ qua bản ghi đã có. Seed bị chặn khi `APP_ENV`, `DEPLOY_ENV`, `ENVIRONMENT` hoặc `DIGIX_ENV` là production.

| App trong `demo_a` | Dữ liệu giao diện |
| --- | --- |
| `erp-a` | 10 vật tư; yêu cầu mua ở trạng thái nháp, đã gửi, đã duyệt, từ chối; 1 phiếu nhập và tồn kho từ phiếu nhập. |
| `crm-a` | 8 khách hàng, 8 liên hệ và 8 cơ hội ở các giai đoạn mới, đủ điều kiện, đề xuất, thành công. |
| `hr-showcase` | 12 nhân viên với trạng thái khác nhau; 5 hồ sơ liên kết tài khoản demo; phân công; 2 kỳ lương, quy tắc bản duyệt và bản nháp, đầu vào, bảng lương đã duyệt và bản nháp có dòng thiếu dữ liệu. |
| `hr-showcase` khi bật Chấm công | Ca làm việc ngày trước, hôm nay và ngày tới; phân ca, sự kiện vào/ra, đơn ở nhiều trạng thái và kỳ công đang mở. |

`crm-b` được tạo trong `demo_b` để xem phạm vi tenant riêng. Các email hồ sơ demo dùng miền `example.test`. Quy tắc lương là **MẪU THỬ** để dựng giao diện; các con số không phải chính sách lương hay thuế thực tế. Không có lệnh thanh toán hoặc trả lương nào được thực hiện.

Đăng nhập bằng tài khoản `admin.a` để xem cả ba app trong `demo_a`. Mật khẩu nằm trong kho secret ngoài repository do công cụ `demo-users` quản lý; không ghi mật khẩu vào tài liệu hoặc seed. Dữ liệu Chấm công local nằm cùng app `hr-showcase` với Employee nên dùng nguồn Employee nội bộ, không cần tạo quyền chia sẻ C2 sang app khác.
