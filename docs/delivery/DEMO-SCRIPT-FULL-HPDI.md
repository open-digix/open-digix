# Kịch bản demo DigiX/HPDI: Builder, phân quyền, ERP, CRM và AI

Tài liệu này là kịch bản demo hoàn chỉnh cho môi trường local.
Người trình bày chỉ cần chuẩn bị Docker, tạo tài khoản demo, chạy seed và đi theo thứ tự các màn hình bên dưới.

Mục tiêu của buổi demo:

- Cho thấy Builder tạo ra ứng dụng có page, component, role và permission.
- Cho thấy dữ liệu nghiệp vụ ERP/CRM chạy qua API/Gateway và bị giới hạn theo tenant, app và role.
- Cho thấy AI chỉ trả lời từ nguồn được phép đọc, có citation và trả `no_evidence` khi không đủ căn cứ.
- Cho thấy AI Builder và Trợ lý AI runtime là hai quyền độc lập.
- Cho thấy người dùng không có quyền không thể nhìn thấy hoặc thao tác vượt phạm vi.

## 1. Chuẩn bị trước buổi demo

### 1.1. Khởi động hệ thống

Chọn **một** trong hai chế độ dưới đây tại thư mục repository.

#### Chế độ thường — AI tắt

Dùng khi chỉ demo Builder, phân quyền và nghiệp vụ ERP/CRM:

```powershell
docker compose -f compose.yaml -f compose.dev.yaml up -d --build --wait
```

Ở chế độ này `AI_ENABLED=false`, không cần API key AI và không kỳ vọng Trợ lý AI gọi provider thật.

#### Chế độ demo AI — AI bật

