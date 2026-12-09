# DailyShift — hợp đồng C0

**Nguồn chuẩn cho Người 1 (API), Người 2 (UI lịch), Người 3 (đối soát).**
Hợp đồng mô tả **một ca theo ngày của một nhân viên**, không phải mẫu ca hay
một dòng bảng công. Type hiện thực:
[`DailyShift`](../../../apps/api/src/attendance/attendance.types.ts).
Các route và payload ghi/đọc:
[attendance-daily-api-contract.md](attendance-daily-api-contract.md).
Quyết định nghiệp vụ cho giai đoạn sau C0:
[Quy tắc Chấm công v1](quy-tac-cham-cong-v1.md); các hành vi chưa có trong
API C0 không được coi là đã triển khai.

## Identity và dữ liệu

```ts
type DailyShift = {
  id: string;                   // UUID của attendance_shifts; dailyShiftId
  assignmentId: string;         // UUID của attendance_assignments
  applicationVersionId: string; // UUID phiên bản app khi tạo
  sourceVersion: number;        // phiên bản nguồn Employee lúc gán
  employeeRef: {
    tenantId: string;           // UUID, lấy từ session, không nhận từ client
    sourceAppId: string;        // UUID app nguồn Employee
    employeeId: string;         // UUID nhân viên ở app nguồn
  };
  localStartDate: string;       // YYYY-MM-DD tại timeZone
  startsAt: string;             // ISO-8601 UTC instant
  endsAt: string;               // ISO-8601 UTC instant
  timeZone: string;             // hiện chỉ Asia/Ho_Chi_Minh
  templateId: string | null;    // null nếu ca thủ công
  templateVersion: null;        // mẫu hiện chưa có version nghiệp vụ
  templateFingerprint: string | null; // SHA-256 nội dung mẫu khi tạo
  batchId: string | null;       // null nếu không thuộc đợt
  breakSnapshot: { startsAt: string; endsAt: string } | null; // HH:mm địa phương
  status: 'active' | 'cancelled';
  lockVersion: number;          // số nguyên dương, tăng khi hủy/thay đổi
  ruleVersion: null;            // chưa có rule tính công trên ca
};
```

**Bất biến C0:** ca đã phân bằng API mới có **một `id` và đúng một
`assignmentId`**, kể cả ca qua đêm; không tách thành hai ca/ngày. `id` không
phải `assignmentId`. Ca cũ dùng chung một shift cho nhiều assignment không
phải `DailyShift` C0; đọc qua API assignments cũ, không đưa vào list/detail
lịch ngày. Hủy giữ nguyên ID và assignment để truy lịch sử, không xóa chứng cứ.
Mọi ID và nguồn phải thuộc đúng tenant/app hiện tại, được kiểm quyền lại khi
đọc và ghi.

`startsAt` và `endsAt` là instant UTC, khoảng ca **`[startsAt, endsAt)`**:
ca kết thúc đúng lúc ca sau bắt đầu không chồng nhau. `localStartDate` lấy từ
`startsAt` theo `timeZone` của ca, **không** lấy ngày UTC. Bản ghi lịch qua
trang/tháng/kỳ được chọn theo `localStartDate` và tiếp tục phân trang đến
`nextCursor: null`, không coi trang đầu là toàn bộ nguồn.

## Fixture ca qua tháng (dùng chung cho UI và đối soát)

```json
{
  "id": "123e4567-e89b-42d3-a456-426614174001",
  "assignmentId": "123e4567-e89b-42d3-a456-426614174002",
  "applicationVersionId": "123e4567-e89b-42d3-a456-426614174003",
  "sourceVersion": 7,
  "employeeRef": {
    "tenantId": "123e4567-e89b-42d3-a456-426614174004",
    "sourceAppId": "123e4567-e89b-42d3-a456-426614174005",
    "employeeId": "123e4567-e89b-42d3-a456-426614174006"
  },
  "localStartDate": "2026-12-31",
  "startsAt": "2026-12-31T15:00:00.000Z",
  "endsAt": "2026-12-31T23:00:00.000Z",
  "timeZone": "Asia/Ho_Chi_Minh",
  "templateId": "123e4567-e89b-42d3-a456-426614174007",
  "templateVersion": null,
  "templateFingerprint": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "batchId": "123e4567-e89b-42d3-a456-426614174008",
  "breakSnapshot": null,
  "status": "active",
  "lockVersion": 1,
  "ruleVersion": null
}
```

Tại Việt Nam ca trên là **22:00 ngày 31/12 → 06:00 ngày 01/01**; UI hiển thị
`+1 ngày`. Query tháng 12 phải trả ca này, query tháng 01 không được trả nó
lần hai theo ngày bắt đầu. Người 3 phải lấy sự kiện đến hết `endsAt` của ca
tháng 12 (ví dụ punch-out 01/01 05:58), **không cắt ở 00:00 ngày 01/01**;
đối chiếu event với `employeeRef` và khoảng ca, không nối theo ngày UTC
hoặc chỉ vì thời điểm sự kiện nằm trong tháng. Event nguồn vẫn bất biến và
có thể tồn tại không có ca. `breakSnapshot` chỉ là tham chiếu, **không tự trừ
phút quan sát hay tính công/lương**.

## Ghi, trạng thái và phần chưa được phép suy diễn

- `POST /schedules/preview` chỉ đọc; `previewToken` pin phạm vi actor/app,
  lựa chọn, phiên bản app, fingerprint mẫu, quyền/phiên bản nguồn và xung đột.
  Token **không giữ chỗ**. `POST /schedules` kiểm lại trong transaction; stale
  trả `409`, không tạo nửa đợt; retry cùng key/payload không tạo đôi.
- `active → cancelled` cần `expectedVersion` và lý do; history ghi trước/sau
  append-only. Có punch/đơn/snapshot hoặc cắt ranh giới kỳ thì chặn, không
  thay nguồn âm thầm. Không có trạng thái `deleted`; `lockVersion` của ca
  độc lập với version của đơn, mẫu, app và snapshot kỳ.
- Chính sách nghỉ/lễ, nhiều ca không trùng trong một ngày, chọn nhóm/team,
  đổi giờ ca, và công được công nhận **chưa chốt**. C0 fail-closed: không tự
  cấp quyền nhóm, không tự khấu trừ nghỉ, không cho sửa ca có chứng cứ.

**Tích hợp kỳ (sau C0):** “ca thuộc kỳ” theo ngày bắt đầu đã được chốt tại
[Quy tắc Chấm công v1](quy-tac-cham-cong-v1.md). Review, confirm và
reconcile lấy ca theo thời điểm bắt đầu trong kỳ, mở cửa sổ sự kiện tới hết
ca và loại sự kiện thuộc ca bắt đầu kỳ trước. Ca 31/12 → 01/01 có thể chốt
vào tháng 12 sau khi ca kết thúc, qua cutoff, đủ nguồn và hết ngoại lệ;
test PostgreSQL bảo đảm không tính ca đó hai lần ở tháng 01. Nghiệm thu
gateway vẫn cần chạy với môi trường tích hợp đã seed.
