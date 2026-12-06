<!--
Copyright 2026 DigiX Lab

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
-->

# Kịch bản demo HPDI: ERP và CRM

Tài liệu này chuẩn bị dữ liệu synthetic và kịch bản trình diễn cho nhánh hiện tại. Dữ liệu được seed trực tiếp vào PostgreSQL local để demo nhanh; các thao tác nghiệp vụ sau đó nên thực hiện qua giao diện để thể hiện đúng luồng quyền và API.

## Phạm vi

Script tạo dữ liệu cho tenant `demo_a`, app ERP `erp-a` và app CRM `crm-a` ở published version mới nhất:

- 3 vật tư: `VT-DEMO-01`, `VT-DEMO-02`, `VT-DEMO-03`.
- 1 yêu cầu mua hàng đã duyệt, gồm laptop số lượng 2 và màn hình số lượng 4.
- 1 phiếu nhập tương ứng để minh họa tồn kho.
- 1 khách hàng `KH-DEMO-01`, 1 liên hệ và 1 cơ hội bán hàng ở giai đoạn mới.

Script không xóa dữ liệu, không chạy trong production và có thể chạy lại an toàn theo các mã demo. Nếu app chưa có, script sẽ tạo cấu hình app, published version, role và gán role trước khi seed dữ liệu nghiệp vụ.

## Chuẩn bị

1. Chạy stack local và chờ `api`, `gateway`, `web`, `web-app` healthy.

### Tạo và lấy mật khẩu tài khoản demo

Mật khẩu được sinh tự động và lưu ngoài repository. Không đặt mật khẩu vào Git hoặc gửi lên provider.

```powershell
New-Item -ItemType Directory -Force "D:\open-digix-test\secrets-local"

$env:DEMO_USERS_ENABLED = "true"
$env:DEMO_USERS_SECRET_DIR = "D:/open-digix-test/secrets-local"
```

Chạy seed tài khoản:

```powershell
docker compose --profile demo run --rm --build demo-users
```

Xem thông tin đăng nhập:

```powershell
Get-Content "D:\open-digix-test\secrets-local\demo-users.json"
```

File `demo-users.json` chứa mật khẩu của `admin.a`, `buyer.a`, `approver.a`, `warehouse.a`, `sales.a`, `viewer.a` và các tài khoản tenant B. Giữ file này ở máy local.

Không cần tự tạo app, publish app hoặc chạy `demo-users-assign` cho luồng seed trọn gói. Script `demo-data` sẽ dùng membership đã được `demo-users` tạo để gán role ứng dụng.

Trong PowerShell bật cờ seed dữ liệu nghiệp vụ:

```powershell
$env:DEMO_DATA_ENABLED = "true"
```

## Chạy seed trọn gói

Ở lần chạy thật, `demo-data` thực hiện theo thứ tự:

1. Tìm hoặc tạo tenant/app `erp-a` và `crm-a` trong tenant `demo_a`.
2. Nếu app chưa có published version, tạo cấu hình `v2.5` gồm feature, page, component và role demo rồi publish trực tiếp cho môi trường local.
3. Tạo role `buyer`, `approver`, `warehouse`, `sales` cùng quyền tương ứng; gán `admin.a` vào role `designer` và `publisher`.
4. Gán role nghiệp vụ cho `buyer.a`, `approver.a`, `warehouse.a`, `sales.a`.
5. Tạo `crm-b` trong tenant `demo_b`, gán `admin.b` vào role `designer`/`publisher` và `sales.b` vào role `sales` để demo tenant isolation.
6. Seed vật tư, yêu cầu mua hàng, phiếu nhập, tồn kho, khách hàng, liên hệ và cơ hội bán hàng cho `demo_a`.

Nếu app đã có published version, script giữ nguyên version đó và không ghi đè cấu hình hiện tại; script chỉ bổ sung role/gán role còn thiếu và dữ liệu demo chưa có. Muốn có đúng cấu hình mẫu từ đầu, hãy reset database local trước khi chạy.

Xem trước, không ghi dữ liệu:

```powershell
docker compose --profile demo run --rm demo-data sh -c "node dist/database/migrate.js && exec node dist/dev/demo-data/seed-cli.js --dry-run"
```