Trước khi chạy, cấu hình `AI_ENABLED=true`, provider, model, account ID và API key theo mục [1.4. Cấu hình API key cho AI](#14-cấu-hình-api-key-cho-ai). Sau đó chạy:

```powershell
docker compose -f compose.yaml -f compose.dev.yaml `
  -f compose.ai.yaml -f compose.ai-secret.yaml `
  --profile ai-worker up -d --build --wait
```

Nếu API key nằm trực tiếp trong `.env`, bỏ `-f compose.ai-secret.yaml`. Nếu API key nằm trong file secret, bắt buộc dùng `compose.ai-secret.yaml` và không đặt `AI_API_KEY` cùng lúc.

Kiểm tra các service chính đều `healthy`:

```powershell
docker compose ps
```

Mở:

- Web quản trị/Builder: `http://localhost:3000`
- Web ứng dụng: `http://localhost:3002`
- Keycloak chỉ dùng khi cần kiểm tra đăng nhập: `http://localhost:8080`

### 1.2. Tạo tài khoản và mật khẩu demo

Mật khẩu được lưu ngoài repository, không commit vào Git:

```powershell
New-Item -ItemType Directory -Force "D:\open-digix-test\secrets-local"

$env:DEMO_USERS_ENABLED = "true"
$env:DEMO_USERS_SECRET_DIR = "D:/open-digix-test/secrets-local"

docker compose --profile demo run --rm --build demo-users
Get-Content "D:\open-digix-test\secrets-local\demo-users.json"
```

Tài khoản được tạo:

| Tenant   | Tài khoản     | Vai trò demo                                | Mục đích                                 |
| -------- | ------------- | ------------------------------------------- | ---------------------------------------- |
| `demo_a` | `admin.a`     | Quản trị tenant, Builder designer/publisher | Quản trị app và phân quyền               |
| `demo_a` | `buyer.a`     | `buyer`                                     | Tạo và gửi yêu cầu mua hàng              |
| `demo_a` | `approver.a`  | `approver`                                  | Duyệt hoặc từ chối yêu cầu               |
| `demo_a` | `warehouse.a` | `warehouse`                                 | Nhập kho và xem tồn kho                  |
| `demo_a` | `sales.a`     | `sales`                                     | Quản lý khách hàng và cơ hội             |
| `demo_a` | `viewer.a`    | Không có app role                           | Kiểm thử âm                              |
| `demo_b` | `admin.b`     | Quản trị tenant, Builder designer/publisher | Kiểm tra cô lập tenant                   |
| `demo_b` | `sales.b`     | `sales` trên `crm-b`                        | Kiểm tra không đọc được dữ liệu tenant A |

### 1.3. Tạo app và dữ liệu demo tự động

Không cần tự tạo app hoặc tự gán role. Seed sẽ tạo:

- `erp-a` và `crm-a` trong `demo_a`.
- `crm-b` trong `demo_b`.
- Published version, feature, page, component và role tương ứng.
- Dữ liệu vật tư, yêu cầu mua hàng, phiếu nhập, tồn kho, khách hàng, liên hệ và cơ hội.

Chạy dry-run trước:

```powershell
$env:DEMO_DATA_ENABLED = "true"

docker compose --profile demo run --rm --build demo-data `
  sh -c "node dist/database/migrate.js && exec node dist/dev/demo-data/seed-cli.js --dry-run"
```

Nếu kết quả hợp lệ, seed thật:

```powershell
docker compose --profile demo run --rm --build demo-data
```

Kết quả mong đợi:

```text
materials=3, purchase_requests=1, receipts=1,
customers=1, contacts=1, opportunities=1
```

Seed có thể chạy lại. Dữ liệu demo không bị tạo trùng theo mã demo. Nếu app đã có published version, seed giữ nguyên version hiện tại; muốn có đúng cấu hình mẫu từ đầu thì reset database local trước khi chạy.

### 1.4. Cấu hình API key cho AI

AI mặc định **tắt**. Seed app và dữ liệu không tự bật provider hoặc tự gửi dữ liệu ra ngoài. Muốn demo AI thật, cần thêm `compose.ai.yaml` và cấu hình đủ provider, model, dimensions, approval và API key.

Các biến bắt buộc khi bật Cloudflare AI:

```env
AI_ENABLED=true
AI_PROVIDER=cloudflare
AI_PROVIDER_APPROVED=true
AI_CLOUDFLARE_ACCOUNT_ID=<32-ký-tự-hex>
AI_EMBEDDING_MODEL=@cf/baai/bge-m3
AI_INFERENCE_MODEL=@cf/aisingapore/gemma-sea-lion-v4-27b-it
AI_EMBEDDING_DIMENSIONS=1024
```

Có hai cách cấp API key.

#### Cách A — API key nằm trong `.env` local

Thêm vào `.env` local, tuyệt đối không commit file này:

```env
AI_API_KEY=<cloudflare-api-key>
AI_API_KEY_FILE_HOST=
```

Chạy stack AI:

```powershell
docker compose -f compose.yaml -f compose.ai.yaml `
  --profile ai-worker up -d --build --wait
```

Không dùng thêm `compose.ai-secret.yaml` trong cách này. Không chạy `docker compose config` hoặc lệnh debug có thể in toàn bộ environment khi key đang nằm trong `.env`.

#### Cách B — API key nằm trong file secret ngoài repository (khuyến nghị)

Tạo file chỉ chứa API key, không thêm dấu ngoặc kép:

```powershell
New-Item -ItemType Directory -Force "D:\open-digix-test\secrets-local"
Set-Content -NoNewline `
  "D:\open-digix-test\secrets-local\cloudflare-ai.key" `
  "<cloudflare-api-key>"
```

Trong `.env` local đặt:

```env
AI_API_KEY=
AI_API_KEY_FILE_HOST=D:/open-digix-test/secrets-local/cloudflare-ai.key
```

Chạy đủ ba file Compose:

```powershell
docker compose -f compose.yaml -f compose.ai.yaml -f compose.ai-secret.yaml `
  --profile ai-worker up -d --build --wait
```

`compose.ai-secret.yaml` mount file host vào `/run/secrets/ai_api_key`; API và `ai-index-worker` đọc qua `AI_API_KEY_FILE`. Không được đặt đồng thời `AI_API_KEY` và `AI_API_KEY_FILE`. Không commit file key, không đưa key vào prompt, log hoặc ảnh chụp màn hình.

Kiểm tra mà không in secret:

```powershell
docker compose -f compose.yaml -f compose.ai.yaml -f compose.ai-secret.yaml ps
docker compose -f compose.yaml -f compose.ai.yaml -f compose.ai-secret.yaml logs --tail=100 api ai-index-worker
```

Nếu key hoặc một biến bắt buộc sai, API sẽ fail healthcheck và `web`/`gateway` có thể báo lỗi dependency theo. Đây là lỗi cấu hình AI, không phải lỗi giao diện web.

## 2. Bối cảnh demo cần nói trước

Có thể mở đầu bằng câu sau:

> DigiX cho phép quản trị viên tạo ứng dụng bằng Builder. Mỗi app có cấu hình, page, component, role và permission riêng. Dữ liệu nghiệp vụ được giới hạn theo tenant và app. Trợ lý AI chỉ trả lời từ nguồn mà người dùng hiện tại được phép đọc; AI không tự thực hiện thao tác.

Nhấn mạnh ba lớp quyền:

1. **Quyền vào app**: người dùng có membership và app role.
2. **Quyền nghiệp vụ**: ví dụ `materials.read`, `requests.approve`, `inventory.stock.read`.
3. **Quyền AI**: `ai.ask` cho Trợ lý AI runtime; quyền sửa Builder dùng cho thao tác thiết kế và AI Builder.

## 3. Kịch bản chính đề xuất

### Bước 1 — `admin.a`: kiểm tra app đã được seed

Đăng nhập bằng tài khoản `admin.a`.

1. Vào **Ứng dụng** hoặc **Thiết kế ứng dụng**.
2. Mở `ERP Demo`/`erp-a`.
3. Kiểm tra các page:
   - Vật tư.
   - Yêu cầu mua hàng.
   - Kho và nhập hàng.
4. Mở tab **Vai trò** và kiểm tra:
   - Người mua: `buyer`.
   - Người duyệt: `approver`.
   - Thủ kho: `warehouse`.
   - Kinh doanh: `sales`.
5. Mở tab **Thành viên** và cho thấy các tài khoản được gán đúng role.
6. Mở tab **Xuất bản** để chứng minh app đang chạy từ published version.

Kết quả cần nói:

> Cấu hình Builder là nguồn định nghĩa app. Published version là snapshot dùng cho runtime; dữ liệu nghiệp vụ không thuộc riêng một version.

### Bước 2 — `buyer.a`: xem vật tư và tạo yêu cầu

Đăng nhập `buyer.a`, mở `erp-a`.

1. Vào **Vật tư**.
2. Kiểm tra các mã:
   - `VT-DEMO-01` — Laptop văn phòng.
   - `VT-DEMO-02` — Màn hình 24 inch.
   - `VT-DEMO-03` — Bàn phím không dây.
3. Vào **Yêu cầu mua hàng**.
4. Tạo yêu cầu mới, chọn laptop và màn hình.
5. Gửi yêu cầu để chờ duyệt.

Kết quả cần nói:

> Buyer có quyền xem vật tư, tạo và gửi yêu cầu nhưng không có quyền duyệt yêu cầu của chính mình.

### Bước 3 — `approver.a`: phê duyệt

Đăng nhập `approver.a`.

1. Mở yêu cầu đang chờ duyệt.
2. Chọn **Phê duyệt**.
3. Kiểm tra trạng thái chuyển sang `approved`.
4. Thử tìm nút tạo yêu cầu mới hoặc sửa yêu cầu để minh họa quyền bị giới hạn.

Kết quả cần nói:

> Approver chỉ được thực hiện thao tác được cấp. Backend vẫn kiểm tra permission, không phụ thuộc vào việc frontend có ẩn nút hay không.

### Bước 4 — `warehouse.a`: nhập kho và xem tồn

Đăng nhập `warehouse.a`.

1. Mở yêu cầu đã được duyệt.
2. Tạo hoặc xác nhận phiếu nhập.
3. Mở **Tồn kho**.
4. Đối soát số lượng seed:
   - Laptop: 2.
   - Màn hình: 4.

Kết quả cần nói:

> Luồng mua hàng đi qua nhiều vai trò nhưng cùng bị giới hạn bởi tenant, application và permission hiện hành.

### Bước 5 — `sales.a`: CRM

Đăng nhập `sales.a`, mở `crm-a`.

1. Mở **Khách hàng**.
2. Tìm `KH-DEMO-01`.
3. Kiểm tra liên hệ `contact.demo@example.test`.
4. Mở cơ hội `Cơ hội triển khai HPDI`.
5. Chuyển cơ hội sang giai đoạn kế tiếp.

Kết quả cần nói:

> CRM dùng cùng Builder và cùng cơ chế permission, nhưng dữ liệu CRM được scope riêng theo app CRM.

## 4. Kịch bản Trợ lý AI runtime

### 4.1. Chuẩn bị nguồn AI

AI runtime cần đủ các điều kiện sau:

1. Provider AI đã được cấu hình và được phê duyệt trong `.env`.
2. Chính sách gửi dữ liệu của tenant đã bật.
3. Trong Builder, tab **Trợ lý AI**, bật đúng các nguồn muốn demo:
   - **Cấu hình đã xuất bản**: page, feature, role, permission, component và workflow trong published config.
   - **Dữ liệu nghiệp vụ động**: vật tư, yêu cầu mua hàng, phiếu nhập, tồn kho, khách hàng, cơ hội trong phạm vi permission.
   - **Tệp nguồn**: tài liệu `.txt` đã upload, cấp role đọc và index thành công.
4. Nguồn phải hiển thị trạng thái **Đã lập chỉ mục**.
5. Role dùng để hỏi phải có `ai.ask`; role quản trị nguồn cần quyền quản lý nguồn tương ứng.

Lưu ý: seed tạo app và dữ liệu nghiệp vụ, nhưng không tự bật egress provider hoặc tự đưa file vào nguồn AI. Đây là bước có chủ ý để tránh gửi dữ liệu tenant ra provider ngoài chính sách.

### 4.2. Hỏi về cấu hình app

Trong `erp-a`, mở **Trợ lý AI** và hỏi:

```text
Ứng dụng này có những vai trò và chức năng gì?
```

Kỳ vọng:

- Có câu trả lời tiếng Việt.
- Có citation `Published configuration`.
- Citation hiển thị đúng app và published version.
- Không lộ permission ID kỹ thuật nếu UI đã có nhãn tiếng Việt.

### 4.3. Hỏi về dữ liệu nghiệp vụ

Hỏi:

```text
Hãy liệt kê các vật tư hiện có.
```

Kỳ vọng:

- Có `VT-DEMO-01`, `VT-DEMO-02`, `VT-DEMO-03`.
- Citation loại `runtime_data`.
- Dữ liệu khớp màn hình Vật tư.

Hỏi tiếp:

```text
Tồn kho hiện tại của laptop và màn hình là bao nhiêu?
```

Kỳ vọng:

- Laptop: 2.
- Màn hình: 4.
- Có citation dữ liệu nghiệp vụ.

### 4.4. Hỏi khi không có bằng chứng

Hỏi một câu không có trong nguồn:

```text
Chính sách thưởng tháng này của công ty là gì?
```

Kỳ vọng:

- AI trả trạng thái **Chưa tìm thấy thông tin phù hợp** hoặc `no_evidence`.
- Không tự bịa câu trả lời.
- UI hướng dẫn người dùng hỏi cụ thể hơn hoặc bổ sung nguồn.

Giải thích:

> `no_evidence` không có nghĩa provider hỏng. Nó nghĩa là nguồn hiện tại không có bằng chứng được phép đọc để trả lời.

### 4.5. Kiểm thử quyền AI

Đăng nhập bằng user không có `ai.ask` hoặc không có quyền đọc nguồn:

- Nút Trợ lý AI bị ẩn hoặc hiển thị trạng thái không khả dụng.
- Sidebar nguồn không hiển thị nguồn đã bị thu hồi/quyền đọc không còn.
- Nếu gọi trực tiếp API, backend trả lỗi quyền hoặc lọc nguồn thành `no_evidence`.
- Không được nhìn thấy nội dung chunk hoặc citation ngoài quyền.

## 5. Kịch bản AI Builder

Đăng nhập `admin.a`, mở một bản nháp Builder.

1. Kiểm tra tài khoản có quyền sửa bản nháp Builder.
2. Bấm **Gợi ý bằng AI**.
3. Kiểm tra AI trả suggestion dạng cấu hình hợp lệ và có citation.
4. Mở phần diff/preview.
5. Chỉ bấm **Áp dụng** khi đã kiểm tra thay đổi.
6. Kiểm tra thay đổi mới chỉ nằm trong draft.
7. Không bấm hoặc không cho phép AI tự publish.

Phân biệt quyền:

| Chức năng                   | Quyền chính                          | Có phụ thuộc quyền kia không?          |
| --------------------------- | ------------------------------------ | -------------------------------------- |
| Trợ lý AI trong app         | `ai.ask` + quyền đọc nguồn           | Không phụ thuộc Builder AI             |
| Gợi ý bằng AI trong Builder | `app.draft.write` + scope app/tenant | Không dùng để cấp quyền Trợ lý runtime |
| Quản lý nguồn AI            | Quyền quản lý nguồn                  | Không tự cấp quyền hỏi AI              |

Kịch bản kiểm thử conflict:

1. Mở cùng một draft ở hai cửa sổ.
2. Gửi gợi ý AI ở cửa sổ A.
3. Sửa và lưu draft ở cửa sổ B.
4. Áp dụng suggestion ở cửa sổ A.

Kỳ vọng: hệ thống trả conflict `409`, không ghi đè thay đổi mới hơn.

## 6. Kịch bản cô lập tenant

Đăng nhập `admin.b` hoặc `sales.b` và mở `crm-b`.

Kỳ vọng:

- Có app `crm-b`.
- Có role `sales` cho `sales.b`.
- Không thấy `KH-DEMO-01` hoặc dữ liệu ERP của `demo_a`.
- Không thể dùng citation hoặc API để đọc dữ liệu tenant A.

Đây là phần quan trọng để chứng minh hệ thống không chỉ ẩn dữ liệu bằng frontend mà còn kiểm tra scope ở backend.

## 7. Kịch bản lỗi nên chuẩn bị

| Tình huống                         | Kỳ vọng hiển thị                                    |
| ---------------------------------- | --------------------------------------------------- |
| Chưa bật AI provider               | AI báo provider/policy chưa sẵn sàng                |
| Chưa có published version          | Không cho chọn nguồn cấu hình                       |
| Nguồn đang chờ index               | Hiển thị trạng thái chờ index, chưa dùng để trả lời |
| Nguồn bị thu hồi                   | Ẩn khỏi sidebar và không còn citation               |
| Không có quyền đọc nguồn           | Không lộ metadata/chunk, trả `no_evidence`          |
| Không có bằng chứng                | Hiển thị “Chưa tìm thấy thông tin phù hợp”          |
| Không có `app.draft.write`         | Không cho dùng AI Builder                           |
| Draft thay đổi trong lúc xử lý     | Trả conflict `409`, không ghi đè draft              |
| User tenant B gọi dữ liệu tenant A | Từ chối hoặc trả kết quả rỗng theo policy           |

## 8. Phần kết luận khi trình bày

Có thể chốt demo bằng các ý sau:

1. Builder tạo app từ catalog chung nhưng mỗi app có cấu hình và quyền riêng.
2. Dữ liệu nghiệp vụ được seed độc lập với published version, nên publish version mới không làm mất dữ liệu cũ.
3. Runtime kiểm tra tenant, app, published version, role, permission và quyền đọc nguồn trước khi trả lời.
4. AI Builder chỉ tạo suggestion cho draft; không tự publish và không sửa dữ liệu nghiệp vụ thật.
5. Khi không có evidence, hệ thống trả `no_evidence` thay vì suy diễn.
6. Tenant isolation được kiểm tra ở backend, không chỉ ở giao diện.

## 9. Xử lý sự cố nhanh

### Seed báo thiếu tài khoản

Chạy lại:

```powershell
$env:DEMO_USERS_ENABLED = "true"
$env:DEMO_USERS_SECRET_DIR = "D:/open-digix-test/secrets-local"
docker compose --profile demo run --rm --build demo-users
```

### Seed báo app đã tồn tại nhưng không đúng giao diện

Seed không ghi đè published version cũ. Với database local không cần giữ dữ liệu, reset volume theo quy trình của team rồi chạy lại `demo-users` và `demo-data`.

### AI trả `no_evidence`

Kiểm tra lần lượt:

1. Provider có bật và có key hợp lệ không.
2. Chính sách egress tenant có bật loại nguồn cần dùng không.
3. Role user có `ai.ask` và quyền đọc nguồn không.
4. Nguồn đã publish, cấp quyền và index thành công chưa.
5. Câu hỏi có thực sự nằm trong dữ liệu đã seed không.

### Không muốn ghi dữ liệu khi chuẩn bị demo

Luôn chạy `--dry-run` trước. Dry-run mở transaction rồi rollback, không tạo app, role hoặc nghiệp vụ mới.
