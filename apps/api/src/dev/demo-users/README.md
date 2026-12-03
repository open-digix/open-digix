# Demo Users Seed, Assign & Verify (F10a)

Bộ script tạo danh tính synthetic (Keycloak + PostgreSQL) và cấp quyền theo ứng dụng qua API quản trị cho kịch bản nghiệm thu F10 trên môi trường local/CI riêng.

> **Cảnh báo an toàn:**
> - **Không** chạy trên production. Hàng rào không dựa vào `NODE_ENV` (image API luôn đặt `NODE_ENV=production`, cả ở local) mà kiểm tra danh tính môi trường trước khi đọc secret hay ghi dữ liệu:
>   - từ chối khi `APP_ENV`, `DEPLOY_ENV`, `ENVIRONMENT` hoặc `DIGIX_ENV` là `production`/`prod`;
>   - bắt buộc `OIDC_ISSUER` trỏ tới `localhost`/`127.0.0.1`/`::1` (production dùng tên miền thật);
>   - `DB_HOST`, `KEYCLOAK_INTERNAL_URL`, `DEMO_API_BASE_URL`, `GATEWAY_URL` chỉ được là `localhost`, `127.0.0.1`, `::1`, `db`, `keycloak`, `gateway`, `host.docker.internal`.
>   - Service Compose `demo-users` không ép `NODE_ENV`.
> - Email của user demo phải gắn với đúng một identity (mọi issuer); trùng email → `mismatch` ở seed và dừng ở assign.
> - User Keycloak đã có mà file secret thiếu mật khẩu → `mismatch` (không tự sinh mật khẩu mới); thêm mật khẩu hiện có vào file secret hoặc reset có chủ đích.
> - Bắt buộc bật cờ `DEMO_USERS_ENABLED=true`.
> - File chứa mật khẩu (`DEMO_USERS_SECRET_FILE`) **bắt buộc nằm ngoài thư mục repo** (script từ chối mọi đường dẫn nằm trong repo).
> - Không in mật khẩu hay access token ra stdout/stderr.
> - Không sửa đổi hành vi của `make seed` / `auth:demo:seed`.

---

## 1. Danh sách tài khoản trong `manifest.v1.json`

| Tenant | Username | Email | Role tenant | App & role kỳ vọng |
| --- | --- | --- | --- | --- |
| `demo_a` | `admin.a` | `admin.a@example.test` | `tenant_admin` | *(dựng & xuất bản app)* |
| `demo_a` | `buyer.a` | `buyer.a@example.test` | *(không)* | `erp-a` → `buyer` |
| `demo_a` | `approver.a` | `approver.a@example.test` | *(không)* | `erp-a` → `approver` |
| `demo_a` | `warehouse.a` | `warehouse.a@example.test` | *(không)* | `erp-a` → `warehouse` |
| `demo_a` | `sales.a` | `sales.a@example.test` | *(không)* | `crm-a` → `sales` |
| `demo_a` | `viewer.a` | `viewer.a@example.test` | *(không)* | *(không — dùng thử âm)* |
| `demo_b` | `admin.b` | `admin.b@example.test` | `tenant_admin` | *(dựng & xuất bản app)* |
| `demo_b` | `sales.b` | `sales.b@example.test` | *(không)* | `crm-b` → `sales` |

---

## 2. Chuẩn bị file secret ngoài repo

Tạo một thư mục nằm **ngoài** repo (ví dụ `D:\open-digix-test\secrets-local` trên Windows hoặc `$HOME/.digix-local-secrets` trên Linux/macOS):

```powershell
# PowerShell (Windows)
New-Item -ItemType Directory -Force "D:\open-digix-test\secrets-local"
$env:DEMO_USERS_ENABLED = "true"
$env:DEMO_USERS_SECRET_DIR = "D:/open-digix-test/secrets-local"
```

Khi chạy `demo-users-seed`, script tự sinh mật khẩu ngẫu nhiên (≥ 16 ký tự) riêng cho từng user chưa có trong file `demo-users.json` và lưu lại với quyền hạn chế (`0600`). Nếu user đã có trong file, script giữ nguyên mật khẩu cũ và **không** reset mật khẩu trên Keycloak.