Thực thi:

```powershell
docker compose --profile demo run --rm demo-data
```

Hoặc dùng Makefile trong môi trường dev:

```powershell
make demo-data-seed ARGS="--dry-run"
make demo-data-seed
```

Kết quả phải có `materials=3`, `purchase_requests=1`, `receipts=1`, `customers=1` ở lần chạy đầu. Lần chạy sau có thể báo số lượng bản ghi hiện có nhưng không tạo bản ghi trùng.

Nếu tenant không tồn tại, tài khoản demo chưa được seed hoặc seed bị bật trong production, script dừng với lỗi rõ ràng. App mới được tạo trong seed là dữ liệu synthetic cho local demo; không dùng script này để xóa hoặc thay đổi dữ liệu thật.

## Kịch bản trình diễn theo tài khoản

### 1. `admin.a` — quản trị và phân quyền

- Mở Builder, cho thấy app ERP/CRM đã publish và các role `buyer`, `approver`, `warehouse`, `sales`.
- Mở tab thành viên để cho thấy từng tài khoản được gán đúng role.
- Nếu có AI, mở nguồn cấu hình/runtime và giải thích citation theo published version.

### 2. `buyer.a` — tạo yêu cầu mua hàng

- Mở `erp-a`.
- Vào danh sách vật tư, kiểm tra ba mã `VT-DEMO-*`.
- Tạo một yêu cầu mua hàng mới, chọn laptop và số lượng, sau đó gửi duyệt.
- Kỳ vọng: buyer không có nút phê duyệt.

### 3. `approver.a` — phê duyệt

- Đăng nhập tài khoản approver.
- Mở yêu cầu đang chờ duyệt.
- Phê duyệt và kiểm tra trạng thái chuyển sang `approved`.
- Kỳ vọng: approver không được tạo hoặc sửa tùy ý yêu cầu nếu UI/API không cấp quyền tương ứng.

### 4. `warehouse.a` — nhập kho và đối soát

- Mở yêu cầu đã duyệt.
- Tạo/xác nhận phiếu nhập theo số lượng đã duyệt.
- Mở tồn kho và đối soát số lượng laptop 2, màn hình 4 từ dữ liệu seed.

### 5. `sales.a` — CRM

- Mở `crm-a`.
- Kiểm tra khách hàng `KH-DEMO-01`, liên hệ `contact.demo@example.test` và cơ hội `Cơ hội triển khai HPDI`.
- Chuyển cơ hội từ `new` sang giai đoạn kế tiếp.

### 6. `viewer.a` — kiểm thử âm

- Đăng nhập viewer.
- Thử mở app hoặc thực hiện thao tác ngoài quyền được cấp.
- Kỳ vọng: UI ẩn thao tác không được phép và API trả lỗi quyền; không được nhìn thấy dữ liệu tenant khác.

### 7. `admin.b`/`sales.b` — tenant isolation

- Đăng nhập tenant B.
- Mở `crm-b`.
- Kỳ vọng: không thấy `KH-DEMO-01`, vật tư hay yêu cầu của `demo_a`.

## Lưu ý khi demo

- Seed trực tiếp DB chỉ là bước chuẩn bị dữ liệu. Nó không thay thế việc trình diễn audit, permission guard và Gateway; các bước thay đổi trạng thái phải đi qua UI/API.
- Nếu muốn demo AI, cần bật provider/egress policy và index nguồn sau khi publish. Khi không có evidence phù hợp, câu trả lời đúng là `no_evidence`.
- Tài khoản và dữ liệu trên chỉ dùng local synthetic. Không sao chép secret hoặc dữ liệu thật vào commit, prompt hay provider.
- Muốn làm lại từ đầu, dùng project Compose local riêng và reset volume theo quy trình đã có; không dùng script này để xóa dữ liệu.

## Phạm vi chưa bao gồm

Chấm công, nhân sự mở rộng và tính lương cần các migration/module tương ứng đã được merge. Script hiện tại chỉ seed ERP/CRM vì đó là phần schema đang có trong main; khi module HPDI được publish, có thể bổ sung seed riêng theo cùng mẫu mà không trộn dữ liệu giữa các app.
