# F10 — Kế hoạch script tạo tài khoản và cấp quyền demo

**Trạng thái:** đề xuất triển khai, chưa có script và chưa chạy nghiệm thu F10.  
**Phụ thuộc:** rà lại hợp đồng role/permission sau khi #153 merge; ghi commit dùng làm baseline.  
**Phạm vi:** chỉ môi trường local/CI nghiệm thu riêng; không chạy trên production, không chạy tự động trong `make up`.

## Mục tiêu và ranh giới

Tạo bộ danh tính synthetic tái lập được để các thành viên chạy F10 từ môi trường sạch, thay vì tự tạo tài khoản Keycloak rồi thiếu ánh xạ PostgreSQL hoặc quyền theo app. Keycloak realm `digix` giữ danh tính đăng nhập; `identity_users`, `tenant_memberships`, `tenant_roles`/`membership_roles` giữ membership và role tenant; `application_roles`, `application_role_permissions`, `app_membership_roles` giữ quyền từng app. Không dùng Keycloak role thay quyền nghiệp vụ.

Seed tạo **điều kiện kiểm thử**, không tạo bằng chứng một ca `TC-*` đã đạt. Các luồng ERP/CRM vẫn phải chạy qua Web/API thật, có người chứng kiến và bằng chứng theo [kế hoạch nghiệm thu v2.5](../ke-hoach-nghiem-thu-v2.5.md).

## Fixture tối thiểu

| Tenant | Username dự kiến | Quyền cần kiểm sau khi app publish |
| --- | --- | --- |
| A | `admin.a` | `tenant_admin`; quyền designer/publisher theo kịch bản dựng app |
| A | `buyer.a` | `buyer` chỉ ở ERP A |
| A | `approver.a` | `approver` chỉ ở ERP A; khác danh tính người mua |
| A | `warehouse.a` | `warehouse` chỉ ở ERP A |
| A | `sales.a` | `sales` chỉ ở CRM A, không mặc nhiên vào ERP A |
| B | `admin.b` | `tenant_admin`; quyền dựng/xuất bản CRM B nếu cần |
| B | `sales.b` | `sales` chỉ ở CRM B |

Mỗi user có email `.test` và mật khẩu riêng cấp ngoài Git. Có thể thêm user thiếu quyền hoặc chỉ đọc để thử âm; không cấp quyền chéo tenant/app ngầm. Các vai trò và permission tham chiếu [ERP A](../../examples/erp-a-app-v2.5.json), [CRM A](../../examples/crm-a-app-v2.5.json), [CRM B](../../examples/crm-b-app-v2.5.json), nhưng phải đối chiếu với app **thực sự được publish** và code sau #153, không coi fixture JSON là bằng chứng app đã chạy.

## Giao diện lệnh dự kiến

Giữ nguyên `make seed` và `auth:demo:seed` hiện tại: chúng chỉ provision một user, tự cấp cả `employee` và `manager`, **không đủ** để nghiệm thu phân quyền F10. Thêm các lệnh riêng:

| Make ở repo root | npm trong `apps/api` | Thời điểm |
| --- | --- | --- |
| `make demo-users-seed` | `npm run demo:users:seed` | Sau khi DB/Keycloak healthy, trước khi dựng app |
| `make demo-users-assign` | `npm run demo:users:assign` | Sau khi ERP A, CRM A, CRM B được tạo/publish |
| `make demo-users-verify` | `npm run demo:users:verify` | Sau mỗi giai đoạn và trước khi chạy F10 |

Thêm bản npm `:prod` chạy `node dist/...` giống các script migration/seed hiện có. Make dùng biến `DC` hiện tại (`ENV=dev` ghép `compose.dev.yaml`, `ENV=prod` chỉ dùng `compose.yaml`) và một service thuộc Compose profile `demo` chạy trong mạng DB/Keycloak; npm trong container có thể chạy qua image API. Không yêu cầu host mở PostgreSQL ra cổng 5432. Cập nhật `make help` và hướng dẫn tương ứng. Tên lệnh là đề xuất, chốt khi triển khai.

Manifest có version và **không chứa secret**: tenant slug/name, username, email, display name, membership, role tenant, app key/role mong đợi. Cấu hình secret nằm trong môi trường local được bỏ qua bởi Git; không đưa mật khẩu/token vào manifest, `.env.example` hay tham số dòng lệnh. Hỗ trợ `--dry-run` để xem thay đổi dự kiến mà không ghi dữ liệu.

### Giai đoạn A: provision danh tính

