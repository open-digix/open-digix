# UI lịch ca theo ngày (Gói 02 — Người 2)

Triển khai theo `docs/product/design/ke-hoach-cham-cong-02-ui-lich-ca.md`, nối với API lịch ca thật trên `main` (#278, #279, #280):
`docs/product/design/attendance-daily-shift-c0.md` và `attendance-daily-api-contract.md`.

## Trạng thái

- **Tắt mặc định.** Trang chỉ mở khi `ATTENDANCE_SCHEDULE_UI_ENABLED=true` cùng cờ Chấm công (`availability.ts`). Chưa gắn vào sidebar.
- **Test hiện là unit/component** (API giả lập bằng fixture MẪU THỬ); SQL phần C1 có integration test PostgreSQL, nhưng vẫn cần chạy thử Web → Gateway → API thật trước khi bật cờ.

## Route

| Route | Nội dung |
|---|---|
| `/app/{appId}/cham-cong/lich-ca` | Phân lịch (xem trước → xác nhận), lưới tháng/tuần, ngày, danh sách; panel chi tiết + hủy một ngày |
| `/app/{appId}/cham-cong/lich-cua-toi` | Lịch của tôi (tuần mặc định trên điện thoại) |

URL dùng chung cho mọi kiểu xem: `view` (`thang` · `tuan` · `ngay` · `danh-sach`), `thang`, `ngay`, `q`, `trang-thai`, `trang`.

## Endpoint (chỉ `actions.ts` biết hình dạng payload API)

| Hàm | Endpoint API C0 | Quyền |
|---|---|---|
| `listShiftTemplates` | `GET /templates` | |
| `previewSchedule` | `POST /schedules/preview` (không ghi) | `assignments.create` |
| `applySchedule` | `POST /schedules`: cùng lựa chọn + `previewToken`, header `Idempotency-Key` | `assignments.create` |
| `listSchedule` | `GET /schedule?fromDate&toDate&limit=100&cursor[&teamId]`, đọc **hết** các trang; kèm `GET /employees` để hiện tên | `assignments.read_team` |
| `listScheduleTeams` | `GET /schedule/teams`, nhóm được cấp và cờ `allTeams` cho quản trị doanh nghiệp; ca của nhân viên chọn mình làm người duyệt vẫn hiện khi chưa có nhóm | `assignments.read_team` |
| `listMySchedule` | `GET /schedule/me`, đọc hết các trang và đơn liên quan | `assignments.read_self` |
| `getDailyShift` | `GET /schedule/{id}` → DailyShift + `history` | `assignments.read_team` |
| `cancelShift` | `POST /schedule/{id}/cancel` `{ expectedVersion, reason }` | `assignments.change` |
| `previewShiftEdit` / `editShift` | `POST /schedule/{id}/edit/preview` và `/edit` | `assignments.change` |

Chuyển đổi trong `actions.ts`:
- Thứ trong tuần: UI dùng 1 = T2 … 7 = CN, API dùng 0 = CN.
- Trạng thái xem trước: `ready` → sẽ tạo, `existing` → ngày đã có ca, `overlap` → trùng giờ, `closed_period` → kỳ đã chốt, `unavailable` → nhân viên không hợp lệ.
- Lịch sử: `{ from, to, reason, changedAt }` → dòng Tạo / Hủy / Thay đổi.
- Tên mẫu ca và tên nhân viên được gắn thêm phía UI. Không đọc được danh sách nhân viên (403) thì vẫn hiện lịch, tên để "Nhân viên liên quan".

## Quy tắc UI đã cài

- Đổi bất kỳ đầu vào nào thì bản xem trước hết hiệu lực. Chỉ xác nhận khi server trả `canApply = true` (mọi dòng đều `ready`).
- Tối đa 100 nhân viên, 62 ngày mỗi lần.
- Chỉ báo "đã phân" khi API trả thành công. `409 SCHEDULE_STALE` / `SCHEDULE_KEY_CONFLICT` xóa bản xem trước, bắt xem trước lại. Thử lại dùng cùng `Idempotency-Key`; nếu server trả `replayed` thì báo "đã được phân trước đó".
- Ca qua đêm thuộc ngày bắt đầu, một ID, hiển thị "+1 ngày".
- Hủy và đổi giờ cần lý do ≥ 10 ký tự trong UI và `expectedVersion`; đổi giờ phải xem tác động trước. `409 SCHEDULE_EVIDENCE_LOCKED` (có chấm công, đơn hoặc kỳ chốt) chặn và dẫn sang đơn điều chỉnh; `409 SCHEDULE_VERSION_CONFLICT` tải lại ca.
- Lịch nghỉ/lễ C1 chỉ trả `dayMarks` khi chọn nhóm được giao. Ngày nghỉ/lễ không tự phân ca; người phân ca chọn ngoại lệ ngày và lý do rồi preview lại. Không tự tính công lễ hoặc làm thêm.
- Lỗi 403 hoặc đổi app xóa dữ liệu đang hiển thị. Chỉ tải khoảng ngày đang xem.
- Quyền hiện nút (`SCHEDULE_PERMISSIONS`) chỉ là gợi ý giao diện; server quyết định theo bản ghi.
