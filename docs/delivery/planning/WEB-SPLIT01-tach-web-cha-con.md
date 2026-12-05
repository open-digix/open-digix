# WEB-SPLIT01: Tách web cha (quản lý) và web con (ứng dụng)

**Trạng thái:** đã chốt phương án, chờ An duyệt trước khi merge code.
**Người làm:** Duy Anh (frontend).
**Baseline:** `main` tại `b807329`.

## 1. Mục tiêu

Hiện tại `apps/web` gồm hai phần chạy chung trên `localhost:3000`:

- phần quản lý: danh sách ứng dụng, Builder, Cài đặt, đăng ký;
- phần chạy ứng dụng: các trang nghiệp vụ (`/app/[appId]/...`) và Trợ lý AI (`/assistant`).

Leader chốt chia như sau:

| | Web cha (quản lý) | Web con (ứng dụng) |
|---|---|---|
| Người dùng chính | Quản trị, người thiết kế, người xuất bản | Nhân viên dùng nghiệp vụ (buyer, approver, sales…) |
| Chức năng | Danh sách ứng dụng, Builder, Gợi ý AI cho Builder, thành viên và chia sẻ của app, Cài đặt doanh nghiệp, đăng ký | Trang nghiệp vụ của từng ứng dụng theo vai trò, Trợ lý AI RAG của chính ứng dụng đó |
| Trợ lý AI | Chỉ Gợi ý AI trong Builder (giữ nguyên, chưa đụng) | Trợ lý hỏi đáp gắn với từng ứng dụng, không còn trang `/assistant` chung |
| Địa chỉ local | `http://localhost:3000` | `http://localhost:3002` (cổng 3001 đã dùng cho gateway APISIX) |

Backend (`apps/api`), hợp đồng API, migration và gateway **không đổi**. Web con gọi đúng các API runtime (B07/B08/B11) và AI (B13b) đang dùng.

## 2. Hai phương án

### Phương án A — Tách triển khai trước, tách mã sau (đề xuất)

Cùng mã nguồn `apps/web`, chạy **2 container** với biến `DIGIX_SURFACE`:

- `web` (`DIGIX_SURFACE=control`, cổng 3000): chỉ mở các tuyến của web cha.
- `web-app` (`DIGIX_SURFACE=app`, cổng 3002): chỉ mở các tuyến của web con.

`proxy.ts` chặn tuyến không thuộc bề mặt hiện tại và chuyển hướng sang đúng web (ví dụ mở `/app/<id>` ở cổng 3000 sẽ được chuyển sang `3002/app/<id>`). Mọi link chéo dùng URL công khai từ biến môi trường, không viết cứng.

- Ưu: xong trong một buổi; không nhân đôi mã; giữ nguyên toàn bộ test hiện có; khi cần vẫn tách mã được (phương án B) mà không đổi giao diện người dùng.
- Nhược: hai web vẫn chung một repo `apps/web` và chung một image; một bản build có cả mã của hai phần (bị chặn bằng `proxy.ts`, không lộ ra người dùng).

### Phương án B — Tách hẳn thành `apps/web-app`

Tạo app Next.js mới `apps/web-app`, chuyển mã runtime và trợ lý sang. Phần dùng chung (đăng nhập, API client, giao diện khung, CSS, theme) tách thành `packages/web-shared`.

- Ưu: hai mã nguồn độc lập, build và deploy riêng.
- Nhược: khoảng 2–3 ngày. Phải đổi context build Docker sang gốc repo để dùng `packages/`, chép hoặc tách khoảng 40 file dùng chung, viết lại cấu hình test và lint cho app mới. Rủi ro vỡ demo cao hơn.

**Đề xuất:** làm A ngay (PR 2 bên dưới). B để sau, chỉ làm khi cần deploy riêng hoặc tách đội.

## 3. Chia tuyến (phương án A)

| Tuyến | Web cha (3000) | Web con (3002) |
|---|---|---|
| `/`, `/login`, `/login/error`, `/status`, `/dieu-khoan`, `/api/auth/*` | Có | Có |
| `/register` | Có | Chuyển sang web cha |
| `/apps` | Có | Chuyển sang web cha |
| `/builder`, `/builder/new`, `/builder/[appId]`, `/builder/xem-mau` | Có | Chuyển sang web cha |
| `/settings` | Có | Chuyển sang web cha |
| `/dashboard`, `/records`, `/reports`, `/tasks` (đang chỉ chuyển về `/apps`) | Có | Chuyển sang web cha |
| `/app/[appId]/[[...page]]` | Chuyển sang web con | Có |
| `/app/[appId]/tro-ly` (mới) | Chuyển sang web con | Có |
| `/assistant` (cũ) | Chuyển sang `3002/app/<appId>/tro-ly` nếu có `?appId=`, không thì về `/apps` | Như bên trái |

Trang chủ `/` của web con khi đã đăng nhập: chuyển về `/apps` của web cha để chọn ứng dụng.

## 4. Giao diện

**Web cha**
- Sidebar: Ứng dụng, Thiết kế ứng dụng, Cài đặt. Bỏ mục "Trợ lý".
- Danh sách ứng dụng và nút "Mở ứng dụng" trong Builder: mở `WEB_APP_PUBLIC_URL/app/<appId>` (cùng tab).

**Web con**
- Sidebar: tên ứng dụng đang mở và ô chọn ứng dụng (`AppSelect` đang có), các trang nghiệp vụ theo vai trò (giữ nguyên logic B11), mục **Trợ lý AI** của app đó, và cuối cùng là link "Về trang quản lý" (web cha `/apps`).
- Trợ lý AI chuyển thành trang con `/app/<appId>/tro-ly`:
  - dùng lại `AssistantView`, khoá vào `appId` hiện tại và bỏ ô "Hỏi trong ứng dụng";
  - lịch sử hỏi đáp tách theo app như hiện nay (`clearAssistantSessionForApp`);
  - mục "Trợ lý AI" chỉ hiện khi vai trò của người dùng có `ai.ask` (đọc từ runtime B11, cùng cách đang kiểm quyền trang).
