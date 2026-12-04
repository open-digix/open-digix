# API thành viên doanh nghiệp (v1)

Quản trị doanh nghiệp (`tenant_admin`) thêm người dùng mới, tạm khóa, mở khóa, gỡ và đặt lại mật khẩu cho thành viên của doanh nghiệp đang chọn. Mọi route cần `Authorization: Bearer` và `X-Tenant-Id`; thiếu vai trò `tenant_admin` trả `403 ROLE_REQUIRED`.

Vai trò ứng dụng (người mua, người duyệt, ...) vẫn gán qua `PUT /v1/apps/:appId/memberships/:membershipId/roles`.

## Route

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/v1/tenant/memberships` | Danh sách thành viên chưa bị gỡ |
| POST | `/v1/tenant/memberships` | Tạo tài khoản Keycloak với mật khẩu tạm và thêm vào doanh nghiệp |
| PATCH | `/v1/tenant/memberships/:membershipId` | Đổi trạng thái: `active`, `suspended`, `removed` |
| POST | `/v1/tenant/memberships/:membershipId/reset-password` | Cấp mật khẩu tạm mới |

### GET `/v1/tenant/memberships`

```json
{
  "memberships": [
    {
      "membershipId": "uuid",
      "name": "Nguyễn Văn Bình",
      "email": "binh@example.com",
      "status": "active",
      "roles": ["tenant_admin"],
      "joinedAt": "2026-12-04T01:00:00.000Z"
    }
  ]
}
```

`roles` là vai trò cấp doanh nghiệp; mảng rỗng nghĩa là thành viên thường.

### POST `/v1/tenant/memberships`

Body (không nhận trường khác, không nhận mật khẩu):

```json
{
  "lastName": "Nguyễn Văn",
  "firstName": "Bình",
  "email": "binh@example.com",
  "username": "binh",
  "role": "member"
}
```

- `role`: `member` (mặc định) hoặc `tenant_admin`.
- `username`: 3–64 ký tự, bắt đầu bằng chữ thường; `[a-z0-9._-]`.

Phản hồi `201`, header `Cache-Control: no-store`:

```json
{
  "member": { "membershipId": "uuid", "name": "Nguyễn Văn Bình", "email": "binh@example.com", "status": "active", "roles": [], "joinedAt": "..." },
  "username": "binh",
  "temporaryPassword": "<chỉ trả một lần>"
}
```

Mật khẩu tạm 14 ký tự, sinh bằng CSPRNG. Keycloak lưu credential `temporary: true` và required action `UPDATE_PASSWORD`, nên người dùng phải đặt mật khẩu mới ở lần đăng nhập đầu. Mật khẩu không được lưu ở DigiX, không ghi log, không ghi audit.

Thứ tự: tạo user Keycloak, rồi một giao dịch DB tạo `identity_users`, `tenant_memberships` (`active`), gán `tenant_admin` nếu chọn, ghi audit `tenant.member.created`. Nếu DB lỗi, user Keycloak vừa tạo bị xóa; xóa lỗi thì ghi log `tenant_member.create.reconciliation_required` (không có mật khẩu).

### PATCH `/v1/tenant/memberships/:membershipId`

Body `{ "status": "suspended" }`. Phản hồi `{ "membershipId", "status", "changed" }`; gửi trùng trạng thái hiện tại trả `changed: false`.

- Thành viên `suspended` hoặc `removed` bị chặn ở `TenantContextGuard` (`403 TENANT_ACCESS_DENIED`), vai trò ứng dụng được giữ nguyên.
- `removed` không đổi lại được từ API này.
- Giao dịch khóa dòng `tenants` (`FOR UPDATE`) trước khi đếm quản trị, để hai quản trị không khóa nhau cùng lúc.
- Audit `tenant.member.status_changed` với `fromStatus`, `toStatus`.

### POST `/v1/tenant/memberships/:membershipId/reset-password`

Phản hồi `200`, `Cache-Control: no-store`: `{ "membershipId", "temporaryPassword" }`. Audit `tenant.member.password_reset` (không có mật khẩu).

Chỉ đặt lại được khi tài khoản **chỉ** thuộc doanh nghiệp này và đăng nhập bằng realm DigiX; tránh việc quản trị doanh nghiệp A đổi mật khẩu của người cũng là thành viên doanh nghiệp B.

## Mã lỗi

| HTTP | `error.code` | Khi nào |
|---|---|---|
| 400 | `INVALID_TENANT_MEMBER_INPUT` | Body sai; `error.details` liệt kê từng trường |
| 400 | `INVALID_MEMBERSHIP_ID` | `membershipId` không phải UUID |
| 400 | `PASSWORD_POLICY_REJECTED` | Keycloak từ chối mật khẩu tạm theo chính sách realm |
| 403 | `ROLE_REQUIRED` | Người gọi không phải `tenant_admin` |
| 404 | `MEMBERSHIP_NOT_FOUND` | Không có thành viên trong doanh nghiệp đang chọn, hoặc đã gỡ (khi đặt lại mật khẩu) |
| 409 | `EMAIL_TAKEN` / `USERNAME_TAKEN` | Keycloak đã có tài khoản trùng |
| 409 | `CANNOT_CHANGE_OWN_MEMBERSHIP` | Tự khóa / gỡ chính mình |
| 409 | `LAST_TENANT_ADMIN` | Thao tác làm doanh nghiệp không còn quản trị đang hoạt động |
| 409 | `MEMBER_STATUS_LOCKED` | Thành viên đã `removed` hoặc đang `invited` |
| 409 | `USE_ACCOUNT_PAGE` | Tự đặt lại mật khẩu của mình (dùng trang tài khoản Keycloak) |
| 409 | `MEMBER_SHARED_ACCOUNT` | Tài khoản còn thuộc doanh nghiệp khác |
| 409 | `MEMBER_EXTERNAL_IDENTITY` | Thành viên đăng nhập qua nhà cung cấp khác |
| 503 | `UNAVAILABLE` | Keycloak Admin API không phản hồi |

## Keycloak

`infra/keycloak/digix-realm.json` thêm `passwordPolicy`: `length(8) and notUsername(undefined) and passwordHistory(3)`. File realm chỉ được import khi Keycloak khởi tạo lần đầu; môi trường đã chạy cần cập nhật bằng Admin Console (Realm settings → Authentication → Policies → Password policy) hoặc `kcadm.sh update realms/digix -s 'passwordPolicy=...'`.

Chưa có trong đợt này: email mời (cần SMTP), form "Yêu cầu cấp tài khoản" có duyệt, thêm người đã có tài khoản ở doanh nghiệp khác.
