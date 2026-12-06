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

# Nhật ký thay đổi (Changelog)

Mọi thay đổi đáng chú ý của dự án sẽ được ghi nhận tại đây.

## [Chưa phát hành]

### Chuẩn hóa giấy phép và tài liệu PoF (Proof of FOSS)
- Bổ sung đầy đủ license header `Apache-2.0` (`Copyright 2026 DigiX Lab`) cho toàn bộ tệp mã nguồn, cấu hình, Docker, workflow, CSS/JS và Keycloak theme (`.ftl`, `.properties`) (#191).
- Đồng bộ trường `"license": "Apache-2.0"` trong `apps/api/package.json` và `apps/web/package.json` (#193).
- Bổ sung mục **Bug tracker**, **License** và mục đích cấp phép Apache-2.0 trong `README.md`, `README.vi.md` và cập nhật `CONTRIBUTING.md` (#193).
- Bổ sung bảng kê thư viện và giấy phép phụ thuộc `DEPENDENCIES.md` (#214).

### Thay đổi đã merge sau `v0.0.4` (04/12 – 06/12/2026)
- **Tính năng & giao diện Web / Builder:**
  - Gỡ chế độ mock và nhãn mẫu thử ở các luồng web đã nối API thật (`feat/xoa-mock-front`, #187).
  - Tách bề mặt web cha và web con theo biến `DIGIX_SURFACE` (`docs/web-split01` #195, `feat/web-split01` #196).
  - Tự điền sẵn vai trò, quyền, trang và quy tắc hiển thị mặc định khi tạo app mới từ Builder (`feat/builder-mac-dinh`, #197).
  - Hoàn thiện trang giới thiệu (`feat/landing-page`, #208), làm lại thanh điều hướng Sidebar (`remake/sidebar`, #181) và cập nhật giao diện ERP/CRM theo HPDI (`remake/crm-arp-with-hpdi`, #218).
  - Bổ sung biểu tượng cho ứng dụng và trang (`feat/appicon`, #224).
- **Nghiệp vụ Nhân sự & Tiền lương:**
  - Triển khai Tiền lương MVP (API và giao diện) (`feat/payroll-mvp`, #209).
  - Bổ sung hợp đồng dữ liệu nhân sự (`feat/employee-data-contract`, #211), tài liệu hoạch định các ứng dụng HR (`docs/new-app` #206, `andev/three-app-workstreams` #213).
  - Thêm script seed dữ liệu và kịch bản demo (`feat/demo-seed-script`, #223).
- **Trợ lý AI:**
  - Hoàn thiện smoke kiểm thử Cloudflare AI live gateway (`sol/cloudflare-ai-live-gateway`, #178).
  - Quyền hệ thống AI và chọn nguồn dữ liệu cho Trợ lý trong Builder (`feat/ai-front`, #184), hoàn thiện giao diện AI (`feat/ai-ui-completion`, #202), bộ đọc dữ liệu tổng quát từ Builder (`feat/ai-generic-builder-data-adapter`, #205) và các phần AI còn lại (`feat/ai-remaining-work`, #210).
- **Sửa lỗi & CI:**
  - Sửa lỗi CI frontend (`ci-fix-front`, #182), ép kiểu tham số trạng thái ở `PurchaseRequestsRepository.transitionIfVersionMatches` (`fix/purchase-request-transition-42p08`, #185), lỗi định tuyến Next.js (`fix/web-route`, #189), lỗi hydration Sidebar và `performance.measure` (`fix/next-errors`, #201).
  - Sửa lỗi lưu quyền xem trang theo vai trò (`fix/212-persist-page-view-roles`, #215), sửa lỗi Builder (`fix/builder`, #220), biểu mẫu tạo nhân viên (`fix/employee-create-form`, #221), lỗi phân quyền (`fix/authorization-err`, #222) và quyền Trợ lý AI trong Builder (`fix/216-builder-ai-permission`, #225).

## [0.0.4] - 2026-12-04
- Hoàn thiện `README.md` / `README.vi.md`, tài liệu kiến trúc/triển khai B14a, B13b/B13c và kiểm thử tích hợp gateway/AI.

## [Chưa phát hành] - 29/11/2026

### Trang ứng dụng ERP nối API thật B07 (F04 - PR 2, #108)
- **Ánh xạ API và kết nối nghiệp vụ ERP B07 (`endpoint-mapping.ts`, `actions.ts`, `api-data-source.ts`):**
  - Mở rộng lớp nối dữ liệu dùng chung hỗ trợ đầy đủ các endpoint B07: Vật tư (`/materials`), Yêu cầu mua sắm (`/purchase-requests`), Nhiệm vụ luồng công việc (`/workflow-tasks`), Nhập kho (`/receipts`), và Tồn kho (`/stock`).
  - Hỗ trợ lọc theo trạng thái (`status`), lọc theo vật tư (`materialId`), phân trang cursor, và gửi lý do từ chối (`reason`).
  - Kiểm tra và xác thực an toàn đường dẫn UUID tránh path traversal, kiểm tra lý do từ chối bắt buộc không để trống.
  - Hỗ trợ biến môi trường `RUNTIME_ERP_APP_ID` khi chạy chế độ API thật (`APP_CONFIG_API_MODE=api`).
- **Giao diện & Quy trình nghiệp vụ ERP:**
  - Danh mục vật tư: hiển thị bảng vật tư kèm mã SKU, đơn vị tính, người tạo ("Bạn" hoặc mã rút gọn), tạo mới vật tư, xem chi tiết và biểu mẫu cập nhật ghi chú vật tư (`update_note`) kèm kiểm soát phiên bản `lockVersion`.
  - Yêu cầu mua sắm: bộ lọc tab theo trạng thái (Tất cả, Nháp, Chờ duyệt, Đã duyệt, Từ chối), biểu mẫu tạo yêu cầu chọn danh mục vật tư nhiều dòng với kiểm tra chống trùng vật tư và số lượng nguyên dương, nút gửi duyệt ngay sau khi tạo thành công.
  - Quy trình phê duyệt & Nhập kho: nút "Gửi duyệt" (trạng thái Nháp), nút "Phê duyệt" và "Từ chối" (trạng thái Chờ duyệt) kèm hộp thoại nhập lý do từ chối bắt buộc, ngăn tự duyệt nếu người xem là người đề xuất (`PURCHASE_REQUEST_SELF_APPROVAL`), nút "Nhập kho" (trạng thái Đã duyệt) tự động tạo phiếu nhập kho và cập nhật số lượng tồn kho.
  - Nhiệm vụ công việc & Chi tiết: phát hiện nhiệm vụ quá hạn hiển thị huy hiệu "Quá hạn" và sắp xếp lên đầu, bảng lịch sử thao tác nhật ký (Audit log) hiển thị theo dòng thời gian, xử lý xung đột phiên bản 409 (`VERSION_CONFLICT`) với banner và nút tải lại dữ liệu mới nhất.
  - Hiển thị danh tính: hiển thị "Bạn" khi membership ID trùng với tài khoản đang đăng nhập, hiển thị mã rút gọn `${id.slice(0, 8)}...` cho các thành viên khác.

### Trang ứng dụng CRM nối API thật B08 (F04 - PR 1, #108)
- **Lớp nối dữ liệu tương thích ngược (`DataSource`, `ApiDataSource`, `MockDataSource`):**
  - Mở rộng giao diện `DataSource` hỗ trợ `expectedVersion`, `idempotencyKey`, `parentId` và truy xuất lịch sử chuyển giai đoạn.
  - Xây dựng `ApiDataSource` kết nối NestJS backend qua Server Actions (`runtimeListAction`, `runtimeGetAction`, `runtimeSubmitAction`, `runtimeRunAction`), giữ access token an toàn ở phía server, không đưa token ra trình duyệt.
  - Bảng ánh xạ dùng chung cho CRM và ERP (`endpoint-mapping.ts`), tự động chuyển đổi featureId, resource, operation thành endpoint B08 chuẩn xác (`/v1/apps/:appId/customers`, `/v1/apps/:appId/customers/:id/contacts`, `/v1/apps/:appId/opportunities`, `/v1/apps/:appId/opportunities/:id/actions/advance`).
  - Hỗ trợ `APP_CONFIG_API_MODE` ("mock" hoặc "api") và `RUNTIME_CRM_APP_ID`. Màn hình thông báo "Chưa cấu hình ứng dụng thử" thân thiện khi chưa có ID app thật.
- **Thao tác nghiệp vụ CRM & Trạng thái màn hình:**
  - Khách hàng: danh sách phân trang `nextCursor`, tạo mới với `Idempotency-Key`, xem chi tiết kèm danh sách người liên hệ và biểu mẫu thêm người liên hệ.
  - Cơ hội bán hàng: danh sách, tạo mới có chọn khách hàng từ danh mục, xem chi tiết kèm lịch sử chuyển giai đoạn theo từng phiên bản lock.
  - Hành động "Chuyển giai đoạn": chuyển tuần tự `new -> qualified -> proposal -> won` (nhãn tiếng Việt: Mới -> Đã xác định -> Đề xuất -> Thắng). Khóa nút khi đạt `won`. Xử lý xung đột 409 (`VERSION_CONFLICT`) với banner và nút tải lại dữ liệu mới nhất.
  - Trang chi tiết bản ghi tại `/app/<appId>/<trang>/<mã>` hỗ trợ F5 và hiển thị trạng thái 404 nếu không tìm thấy.
  - Chuyển đổi bảng sang dạng thẻ (`mobile-card-list`) trên màn hình hẹp (< 640px) với mã không xuống dòng.
- **Dọn dẹp mã nguồn demo:**
  - Chuyển hướng các trang cũ `/records/[id]` và `/tasks/[id]` về `/apps`.
  - Loại bỏ `SAMPLE_RECORDS`, `SAMPLE_TASKS` và các interface không còn dùng trong `lib/mock/catalogs.ts`.

## [Chưa phát hành] - 26/11/2026

### Giao diện Sáng/Tối/Hệ thống, kính mờ và chuyển động (WEB-UI04 PR 2, #84)
- **Chế độ Sáng / Tối / Hệ thống (SSR & Cookie):**
  - Quản lý theme bằng cookie `digix_theme` (thời hạn 1 năm, `SameSite=Lax`, `Secure` trên HTTPS).
  - Khởi tạo SSR trong `layout.tsx` bằng việc đọc cookie và gán thuộc tính `data-theme` trên thẻ `<html>` ngay từ HTML phản hồi đầu tiên.
  - Tự động đồng bộ theo hệ thống qua `@media (prefers-color-scheme: dark)` khi người dùng chọn chế độ Hệ thống.
- **Bộ chọn giao diện (`ThemeSelector`):**
  - Tích hợp vào menu hồ sơ cá nhân trên Topbar dưới dạng `role="radiogroup"` 3 tùy chọn: Sáng, Tối, Hệ thống.
  - Hỗ trợ đầy đủ phím mũi tên (ArrowLeft/Right/Up/Down), Home, End, và phím Space để kích hoạt; đồng bộ tức thì DOM và cookie.
- **Kính mờ (Glassmorphism) & Hiệu ứng chuyển động:**
  - Áp dụng kính mờ chuẩn 85% cho Topbar, Thẻ thống kê (`stat-card`), Panel nội dung và 94% cho menu tài khoản qua các biến `--ws-glass-bg`, `--ws-glass-border`, `--ws-glass-blur`.
  - Hiệu ứng đốm sáng nền `--ws-canvas-glow` tạo chiều sâu thị giác.
  - Dự phòng chuẩn qua `@supports not (backdrop-filter: blur(1px))` chuyển về nền đặc `--ws-bg-surface` và viền `--ws-border`.
  - Chuyển động nhẹ nhàng: hoạt ảnh trang vào `ws-page-enter` (200ms) và mở menu `ws-fade-in-scale` (150ms).
  - Tôn trọng tùy chọn hệ thống qua `@media (prefers-reduced-motion: reduce)`.

### Nền tảng semantic token giao diện theo vai trò (WEB-UI04 PR 1, #84)
- **Hệ thống semantic token UI-04 (`globals.css`, `workspace.css`):**
  - Bổ sung bộ token ngữ nghĩa `:root` cho chế độ Sáng hiện tại: `--ws-bg-canvas`, `--ws-bg-surface`, `--ws-bg-surface-2`, `--ws-bg-soft`, `--ws-text`, `--ws-text-muted`, `--ws-text-on-accent`, `--ws-border`, `--ws-border-strong`, `--ws-accent`, `--ws-accent-hover`, `--ws-focus`, `--ws-danger`, `--ws-warning`, `--ws-success`, `--ws-info`, `--ws-sidebar-bg`, `--ws-sidebar-text`.
  - Giữ nguyên toàn bộ giá trị hiển thị thực tế của hệ thống; thiết lập các alias tương thích ngược 100%.
- **Chuyển đổi theo 5 nhóm có cấu trúc:**
  - **Sidebar:** Chuyển nền đặc `--ws-sidebar-bg`, màu chữ `--ws-sidebar-text`, active / hover / viền sang biến semantic.
  - **Topbar:** Chuyển bề mặt `--ws-bg-surface`, viền `--ws-border`, breadcrumb `--ws-text` và `--ws-text-muted`.
  - **Nội dung Workspace:** Chuyển canvas, card, panel, button, badge sang các biến `--ws-*`.
  - **Đăng ký & Điều khoản:** Chuyển toàn bộ 13 biến form trong `register.css` và `dieu-khoan` sang liên kết trực tiếp token semantic toàn cục.
  - **Thẻ lỗi đăng nhập:** Chuyển `.landing-auth-error-card` trong `landing.css` sang đọc semantic token.
- **Tài liệu kiểm kê màu (`docs/product/design/ui04-kiem-ke-mau.md`):** Thống kê và theo dõi chi tiết toàn bộ mã màu trước và sau chuyển đổi.

### Tinh chỉnh Logo thanh bên & Hiệu ứng xoay (WEB-UI05, #82)
- **Tách logo thành 2 phần độc lập:**
  - Dấu X: inline SVG dùng chung cho cả trạng thái thu gọn và mở rộng, loại bỏ ô nền navy bo góc phía sau, tăng kích thước hiển thị lên 40×40px căn giữa hoàn hảo trong thanh bên 76px.
  - Chữ "DigiX Lab": trích xuất file mới `public/brand/digix-wordmark-dark.svg` căn chỉnh viewBox vừa khít.
- **Trải nghiệm mở rộng mượt mà:**
  - Khi thanh bên mở rộng (hover rê chuột `peek` hoặc bấm ghim `pinned`), dấu X giữ nguyên vị trí 40px không bị nhảy chỗ.
  - Chữ "DigiX Lab" hiện bên phải dấu X cách 10px, hiệu ứng mờ dần và trượt nhẹ 8px từ trái sang trong 200ms.
- **Hiệu ứng xoay 1 vòng tròn 360°:**
  - Kích hoạt xoay 1 vòng 360° trong 600ms quanh tâm khi chuyển từ thu gọn sang mở rộng (`mini -> peek|pinned` hoặc mở drawer trên mobile).
  - Tự động gỡ bỏ class xoay khi kết thúc chuyển động (`animationend`).
  - Không xoay khi tải trang lúc thanh bên đã ghim sẵn hoặc khi đang mở mà rê chuột qua lại.
  - Tôn trọng tùy chọn hệ điều hành `prefers-reduced-motion: reduce`: tắt hoàn toàn hiệu ứng xoay và trượt.

### Khung ứng dụng theo App & Điều hướng v2.5 (WEB-F07, #48)
- **Thanh bên điều hướng theo ứng dụng (`Sidebar`):**
  - Khi truy cập `/app/[appId]/...`: nhóm trên hiển thị tên app in hoa cùng danh sách các trang trong app (`/app/${appId}/${page.id}`); nhóm dưới là `HỆ THỐNG` gồm Ứng dụng (`/apps`), Trợ lý (`/assistant`), Thiết kế ứng dụng (`/builder`), Cài đặt (`/settings`).
  - Khi ở ngoài app: thanh bên chỉ hiển thị nhóm `HỆ THỐNG`. Loại bỏ hoàn toàn các mục mẫu tĩnh cũ ("Tổng quan", "Việc của tôi", "Hồ sơ của tôi", "Báo cáo").
  - Đổi icon "Thiết kế ứng dụng" sang nét vẽ khung lưới/bút vẽ chuẩn vector stroke 1.8.
  - Logo thương hiệu bấm vào dẫn về `/apps`.
- **Thanh tiêu đề & Bộ chọn ứng dụng (`Topbar`, `AppSelect`):**
  - Thêm dropdown `AppSelect` cạnh `TenantSelect` trên thanh Topbar, liệt kê các app đã phát hành kèm phiên bản (`v${app.version}`), chuyển đổi an toàn có kiểm tra thay đổi chưa lưu (`confirmDiscardChanges`).
  - Breadcrumb hiển thị phân cấp: `Không gian làm việc / <Tên Doanh nghiệp> / <Tên App> v<Version>` khi đang ở trong app.
- **Khung hiển thị trang ứng dụng (`/app/[appId]/[[...page]]`):**
  - Tích hợp `AppRenderer` và `MockDataSource` hiển thị dữ liệu runtime v2.5.
  - Bảo vệ quyền và kiểm tra tồn tại an toàn: khi app không tồn tại hoặc tài khoản không có quyền truy cập, hiển thị thông báo an toàn "Không tìm thấy hoặc bạn không có quyền xem" kèm link về `/apps`, không làm lộ tên ứng dụng hay chi tiết lỗi kỹ thuật.
- **Trang danh mục ứng dụng (`/apps`):**
  - Danh sách tải động qua `listApps()` (thay thế mock tĩnh cũ).
  - Tabs: "Tất cả", "Đang dùng" (`status === "published"`), "Bản nháp" (`status === "draft"`).
  - Icon chữ cái đầu 2 từ (`getAppInitials`), mở ứng dụng dẫn trực tiếp tới `/app/${appId}`.
- **Chuyển hướng an toàn các trang mẫu cũ:**
  - Tự động chuyển hướng (`redirect("/apps")`) khi truy cập `/dashboard`, `/tasks`, `/records`, `/reports`.
- **Chuẩn hóa thành phần giao diện runtime:**
  - `FormComponent`: thay thế tiêu đề kỹ thuật bằng nhãn tiếng Việt theo hành động (`ACTION_TITLES`), bỏ badge nội bộ `{resource}:{action}`, chuyển đổi lưới layout sang CSS cục bộ.
  - `TableComponent`: đổi cột `ID` thành `Mã`, loại bỏ badge `Tài nguyên: {resource}`, Việt hóa toàn bộ tiêu đề cột (`COLUMN_LABELS`), định dạng an toàn các ô dữ liệu dạng object.
  - `AppRenderer`: bảo đảm huy hiệu "MẪU THỬ" không bị ngắt dòng trên viewport 375px.
### Giao diện Trợ lý AI (WEB-F09a, #72)
- **Lớp API Trợ lý (`lib/assistant/client.ts`):**
  - Hàm `ask(appId, question)` trả về phản hồi chuẩn hợp đồng v2.5: `{ status: 'answered', answer, citations }`, `{ status: 'no_evidence' }`, hoặc `{ status: 'unavailable' }`.
  - Hàm `listSources(appId)` liệt kê nguồn tài liệu với đầy đủ thông tin loại, phiên bản, ngày cập nhật và trạng thái quét.
  - Sẵn sàng chuyển đổi giữa chế độ `mock` và `api` thật qua cờ cấu hình `NEXT_PUBLIC_ASSISTANT_API_MODE`.
- **Bố cục 3 cột (≥1100px) & Thích ứng đa thiết bị:**
  - Cột trái (240–260px): Lịch sử hội thoại nhóm theo ngày ("HÔM NAY", "7 NGÀY TRƯỚC"), nút "+ Cuộc trò chuyện mới" cao 44px; thu gọn thành ngăn trượt (drawer) trên màn hình hẹp (<768px).
  - Cột giữa: Tiêu đề, bộ chọn ứng dụng "Hỏi trong ứng dụng", vùng tin nhắn bong bóng chuẩn giao diện DigiX, danh sách đánh số kèm nút số nguồn nhỏ, hàng chip nguồn liên kết trực tiếp, các nút đánh giá "Sao chép", "Hữu ích", "Chưa đúng".
  - Cột phải (260–300px): "Nguồn đang dùng", thẻ nguồn tương tác mở đoạn trích dẫn, thẻ nguồn đang quét viền đứt, liên kết "Quản lý nguồn của ứng dụng" bảo vệ theo quyền `ai.sources.manage`; thu gọn thành ngăn trượt trên màn hình <1100px.
- **Trọn bộ 5 trạng thái giao diện:**
  - Màn bắt đầu (chưa có tin nhắn): Lời chào cá nhân hóa, 3 câu gợi ý dạng nút gửi trực tiếp.
  - Đang trò chuyện: Hiển thị trạng thái đang tìm trong nguồn kèm nút "Dừng".
  - Chưa tìm thấy (`no_evidence`): Thẻ cảnh báo không trả lời khi chưa có căn cứ tin cậy.
  - Tạm ngừng (`unavailable`): Khóa ô nhập, thông báo trạng thái với nút "Thử lại" và "Về việc của tôi".
  - Ứng dụng chưa có nguồn: Màn hình hướng dẫn riêng biệt cho quản trị viên và người dùng.
- **An toàn & Trợ năng:**
  - Câu trả lời render dạng văn bản an toàn chống XSS.
  - Cơ chế xác nhận đổi ứng dụng bằng `ConfirmDialog` tránh mất dữ liệu dở dang.
  - Bàn phím điều hướng toàn diện (Enter gửi, Shift+Enter xuống dòng, Esc đóng drawer/dialog), các vùng thông báo động gắn `aria-live="polite"`.

### Sửa lỗi rà soát 26/11 trang ngoài, Keycloak, cài đặt, cỡ chữ (WEB-UX01, #71)
- **Chuẩn hóa câu chữ & thông điệp DigiX v2.5:** Thay thế toàn bộ nội dung giả tưởng (Alpha/Beta, 51s, BE-08, Thiết kế -> Kiểm tra) tại landing, đăng ký doanh nghiệp, điều khoản và trang lỗi bằng câu chữ DigiX thực tế.
- **Theme Keycloak:** Đồng bộ giao diện đăng nhập Keycloak với thiết kế DigiX (thang màu, bo góc, tiêu đề, nút bấm, thông báo lỗi).
- **Trang Cài đặt & Tiêu đề trang:** Tách giao diện cài đặt tài khoản, cấu hình chung; bổ sung metadata tiêu đề đầy đủ cho toàn bộ các trang workspace.
- **Chuẩn hóa cỡ chữ:** Loại bỏ toàn bộ cỡ chữ dưới 11px theo thang chữ thiết kế UI-04.

### Đăng xuất hoàn tất phiên SSO Keycloak (FRONT-LOGOUT, #64)
- **Đổi route đăng xuất sang POST:** Chuyển `/api/auth/keycloak-logout` sang phương thức `POST` để ngăn ngừa đăng xuất ngoài ý muốn qua link `GET` từ bên ngoài (yêu cầu `GET` trả về HTTP 405 Method Not Allowed kèm `Allow: POST`).
- **Thoát triệt để phiên SSO Keycloak:**
  - Trích xuất `idToken` từ phiên phía server và xóa cookie phiên Auth.js.
  - Chuyển hướng HTTP 303 về endpoint `/protocol/openid-connect/logout` của Keycloak với `client_id`, `post_logout_redirect_uri` và `id_token_hint` (bỏ qua trang xác nhận đăng xuất trung gian của Keycloak).
- **Cập nhật component `LogoutButton`:** Chuyển đổi từ `signOut` cục bộ của Auth.js sang form POST gọi trực tiếp endpoint `/api/auth/keycloak-logout`, bảo đảm mọi nơi sử dụng nút đăng xuất (menu Topbar) đều đăng xuất hoàn toàn khỏi Keycloak.


### Giữ phiên đăng nhập, chuẩn hóa lỗi API và đổi doanh nghiệp an toàn (WEB-F00, #45, gộp AUTH-01 #30)
- **Tự làm mới phiên đăng nhập (Token Refresh):**
  - Callback `jwt` lưu giữ `refresh_token`, `id_token`, `expires_at`, `refresh_expires_at`. Tự động làm mới khi access token còn dưới 30 giây thời hạn.
  - Bộ chống trùng: sử dụng bảng băm SHA-256 của refresh token, gom các yêu cầu làm mới đồng thời về cùng một Promise duy nhất, giảm thiểu số lần gọi tới Keycloak.
  - Proxy Node.js (`apps/web/proxy.ts`): kiểm tra và làm mới token trước khi render Server Components, tiêm cookie mới vào header request hiện tại để Server Components đọc được ngay token mới. Matcher bỏ qua các route công khai và tệp tĩnh.
  - Bảo mật phiên: `/api/auth/session` chỉ trả về `user` và `expires`, không để lộ bất kỳ token nào ra phía trình duyệt.
- **Đăng nhập lại 1 lần bấm (`ReloginButton`):**
  - Khi phiên hết hạn, màn hình thông báo cung cấp nút "Đăng nhập lại" chuyển hướng thẳng tới Keycloak (`signIn("keycloak")`), không qua hộp thoại trung gian.
- **Chuẩn hóa lỗi API (v2.5 §3):**
  - Bổ sung trường `kind` cho `ApiError`: `unauthenticated` (401), `forbidden` (403), `not_found` (404), `conflict` (409), `unprocessable` (422), `rate_limited` (429), `unavailable` (5xx/mạng).
  - Thành phần giao diện `ApiErrorState`: hiển thị thông điệp tiếng Việt trung thực; lỗi 404 không để lộ tên/mã bản ghi; lỗi 409 cung cấp nút "Tải lại"; lỗi 422 hiển thị danh sách trường vi phạm.
- **Đổi doanh nghiệp an toàn:**
  - Hook `useUnsavedChangesGuard`: cảnh báo xác nhận khi người dùng chuyển doanh nghiệp trong khi trang có dữ liệu chưa lưu; hủy thao tác nếu người dùng chọn ở lại.
  - Tiện ích `tenant-switch`: tự động hủy các request mạng đang chạy dở (`AbortController`), xóa sạch bộ lọc, bảng và dữ liệu tạm client của doanh nghiệp cũ, làm mới router an toàn.
  - Topbar luôn hiển thị chính xác tên doanh nghiệp hiện tại.
### Nối API đăng ký doanh nghiệp & Sửa lỗi ô điều khoản (FRONT-REG, #56)
- **Mặc định gọi API thật:** Chuyển `REGISTRATION_API_MODE` sang mặc định `api`, gọi trực tiếp `POST /v1/public/tenant-registrations` qua Gateway; chỉ chuyển sang `mock` khi cấu hình rõ ràng.
- **Màn hình thành công API thật:** Hiển thị thông báo "Đã tạo doanh nghiệp", tên doanh nghiệp, tên đăng nhập quản trị và nút chuyển tiếp "Đăng nhập".
- **Ánh xạ mã lỗi API thật:** Bắt trọn 6 mã lỗi (`TENANT_SLUG_TAKEN`, `EMAIL_TAKEN`, `USERNAME_TAKEN`, `VALIDATION_FAILED`, `RATE_LIMITED`, `UNAVAILABLE`), hỗ trợ phân bổ lỗi `issues` về từng ô nhập bao gồm cả `/admin`.
- **Sửa lỗi giao diện ô Điều khoản sử dụng:** Loại bỏ `marginTop: -12` gây đè chữ; thông báo lỗi căn chỉnh dưới dòng điều khoản, thụt lề 28px thẳng hàng với văn bản, bổ sung `aria-invalid` và `aria-describedby` trên ô checkbox.

### Lớp API cấu hình app v2.5 và Tạo app với 3 lối vào, chọn chức năng (WEB-F01/F02, #46)
- **Tầng kết nối API cấu hình app v2.5 (`lib/app-config/`):**
  - Định nghĩa kiểu dữ liệu `types.ts` bám sát 2 schema JSON (`digix-app-draft-v2.5` và `digix-app-v2.5`), cho phép các trường `action?`, `label?` tùy chọn và `FeatureId` định kiểu linh hoạt theo danh mục server.
  - Bảng nhãn tiếng Việt `feature-labels.ts` hiển thị tên, mô tả chức năng và nhóm miền thân thiện.
  - Bộ tính toán phụ thuộc `dependencies.ts` (pure functions) tính toán chính xác phụ thuộc còn thiếu (`getMissingDependencies`) và chức năng bị ảnh hưởng khi hủy chọn (`getAffectedDependents`).
  - Hỗ trợ 2 chế độ `APP_CONFIG_API_MODE`:
    - `mock` (mặc định): lưu trữ nháp trong bộ nhớ server phân vùng theo tenant (`mock-store.ts`), có catalog 5 chức năng chuẩn và 3 presets (`erp`, `crm`, `blank`), validator bắt chước server trả lỗi chi tiết theo `path`.
    - `api`: kết nối trực tiếp các route Gateway `/v1/catalog/*` và `/v1/apps*` qua `apiCall`.
  - Quy trình tạo app 2 bước an toàn: `POST /v1/apps` khởi tạo ứng dụng nhận `lockVersion`, sau đó `PATCH /v1/apps/:appId/drafts/:version` lưu danh sách chức năng đã chọn; nếu bước 2 lỗi vẫn giữ app và báo hướng dẫn tiếp tục sửa.
- **Wizard tạo app 3 bước (`/builder/new`):**
  - **Bước 1 (Chọn lối vào):** 3 lựa chọn "Bắt đầu với ERP", "Bắt đầu với CRM" và "Tạo từ trống"; giải thích rõ đây là gợi ý khởi đầu, không khóa loại app hay quyền; cơ chế cảnh báo hỏi xác nhận khi quay lại đổi lối vào sau khi đã tùy chỉnh chức năng.
  - **Bước 2 (Chọn chức năng):** Phân nhóm ERP/CRM rõ ràng; hiển thị tài nguyên, hành động, phụ thuộc; gợi ý bật kèm phụ thuộc khi kích hoạt chức năng thiếu nền tảng; cảnh báo khi bỏ chọn chức năng đang làm phụ thuộc cho chức năng khác.
  - **Bước 3 (Thông tin ứng dụng):** Nhập tên ứng dụng, tự sinh mã `appKey` chuẩn regex `^[a-z][a-z0-9_-]{1,63}$` và cho phép sửa; hiển thị lỗi trùng mã `APP_KEY_CONFLICT` (409) trực tiếp dưới ô nhập; hỗ trợ lưu nháp rỗng.
- **Màn hình quản trị bản nháp v2.5 (`/builder/[appId]`):**
  - Hiển thị tóm tắt chức năng đã chọn, lối vào (hoặc "Không ghi nhận lối vào"), phiên bản khóa `lockVersion`.
  - Nút "Sửa chức năng" mở hộp thoại điều chỉnh và lưu qua `patchDraft` có kiểm soát optimistic concurrency (báo lỗi 409 khi có phiên khác sửa).
  - Nút "Kiểm tra bản nháp" gọi validator và hiển thị lỗi trực quan theo `path`.
  - Cảnh báo nháp rỗng: "Chưa thể xuất bản: cần chọn ít nhất một chức năng".
- **Danh sách ứng dụng (`/builder`):**
  - Nạp danh sách từ server (`listApps()`), ngừng đọc `localStorage` làm nguồn chính.
  - Phân nhóm riêng cho các bản nháp v1 cũ lưu trên trình duyệt với nhãn "Quy trình v1", đảm bảo mở và chỉnh sửa được bình thường qua Builder v1.
- **Kiểm thử tự động:** Bổ sung 4 test suites mới (36 tests mới) cho `dependencies`, `client`, `NewAppWizard` và `AppSummaryView`.

### Đăng ký doanh nghiệp mới (UI-03, chuẩn bị cho backend #35)
- **Màn hình chọn hình thức (`/register`):** Hiển thị 2 lựa chọn trực quan "Tạo doanh nghiệp mới" (dành cho người đại diện công ty) và "Tham gia doanh nghiệp có sẵn" (gửi yêu cầu cấp tài khoản, kế thừa R3 với nút quay lại "← Chọn lại").
- **Quy trình 2 bước tạo doanh nghiệp (`/register?type=tenant`):**
  - **Bước 1 (Thông tin doanh nghiệp):** Nhập tên doanh nghiệp, tự động chuyển đổi sang mã định danh slug chuẩn hóa tiếng Việt không dấu (`toTenantSlug`), hỗ trợ chỉnh sửa mã với xem trước đường dẫn `digix.app/t/<slug>`.
  - **Bước 2 (Tài khoản quản trị):** Nhập họ tên, email công việc, tên đăng nhập, mật khẩu kèm thanh đo độ mạnh mật khẩu và 4 quy tắc kiểm tra động (yêu cầu đạt tối thiểu 3/4), xác nhận mật khẩu và cam kết điều khoản.
  - **Trải nghiệm người dùng:** Rung thẻ khi có lỗi xác thực, tự động focus vào trường lỗi đầu tiên; khi mã doanh nghiệp đã tồn tại từ phản hồi API, tự động quay về bước 1 và focus vào ô mã doanh nghiệp; màn hình thành công hiển thị thông tin doanh nghiệp và tài khoản quản trị kèm gắn nhãn "bản thử" khi chạy chế độ mock.
- **Tầng kết nối API (`lib/registration/`):** Xây dựng server action `registerTenantAction` hỗ trợ 2 chế độ `mock` (mặc định) và `api` (chuẩn bị kết nối endpoint `POST /v1/public/tenant-registrations` của #35); bản đồ lỗi tiếng Việt đầy đủ.
- **Kiểm thử tự động:** Bổ sung 8 bài unit test cho `toTenantSlug` & `isValidTenantSlug` và 8 bài kiểm thử tích hợp giao diện cho toàn bộ luồng đăng ký.

### Tinh chỉnh giao diện theo bản xem thử demo-ui-2 (S2 · I2 · R3 · Q2)
- **S2 – Sidebar thu hẹp:** Mặc định thu gọn còn cột 76px trên máy tính. Rê chuột hoặc Tab bàn phím thì bung ra nổi đè lên nội dung (không đẩy/nhảy nội dung); nút Ghim thanh bên để giữ mở cố định 242px, trạng thái ghim được nhớ trong `localStorage`. Tooltip nổi khi thu gọn. Điện thoại (< 900px) giữ nguyên menu trượt drawer.
- **I2 – Icon web & Keycloak:** Áp dụng icon DigiX chính thức (ô vuông navy `#112B45`, chữ X trắng, nhánh teal `#2DD4BF`) thay thế icon mặc định Next.js trên web (`/icon.svg`, `/favicon.ico`, `/apple-icon.png`, `/manifest.json`) và trang đăng nhập Keycloak (`infra/keycloak/themes/digix/login/resources/img/icon.svg`).
- **R3 – Yêu cầu cấp tài khoản (`/register`):** Thay hộp thoại tự đăng ký chưa bật bằng trang/form Yêu cầu cấp tài khoản hoàn chỉnh với bố cục chia đôi (B) trên máy tính và thẻ kính (F) trên điện thoại; kiểm tra hợp lệ tiếng Việt; màn hình xác nhận "Đã gửi yêu cầu" ghi chú rõ API lưu yêu cầu thuộc phạm vi BE-08.
- **Q2 – Quên mật khẩu 3 bước:** Bổ sung thanh tiến trình 3 bước (Tài khoản → Kiểm tra email → Mật khẩu mới) trong theme Keycloak (`login-reset-password.ftl`, `info.ftl`, `login-update-password.ftl`); màn Kiểm tra email có thời hạn 5 phút, lưu ý Spam và nút gửi lại đếm ngược khóa 60 giây; màn Đặt mật khẩu mới tích hợp thanh đo độ mạnh mật khẩu và danh sách 4 quy tắc kiểm tra động; màn Đã đổi mật khẩu.

### Giao diện đăng nhập Keycloak (KC-01)
- Áp dụng giao diện đăng nhập nhận diện thương hiệu DigiX cho Keycloak realm `digix` (`infra/keycloak/themes/digix/login`):
  - Kế thừa `parent=base` để loại bỏ hoàn toàn PatternFly 5 CSS và tránh xung đột class; kiểm soát 100% markup FreeMarker.
  - Bố cục đáp ứng: Máy tính (≥ 900px) chia đôi theo mẫu B (panel navy bên trái, form trắng bên phải); Điện thoại (< 900px) thẻ kính mờ căn giữa theo mẫu F (backdrop-filter blur 16px, bo góc 22px, safe-area-inset).
  - Tự host 100% font chữ Be Vietnam Pro từ npm `@fontsource/be-vietnam-pro@5.3.0` (4 độ đậm 400/500/600/700 × 3 subset vietnamese/latin/latin-ext kèm `OFL.txt`), không gọi Google Fonts/gstatic.
  - Xây dựng lại toàn bộ các màn FreeMarker: `template.ftl`, `login.ftl`, `login-reset-password.ftl`, `login-update-password.ftl`, `info.ftl`, `error.ftl`, `login-page-expired.ftl`, `logout-confirm.ftl`.
  - Giữ nguyên 100% form action, CSRF token theo session URL của Keycloak, tên trường `username`, `password`, `rememberMe`, hidden `credentialId` và `session_code`.
  - Trạng thái client UX (`digix-login.js`): Khóa nút và hiện spinner sau khi submit (không disable input); cảnh báo Caps Lock; rung thẻ card khi có lỗi; nút toggle hiện/ẩn mật khẩu; tự động focus ô mật khẩu khi có lỗi.
  - Hỗ trợ tiếng Việt 100% cho mọi thông báo hệ thống Keycloak trong `messages_vi.properties`, cấu hình realm chỉ bật locale `vi`, không hiển thị bộ chọn ngôn ngữ.
  - Sửa theo review PR #28: hiển thị lỗi gộp username/password khi usernameHidden bật; bổ sung nút Hủy và tùy chọn đăng xuất các thiết bị khác khi cập nhật mật khẩu; ẩn link quay lại khi logoutConfirm.skipLink bật.

## 23/11/2026

### Thay đổi lớn (INT-01)
- Chuyển giao diện từ prototype `DagTool/fronfe@5a8f0b2` vào `apps/web` (Next.js App Router).
- CSS: Chuyển `styles.css` thành `app/(workspace)/workspace.css`, bọc 100% selector dưới tiền tố `.ws-root` để cô lập hoàn toàn giao diện khu làm việc, tránh ảnh hưởng tới trang chủ `/`, `/login`, `/register`. Gom toàn bộ hơn 300 mã màu hex và rgb thành các biến CSS token `--ws-*`.
- Bảo mật phiên & Tenant: Access token được xử lý hoàn toàn ở server (`server-only`), không bao giờ chuyển xuống client. Kiểm tra membership active từ `/v1/me`, lưu trữ tenant lựa chọn vào cookie httpOnly `ws-tenant`. Tự động chọn khi có 1 membership; bắt buộc chọn khi có nhiều hơn 1 membership.
- Màn hình Tổng quan (`/dashboard`): Tích hợp dữ liệu người dùng thật từ `/v1/me`, hiển thị tên thật, doanh nghiệp thật và chip vai trò tiếng Việt (`Nhân viên`, `Quản lý`, `Thiết kế`, `Xuất bản`, `Quản trị doanh nghiệp`). Khu vực 4 ô KPI và bảng danh sách gắn nhãn rõ ràng "DỮ LIỆU MẪU".
- Các màn hình dữ liệu mẫu: Chuyển đổi các màn hình `/apps`, `/tasks`, `/tasks/[id]`, `/records`, `/records/[id]`, `/reports`, `/assistant`, `/settings` sang React với mock data `catalogs` gắn cờ MẪU THỬ; topbar hiển thị pill `DỮ LIỆU MẪU`; thao tác ghi chỉ cập nhật tạm thời trong phiên kèm thông báo toast mẫu.
- Kết nối 5 API Builder M2 thật qua Gateway:
  - Bước 01 (`/builder/new`): `POST /v1/apps` với tính năng tự sinh mã ứng dụng `appKey` và kiểm tra regex `^[a-z][a-z0-9_-]{1,63}$`.
  - Bước 02 (`/builder/[appId]?step=source`): `POST /v1/apps/:appId/descriptions` lưu 7 phần mô tả nguồn, quản lý `revisionNo` và cảnh báo rời trang khi chưa lưu.
  - Bước 03 (`/builder/[appId]?step=normalize`): `POST /v1/apps/:appId/drafts/:version/normalize` đối chiếu 2 cột (mô tả gốc vs bản nháp) và danh sách `openIssues`.
  - Bước 04 (`/builder/[appId]?step=edit`): `GET` & `PATCH /v1/apps/:appId/drafts/:version` kèm `lockVersion`, modal chỉnh sửa có ràng buộc Poka-yoke, xử lý xung đột 409 `VERSION_CONFLICT` với nút sao chép JSON, chuyển đổi `transitions` sang câu tiếng Việt chỉ đọc.
  - Bước 05 (`/builder/[appId]?step=validate`): `POST /v1/apps/:appId/drafts/:version/validate` hiển thị kết quả kiểm tra với bảng lỗi tiếng Việt đầy đủ theo mã kiểm tra của hợp đồng, nút "Xem" chuyển thẳng tab lỗi.
- Loại bỏ tính năng mô phỏng: Xóa bỏ hoàn toàn `parseFlowSource`, `validateFlow`, nút "Chạy thử đường đi" mô phỏng 15.000.000đ, nút Thông báo và thẻ Hỗ trợ chưa có API.

## [v0.0.2] - 14/11/2026

### Bổ sung
- Tích hợp API Gateway với xác thực OIDC tại lớp biên.
- Bổ sung SeaweedFS làm kho lưu trữ đối tượng, hỗ trợ tải tệp lên theo tenant.
- Tích hợp Flowable để triển khai định nghĩa BPMN và xử lý quy trình, tác vụ theo tenant.

## [v0.0.1] - 11/11/2026

### Bổ sung
- Khởi tạo nền tảng Open Core với API, cơ sở dữ liệu hỗ trợ tenant và Keycloak để xác thực OIDC, phân quyền.
- Xây dựng giao diện trang chủ, đăng nhập và các trang web nền tảng.
