# DigiX Web

Frontend DigiX dùng Next.js, React, TypeScript và Tailwind CSS. Đăng nhập đi qua Auth.js và Keycloak; dashboard gọi `GET /v1/me` qua APISIX Gateway để lấy người dùng và membership từ API NestJS.

Hướng dẫn chính dưới đây chạy **toàn bộ hệ thống bằng Docker Compose** trên máy local. Không cần cài Node.js để chạy web theo cách này. Cần Docker Desktop, Docker Compose v2, kết nối mạng cho lần tải image/package đầu và các cổng 3000, 3001, 8080 còn trống.

## Chạy lần đầu trên máy mới

Mở PowerShell tại **thư mục gốc repo** `open-digix`:

```powershell
Copy-Item .env.example .env
```

Mở `.env` và thay mọi mật khẩu mẫu bằng giá trị riêng cho máy. Thêm các biến frontend sau nếu file mẫu chưa có:

```env
AUTH_SECRET=<chuoi-ngau-nhien-rieng>
AUTH_URL=http://localhost:3000
AUTH_KEYCLOAK_ID=digix-web
AUTH_KEYCLOAK_ISSUER=http://localhost:8080/realms/digix
AUTH_KEYCLOAK_INTERNAL_URL=http://keycloak:8080
AUTH_TRUST_HOST=true
```

`GATEWAY_OIDC_CLIENT_SECRET` cũng phải có giá trị local riêng trong `.env`. Tạo một chuỗi cho từng secret bằng PowerShell:

```powershell
[Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
```

Không dùng cùng một giá trị cho các secret. `digix-web` là public client nên không cần `AUTH_KEYCLOAK_SECRET`. Không commit `.env`, `apps/web/.env.local`, mật khẩu hoặc token.

Kiểm tra cấu hình, rồi khởi động tất cả dịch vụ:

```powershell
docker compose config --quiet
docker compose up --build --wait
```

Web mở tại <http://localhost:3000>; Gateway tại <http://localhost:3001>; Keycloak tại <http://localhost:8080>. Nếu trước đó có `npm run dev` đang dùng cổng 3000, dừng nó bằng `Ctrl+C`. Không chạy hai bản web cùng lúc.

### Tạo tài khoản demo

Nếu cần đăng nhập bằng tài khoản demo, đặt `DEMO_USER_PASSWORD` riêng trong `.env`, rồi chạy **một lần**:

```powershell
docker compose --profile demo run --rm auth-demo-seed
```

Tên đăng nhập nằm ở `DEMO_USER_USERNAME` (mặc định trong file mẫu là `dung.demo`); mật khẩu là giá trị vừa đặt trong `DEMO_USER_PASSWORD`. Seed tạo hoặc cập nhật người dùng Keycloak và liên kết identity, membership trong PostgreSQL. Chạy lại seed sẽ đặt lại mật khẩu demo theo `.env`.

## Những lần chạy sau

Khi `.env` và dữ liệu demo đã có, khởi động bằng:

```powershell
docker compose up --build --wait
```

Dừng bằng `docker compose down`. Volume giữ dữ liệu khi dừng; tránh `docker compose down -v` nếu không chủ ý xóa dữ liệu local.

## Các trang và luồng đăng nhập

- `/`: trang giới thiệu DigiX.
- `/login`: mở giao diện đăng nhập. Nút tiếp tục đưa trình duyệt sang Keycloak.
- `/register`: đăng ký doanh nghiệp mới (gọi API `POST /v1/public/tenant-registrations` qua Gateway) hoặc gửi form yêu cầu cấp tài khoản.
- `/dashboard`: yêu cầu phiên đăng nhập; gọi `/v1/me` qua Gateway. Các số liệu nghiệp vụ hiện vẫn là dữ liệu mẫu.
- `/status`: kiểm tra đường đi từ web đến Gateway/API/database.

### Biến môi trường chế độ chạy ứng dụng (App Config & Runtime F04)

- Web luôn gọi API thật cho Builder, runtime ERP/CRM, thành viên, chia sẻ, đăng ký doanh nghiệp và Trợ lý AI (đã bỏ chế độ mock và nhãn "MẪU THỬ" ở các phần này). Dữ liệu mẫu chỉ còn ở Xem trước của Builder và trang `/builder/xem-mau`.
- `RUNTIME_CRM_APP_ID`: UUID của ứng dụng CRM đã publish trong cơ sở dữ liệu thật. Khi chưa cấu hình biến này, màn hình `/app/...` sẽ hiển thị thông báo "Chưa cấu hình ứng dụng thử" hướng dẫn cấu hình rõ ràng, tránh lỗi trắng.
- `RUNTIME_ERP_APP_ID`: UUID của ứng dụng ERP đã publish trong cơ sở dữ liệu thật. Khi truy cập ứng dụng ERP (vật tư & mua hàng) mà chưa cấu hình biến này, màn hình `/app/...` sẽ hiển thị thông báo hướng dẫn bổ sung `RUNTIME_ERP_APP_ID` vào `.env`.


Luồng: trình duyệt mở Keycloak tại `localhost:8080` → Keycloak đưa người dùng về callback của Auth.js → server web dùng địa chỉ nội bộ `keycloak:8080` để đổi authorization code lấy token → dashboard gửi access token qua Gateway → API kiểm tra danh tính và membership. `AUTH_KEYCLOAK_ISSUER` phải giữ issuer công khai `localhost:8080`, còn `AUTH_KEYCLOAK_INTERNAL_URL` là địa chỉ chỉ container truy cập.

