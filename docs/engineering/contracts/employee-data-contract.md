# Employee data contract v1.0

**Trạng thái:** contract kỹ thuật cho tích hợp đọc; không phải module HR đã triển khai.

Contract này định nghĩa tập dữ liệu tối thiểu mà ứng dụng Employee có thể cung cấp cho Chấm công, Tiền lương hoặc Danh bạ. Nó bám theo nghiệp vụ Employees của Odoo nhưng không sao chép toàn bộ hồ sơ Odoo sang ứng dụng nhận.

## Mục đích

- Giữ `employeeRef` ổn định trong cùng tenant bằng `sourceAppId + sourceRecordId`.
- Cho phép bên nhận biết mã nhân viên, liên kết tài khoản, người duyệt, trạng thái và khoảng hiệu lực.
- Giữ nguồn, phiên bản, revision, grant và request để truy vết và đối soát.
- Chặn lộ dữ liệu không cần thiết như lương, giấy tờ định danh, thông tin liên hệ riêng, PIN, badge, GPS và tệp hồ sơ.

## Payload chuẩn

```ts
{
  contractSchemaVersion: "1.0",
  employeeRef: {
    sourceAppId: "<employee-app-id>",
    sourceRecordId: "<employee-record-id>"
  },
  employeeCode: "E-001",
  accountRef: {
    userId: "<user-id>",
    membershipId: "<membership-id>"
  },
  approverRef: {
    employeeRecordId: "<approver-record-id>",
    membershipId: "<approver-membership-id>"
  },
  employmentStatus: "active",
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  effectiveTo: null,
  departmentRef: "<department-record-id>",
  positionRef: "<position-record-id>",
  provenance: {
    sourceAppId: "<employee-app-id>",
    sourceRecordId: "<employee-record-id>",
    sourceVersion: 3,
    sourceRevision: 7,
    schemaVersion: "2.5",
    effectiveAt: "2026-12-06T08:00:00.000Z",
    recordedAt: "2026-12-06T08:00:00.000Z",
    approvalState: "approved",
    grantId: "<share-grant-id>",
    requestId: "<request-id>"
  }
}
```

`accountRef`, `approverRef`, `effectiveTo`, `departmentRef` và `positionRef` có thể rỗng theo hồ sơ và mục đích đọc. `employmentStatus` nhận `active`, `on_leave`, `suspended` hoặc `terminated`.

## Quy tắc an toàn

1. `tenantId`, `sourceAppId`, `targetAppId`, membership và grant phải do server lấy từ context/quyền hiện hành. Client không được dùng các giá trị tự gửi để chứng minh phạm vi.
2. Provider phải kiểm lại tenant, app nguồn, app đích, grant, permission và thời điểm hiệu lực ở mỗi lần đọc.
3. Chỉ mapper allow-list được đưa dữ liệu Employee vào contract. Không dùng spread toàn bộ `data` nguồn.
4. Mỗi lần đọc phải có `requestId`; khi chuyển tiếp hoặc retry, phía nhận dùng source revision và mục đích để chống nhân đôi.
5. Dữ liệu bị thu hồi hoặc chưa được duyệt không được trả như dữ liệu hợp lệ. Bên nhận phải biểu diễn trạng thái bị chặn, không chuyển thành giá trị 0/rỗng có vẻ hợp lệ.
6. Contract này chỉ là quyền đọc. Nó không cấp quyền ghi vào Employee, không cấp quyền AI và không tự tạo liên kết giữa các ứng dụng.

## Cách dùng trong mã API

- Kiểu chuẩn: `apps/api/src/employee-contract/employee-contract.types.ts`.
- Mapper allow-list: `employee-contract.mapper.ts`.
- Validator: `employee-contract.validator.ts`.
- Ranh giới provider cho Chấm công/Tiền lương: `employee-contract.port.ts`.
- Facade fail-closed kiểm tra lại response của provider: `employee-contract.service.ts`.

Consumer nên gọi `EmployeeContractService.read()` thay vì gọi provider trực tiếp. Facade kiểm tra lại record/app/grant, trạng thái `approved`, và khoảng hiệu lực tại thời điểm yêu cầu. Provider vẫn phải kiểm quyền database ở phía server; facade không thay thế authorization hoặc grant lookup.

Phần provider thực tế sẽ được nối vào module Employee khi module đó có schema, permission và cơ chế grant đã được chốt. Chấm công và Tiền lương không nên tự query bảng Employee hoặc phụ thuộc vào `application_version_id` của dữ liệu nghiệp vụ.

## Ngoài phạm vi của contract này

- Tạo/sửa/xóa hồ sơ Employee.
- Cấp hoặc thu hồi liên kết chia sẻ.
- API đồng bộ Chấm công hoặc Tiền lương.
- Quy tắc tính công, tính lương, thuế, bảo hiểm.
- Giao diện HR và workflow onboarding/offboarding.

## Employee MVP đã triển khai

Module `hr.employees` hiện đã có catalog, API CRUD tối thiểu và lưu trữ theo
`tenant_id + application_id`. Bản ghi vẫn giữ `application_version_id` để truy
vết phiên bản tạo dữ liệu, nhưng các API đọc không lọc theo version; vì vậy
publish version mới không làm mất hồ sơ nhân viên cũ.

- Migration: `0016_employee_records` (`0015` được giữ nguyên vì đã có môi trường
  khác áp dụng).
- API: `GET/POST /v1/apps/:appId/employees`, `GET /:employeeId` và
  `POST /:employeeId/actions/update`.
- Quyền: `hr.employees.employees.read/create/update`; feature phải được bật ở
  published config, request luôn bị giới hạn theo tenant và application.
- Input chỉ allow-list các trường hồ sơ công việc MVP; lương, giấy tờ định danh,
  mật khẩu, PIN, badge, GPS và dữ liệu nhạy cảm bị từ chối.
- AI runtime có thể đọc danh sách nhân viên hiện tại qua permission
  `hr.employees.employees.read`, giới hạn 25 dòng và không đọc dữ liệu ngoài
  tenant/application.

Các luồng chia sẻ Employee sang Chấm công hoặc Tiền lương vẫn phải đi qua
`EmployeeContractService` và grant riêng; module này không tự cấp quyền chia sẻ
và không tự thực hiện tính công/tính lương.

## Xóa mềm hồ sơ nhân viên

- Migration `0023_employee_soft_delete` thêm `deleted_at` và `deleted_by_membership_id`.
- `POST /v1/apps/:appId/employees/:employeeId/actions/delete` yêu cầu
  `Idempotency-Key`, `{ "reason": "...", "expectedVersion": 1 }` và quyền
  `hr.employees.employees.delete`; xóa tăng `lock_version` và ghi audit.
- Hồ sơ đã xóa không xuất hiện trong API danh sách, chi tiết, tra cứu theo mã
  hoặc lịch sử; không thể sửa hoặc liên kết tài khoản. Bản ghi vẫn được lưu để
  có thể khôi phục qua AI restore trong cửa sổ cho phép.
- AI chỉ được xóa qua plan `employees.soft_delete` đã kiểm tra và phê duyệt
  bởi người thứ hai; câu chat chứa lệnh xóa đơn thuần không tạo đề xuất.
  Thao tác này không thay đổi contract chia sẻ chỉ-đọc ở trên.