- Topbar giữ nguyên (tenant, tài khoản, đăng xuất). Đăng xuất ở web nào cũng kết thúc phiên Keycloak.

## 5. Đăng nhập và phiên

- Dùng chung Keycloak realm `digix`, client `digix-web`. Thêm redirect URI và web origin `http://localhost:3002` vào `infra/keycloak/digix-realm.json`. Máy đã có Keycloak chạy sẵn thì chạy lệnh `kcadm` một lần (sẽ ghi trong README), vì realm chỉ được import khi tạo mới.
- Local: hai web cùng host `localhost`, cookie không phân biệt cổng. Hai container dùng chung `AUTH_SECRET` nên đăng nhập một bên là bên kia cũng đăng nhập.
- Khi deploy ra hai tên miền con (ví dụ `digix.vn` và `app.digix.vn`): mỗi web có cookie riêng, nhưng phiên Keycloak SSO giúp sang web kia tự đăng nhập, không phải nhập lại mật khẩu.
- `AUTH_URL` của từng container là URL của chính nó.

## 6. Thay đổi kỹ thuật (phương án A)

| Phần | Thay đổi |
|---|---|
| `apps/web/lib/surface.ts` (mới) | Đọc `DIGIX_SURFACE` (`control` / `app` / `all`, mặc định `all` = như hiện nay), bảng tuyến của từng bề mặt, `getControlUrl()` và `getAppUrl()` lấy từ `WEB_CONTROL_PUBLIC_URL` và `WEB_APP_PUBLIC_URL` |
| `apps/web/proxy.ts` | Trước khi xử lý phiên: tuyến không thuộc bề mặt hiện tại thì trả 307 sang web còn lại |
| `components/workspace/Sidebar.tsx`, `Topbar.tsx` | Menu theo bề mặt; link chéo dùng URL tuyệt đối |
| `app/(workspace)/apps`, Builder | "Mở ứng dụng" dùng `getAppUrl()` |
| `app/(workspace)/app/[appId]/tro-ly/page.tsx` (mới) | Trợ lý AI của app |
| `app/(workspace)/assistant/page.tsx` | Chỉ còn chuyển hướng |
| `components/assistant/AssistantView.tsx` | Thêm chế độ khoá một app (`lockedAppId`), ẩn ô chọn app |
| `compose.yaml`, `compose.dev.yaml` | Thêm service `web-app` (cùng build `./apps/web`, cổng `WEB_APP_PORT=3002`); thêm biến URL công khai cho cả hai service |
| `infra/keycloak/digix-realm.json` | Thêm redirect URI và web origin cổng 3002 |
| `.env.example`, `apps/web/README.md` | Biến mới, cách chạy, lệnh `kcadm` cho máy cũ |
| Test | Spec cho bảng tuyến và chuyển hướng trong `proxy.ts`, menu theo bề mặt, `AssistantView` khoá app, trang `tro-ly` |

Không đổi: `apps/api`, hợp đồng API, migration, APISIX.

## 7. Chia PR

1. **PR 1 (docs, PR này):** issue và file plan này. An duyệt phương án và bảng tuyến.
2. **PR 2 (code, một PR):**
   - tách bề mặt: `surface.ts`, `proxy.ts`, Sidebar và Topbar, link "Mở ứng dụng", service `web-app`, Keycloak, `.env.example` và README;
   - Trợ lý AI theo từng app: trang `/app/<appId>/tro-ly`, `AssistantView` khoá app, `/assistant` chỉ còn chuyển hướng.

## 8. Nghiệm thu

- [ ] `make up` (hoặc `docker compose up`) chạy được cả `web` (3000) và `web-app` (3002), cả hai đều healthy.
- [ ] Đăng nhập ở 3000, mở một app từ danh sách: sang 3002 không phải đăng nhập lại.
- [ ] Ở 3000 không vào được trang nghiệp vụ hay Trợ lý (chuyển sang 3002); ở 3002 không vào được Builder, Cài đặt, danh sách app (chuyển sang 3000).
- [ ] Sidebar web cha không còn "Trợ lý"; sidebar web con chỉ có trang của app theo vai trò, mục Trợ lý AI (khi có `ai.ask`) và "Về trang quản lý".
- [ ] Trợ lý ở web con chỉ hỏi trong app đang mở; đổi app bằng ô chọn ứng dụng thì lịch sử là của app mới.
- [ ] Đăng xuất ở một bên thì bên kia cũng phải đăng nhập lại.
- [ ] CI xanh: `check:css`, `lint`, `type-check`, `test`, `next build`.

## 9. Đã chốt (Duy Anh, 05/12)

- Phương án A: một mã nguồn, 2 container.
- Web con: service `web-app`, cổng 3002 (cổng 3001 đã dùng cho gateway APISIX).
- Trợ lý AI là trang riêng trong từng app (`/app/<appId>/tro-ly`), không làm khung nổi.
- Code gộp một PR.

## 10. Rủi ro và điểm cần An xác nhận

1. **Keycloak:** sửa `digix-realm.json` là đổi infra (không phải backend API). Máy đã chạy cần thêm redirect URI bằng `kcadm`.
2. **Demo trên một cổng:** từ PR 2, demo cần mở cả 3000 và 3002. Nếu có máy chỉ mở được một cổng thì chạy `DIGIX_SURFACE=all`: một container như hiện nay, giữ để chạy local và CI.