1. Kiểm DB/Keycloak/issuer/realm, môi trường demo được bật rõ ràng và manifest hợp lệ; từ chối production. Mặc định chỉ cho phép fixture trên tenant do script quản lý; nếu tenant đã có từ đăng ký, yêu cầu chế độ gắn vào tenant hiện hữu được xác nhận riêng, không đổi tên/trạng thái tenant.
2. Tạo hoặc tra cứu Keycloak user theo username, đối chiếu email và lấy `sub`; không chiếm tài khoản trùng tên/email có thông tin khác. Tách phần có thể tái sử dụng từ `apps/api/src/dev/auth-demo-provisioner.ts`, nhưng không dùng hành vi tự reset password của seed cũ cho user đã tồn tại.
3. Upsert `identity_users` bằng `(identity_issuer, identity_subject)` và `tenant_memberships` bằng `(tenant_id, user_id)` trong transaction DB. Chỉ admin nhận `tenant_admin`; các user còn lại không nhận `manager` mặc định. Không tái kích hoạt tài khoản/membership bị vô hiệu hóa nếu không có xác nhận riêng.
4. In tenant ID, username, membership ID và trạng thái `created`/`existing`/`mismatch`; không in mật khẩu hoặc token. Nếu Keycloak thành công nhưng DB thất bại, ghi thông tin định danh an toàn để đối soát và chạy lại, không tuyên bố transaction xuyên hai hệ thống.

### Giai đoạn B: cấp quyền theo app

1. Nhận hoặc resolve ba app ID từ app key và tenant; xác nhận trạng thái publish và role/permission tồn tại theo cấu hình đã xuất bản.
2. Cấp đúng role theo bảng fixture; ưu tiên dùng luồng quản trị đang có tại `PUT /v1/apps/:appId/memberships/:membershipId/roles` (admin token + `X-Tenant-Id`) để giữ kiểm quyền và audit. Nếu CLI sử dụng service/repository trực tiếp, phải kiểm chứng audit tương đương; không chèn thẳng `app_membership_roles` rồi bỏ qua audit.
3. Role đã cấp đúng thì bỏ qua; role không có hoặc permission lệch thì báo lỗi và dừng. Không tự tạo role/permission thay cho Builder, không âm thầm thu hồi quyền ngoài manifest. Không cấp quyền ERP A cho sales A hoặc quyền app tenant A cho user B.

### Verify

Kiểm ánh xạ Keycloak `sub` ↔ `identity_users`, active tenant membership, role tenant, role/permission từng app và **sự vắng mặt** của quyền ngoài mong đợi; lệnh trả exit code khác 0 khi sai. Bổ sung smoke riêng qua đăng nhập OIDC/Gateway và `GET /v1/me` cho từng người để kiểm đường đi thật; kiểm DB thuần túy không chứng minh đăng nhập hoạt động. Thử thêm request được phép/bị từ chối ở đúng/sai app, tenant theo kịch bản F10; không ghi token trong log.

## An toàn và tính lặp lại

- Mặc định không xóa user, tenant, app, volume; không reset password/email/role của user đã có. Sai khác với manifest phải báo `mismatch` và yêu cầu người chạy xử lý có chủ đích.
- Mật khẩu riêng cho mỗi người dùng, chỉ dùng dữ liệu synthetic, truyền qua secret/env local; không commit hoặc in secret. Không dùng chung một mật khẩu mẫu cho cả bộ user.
- Provision DB dùng transaction cho từng đơn vị phù hợp; hai lần chạy liên tiếp không tăng số user, membership hoặc role assignment. Báo lỗi rõ từng bước nếu phụ thuộc chưa sẵn sàng.
- Dùng Compose project/volumes mới hoặc máy nghiệm thu riêng. Không chạy `down -v` trên project chứa dữ liệu của thành viên khác.

## Công việc triển khai và tiêu chí xong

1. Sau #153 merge: rà code/migration, danh mục role/permission, cách tạo/publish app; chốt manifest, app key/ID và việc dùng tenant có sẵn hay tenant do script tạo.
2. Viết CLI giai đoạn A và unit/integration test cho: user mới/đã có, chạy lặp, trùng username/email, sai `sub`, tài khoản bị vô hiệu hóa, DB lỗi sau khi Keycloak tạo user.
3. Viết CLI giai đoạn B và test cho: app chưa publish, thiếu role/permission, sai tenant, cấp lặp, không cấp chéo app, audit khi cấp role.
4. Thêm profile Compose, npm scripts, Make targets/help; viết README gồm thứ tự lệnh, secret local, output mẫu và xử lý lỗi. Chạy lint/build/test API.
5. Tự chạy từ Compose project sạch, chạy seed/assign hai lần và verify số lượng/quyền không đổi. Nhờ một thành viên khác làm theo tài liệu từ clone sạch, đăng nhập từng vai trò và kiểm cả ca cho phép lẫn từ chối.

**Hoàn thành** khi người khác dựng được bộ tài khoản từ tài liệu, xác minh được danh tính và quyền theo app bằng môi trường thật, không có secret trong repo/log, và không ảnh hưởng tenant test hiện tại. Biên bản F10 vẫn phải ghi riêng kết quả `Đạt`/`Không đạt`/`Chưa thử`, commit, môi trường, ID bản ghi, ảnh/API/log đã che token, người chạy và người chứng kiến.