Để kiểm tra, đăng nhập bằng tài khoản demo rồi xem tên người dùng và doanh nghiệp trên dashboard. Bấm **Đăng xuất** và mở trực tiếp `/dashboard`: ứng dụng phải yêu cầu đăng nhập lại. Phiên SSO Keycloak có thể còn hiệu lực nên lần đăng nhập kế tiếp có thể không hỏi lại mật khẩu. Access token hiện chưa được tự làm mới.

## Web cha / web con (WEB-SPLIT01)

Từ bản tách bề mặt, `apps/web` chạy thành **2 container** cùng mã nguồn theo biến `DIGIX_SURFACE`:

- **Web cha (`web`, `DIGIX_SURFACE=control`)**: `http://localhost:3000` — quản lý ứng dụng, Builder, thành viên/chia sẻ, cài đặt, đăng ký.
- **Web con (`web-app`, `DIGIX_SURFACE=app`)**: `http://localhost:3002` (cổng 3001 giữ nguyên cho APISIX Gateway) — trang nghiệp vụ của từng ứng dụng và Trợ lý AI theo ứng dụng (`/app/<appId>/tro-ly`).

### Cách chạy

```powershell
docker compose -f compose.yaml -f compose.dev.yaml up -d --build --wait
```

Nếu cần chạy **1 container như cũ** (chỉ mở một cổng 3000 cho local/CI), đặt `DIGIX_SURFACE=all` trong `.env` và chỉ chạy service `web`.

### Bảng tuyến theo bề mặt

| Tuyến | Web cha (3000) | Web con (3002) |
|---|---|---|
| `/`, `/login*`, `/status`, `/dieu-khoan`, `/api/auth/*` | Có | Có (`/` trên web con chuyển về web cha) |
| `/apps`, `/builder*`, `/settings`, `/register*`, `/dashboard`, `/records*`, `/reports`, `/tasks*` | Có | Chuyển 307 sang web cha |
| `/app/[appId]/[[...page]]`, `/app/[appId]/tro-ly` | Chuyển 307 sang web con | Có |
| `/assistant` (cũ) | Chuyển sang `<web-app>/app/<appId>/tro-ly` nếu có `?appId=<uuid>`, ngược lại về `<web-cha>/apps` | Như bên trái |

> **Lưu ý:** Tuyến tĩnh `/app/<appId>/tro-ly` ưu tiên cao hơn trang động của app nên sẽ ghi đè nếu trong Builder đặt một trang có đường dẫn `tro-ly`.

### Cập nhật Keycloak cho máy đã có dữ liệu sẵn

File `infra/keycloak/digix-realm.json` chỉ được import khi khởi tạo Keycloak lần đầu. Với máy đã có volume Keycloak sẵn, chạy lệnh `kcadm` một lần để thêm cổng `3002` vào client `digix-web` (thay `<KEYCLOAK_ADMIN_PASSWORD>` bằng mật khẩu quản trị Keycloak của máy):

```powershell
docker compose exec keycloak /opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080 --realm master --user admin --password "<KEYCLOAK_ADMIN_PASSWORD>"
$clientUid = (docker compose exec keycloak /opt/keycloak/bin/kcadm.sh get clients -r digix -q clientId=digix-web --fields id --format csv --noquotes).Trim()
docker compose exec keycloak /opt/keycloak/bin/kcadm.sh update "clients/$clientUid" -r digix `
  -s 'redirectUris=["http://localhost:3000/*","http://localhost:3002/*"]' `
  -s 'webOrigins=["http://localhost:3000","http://localhost:3002"]' `
  -s 'attributes."post.logout.redirect.uris"="http://localhost:3000/*##http://localhost:3002/*"'
```

## Kiểm tra và xử lý lỗi

Chạy tại gốc repo:

```powershell
docker compose ps
docker compose logs --tail=100 web keycloak gateway api
```

- **Compose báo thiếu biến:** kiểm tra tên biến trong `.env`, đặc biệt `AUTH_SECRET` và `GATEWAY_OIDC_CLIENT_SECRET`; chạy lại `docker compose config --quiet`.
- **Trang đăng nhập báo lỗi cấu hình:** kiểm tra `http://localhost:3000/api/auth/providers` có trả JSON và xem log service `web`.
- **`localhost:3000` khác `127.0.0.1:3000`:** có thể còn một `npm run dev` cũ chiếm cổng 3000; dừng tiến trình đó.
- **Keycloak từ chối redirect:** dùng đúng cổng 3000 hoặc cập nhật redirect URI/web origin của client `digix-web`. Realm đã tồn tại trong database không tự cập nhật khi sửa file import.
- **Đăng nhập được nhưng API trả 403:** kiểm tra đã chạy seed và dùng đúng tài khoản có membership.
- **Web báo không kết nối được API:** xem trạng thái `gateway` và `api`, rồi thử `http://localhost:3001/health`.

Để kiểm tra mã nguồn riêng, chạy `npm ci`, `npm run lint` và `npm run build` trong `apps/web`. Xem thêm [README dự án](../../README.md) và [hướng dẫn Keycloak](../../infra/keycloak/README.md).