---

## 3. Thứ tự chạy lệnh

### Bước 1 — Giai đoạn A: tạo danh tính & tenant

```bash
# Xem trước thay đổi mà không ghi dữ liệu
DEMO_USERS_ENABLED=true DEMO_USERS_SECRET_DIR=/duong-dan/ngoai-repo make demo-users-seed ARGS="--dry-run"

# Thực thi tạo user Keycloak + identity_users + tenant_memberships + role tenant
DEMO_USERS_ENABLED=true DEMO_USERS_SECRET_DIR=/duong-dan/ngoai-repo make demo-users-seed

# Xác minh riêng giai đoạn A (DB + Gateway /v1/me)
DEMO_USERS_ENABLED=true DEMO_USERS_SECRET_DIR=/duong-dan/ngoai-repo make demo-users-verify ARGS="--phase=seed"
```

### Bước 2 — Dựng và xuất bản ứng dụng trên Builder

- Đăng nhập `admin.a` → tạo & xuất bản ứng dụng `erp-a` (bật Quản lý vật tư, Yêu cầu mua, Nhập kho; có vai trò `buyer`, `approver`, `warehouse`) và `crm-a` (bật Khách hàng, Cơ hội, Quản lý vật tư; có vai trò `sales`).
- Đăng nhập `admin.b` → tạo & xuất bản ứng dụng `crm-b` (có vai trò `sales`).

### Bước 3 — Giai đoạn B: cấp quyền theo app qua API quản trị

```bash
# Xem trước
DEMO_USERS_ENABLED=true DEMO_USERS_SECRET_DIR=/duong-dan/ngoai-repo make demo-users-assign ARGS="--dry-run"

# Gán quyền qua PUT /v1/apps/:appId/memberships/:membershipId/roles (giữ kiểm quyền & audit)
DEMO_USERS_ENABLED=true DEMO_USERS_SECRET_DIR=/duong-dan/ngoai-repo make demo-users-assign
```

### Bước 4 — Xác minh đầy đủ (DB + Gateway `/v1/me` + `/v1/runtime/apps`)

```bash
DEMO_USERS_ENABLED=true DEMO_USERS_SECRET_DIR=/duong-dan/ngoai-repo make demo-users-verify
```

---

## 4. Output mẫu (đã che UUID / secret)

```text
tenant | username | membershipId | status
demo_a | admin.a | <uuid-redacted> | created
demo_a | buyer.a | <uuid-redacted> | created
demo_a | approver.a | <uuid-redacted> | created
demo_a | warehouse.a | <uuid-redacted> | created
demo_a | sales.a | <uuid-redacted> | created
demo_a | viewer.a | <uuid-redacted> | created
demo_b | admin.b | <uuid-redacted> | created
demo_b | sales.b | <uuid-redacted> | created
```

Chạy lại lần 2: tất cả chuyển sang `existing`, số lượng user / membership / role assignment giữ nguyên.

---

## 5. Xử lý khi gặp `mismatch` hoặc lỗi

- **`Keycloak user <username> already exists with a different email`**: tài khoản trùng username đã tồn tại với email khác. Script không chiếm quyền; hãy dùng Compose project riêng (`COMPOSE_PROJECT_NAME=digix-f10a`) hoặc chỉnh manifest.
- **`Keycloak user is disabled` / `DB ... is inactive`**: tài khoản hoặc membership đã bị vô hiệu hóa; script không tự kích hoạt lại.
- **`Keycloak user created (subject=...) before DB error`**: Keycloak đã tạo user nhưng DB gặp sự cố; sau khi khắc phục DB, chỉ cần chạy lại `demo-users-seed` để đồng bộ nốt phần DB (mật khẩu giữ nguyên từ file secret).
- **`Application "<appKey>" is not published yet` / `Role "<roleCode>" does not exist`**: mở Builder bằng `admin.a` hoặc `admin.b`, kiểm tra vai trò và xuất bản lại ứng dụng rồi chạy lại `demo-users-assign`.
