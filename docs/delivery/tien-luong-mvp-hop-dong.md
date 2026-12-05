# Tiền lương MVP — hợp đồng API, nguồn dữ liệu và kế hoạch tích hợp

**Trạng thái:** backend có code (module `apps/api/src/payroll/`, migration tạm đánh số `0015_payroll_foundation`). Frontend đang làm riêng. Chưa nối nguồn Employee/Chấm công thật. **Không** phải tính lương thật: chưa có thuế, BHXH, chuyển khoản, gửi phiếu tự động hay AI. Công thức mẫu và dữ liệu mẫu đều là dữ liệu bịa, có ghi "MẪU THỬ".
**Nguồn:** kế hoạch ba app của An (nhánh `andev/three-app-workstreams`, mục P1–P3), [thiết kế Tiền lương](../product/design/misa-tien-luong-hpdi-thiet-ke-giao-dien.md), [luồng liên app](../product/design/luong-du-lieu-employee-cham-cong-tien-luong-hpdi.md).

## 1. Mô hình

| Đối tượng | Bảng | Quy tắc |
| --- | --- | --- |
| Bộ quy tắc | `payroll_rule_sets` | Bất biến. Sửa thì tạo **revision mới** cùng `code`. `draft` → `approved`; người duyệt khác người tạo. Chỉ bộ đã duyệt mới được dùng để tính. |
| Kỳ lương | `payroll_periods` | `open` → `closed`. Đóng khi duyệt một lần tính. Sau khi đóng không nhập đầu vào và không tính thêm. |
| Lô đầu vào | `payroll_input_batches`, `payroll_input_lines` | Bất biến, ghim `source_type` (`manual`, `employee_share`, `attendance_snapshot`), `source_ref`, `source_revision`, `checksum`. |
| Lần tính | `payroll_runs`, `payroll_lines` | Mỗi lần tính là một run mới (`run_no` tăng dần). Run cũ đang mở chuyển thành `superseded`. Trạng thái: `draft` → `submitted` → `approved`/`rejected`. Mỗi kỳ có tối đa một run `approved`. |
| Phiếu lương | các dòng của run `approved` | Nhân viên chỉ xem dòng của chính mình (theo `membershipId`). |

**Engine công thức** (`payroll-formula.ts`):
- Dùng số thập phân cố định trên BigInt, không dùng số thực dấu phẩy động.
- Chỉ cho phép số, tên biến, `+ - * / ( )`, `min`, `max`, `round(x, 0..4)`. Không có eval, SQL hay truy cập thuộc tính.
- Mỗi thành phần chỉ được tham chiếu input đã khai báo hoặc thành phần đứng trước nó.
- Làm tròn kiểu half-up, theo `rounding` của từng thành phần.
- Thiếu input hoặc chia cho 0 thì dòng bị **chặn** (`blocked`, số tiền `NULL`), không quy về 0. Run còn dòng bị chặn thì không gửi duyệt được.
- Cùng bộ quy tắc và cùng lô đầu vào luôn ra cùng kết quả, cùng `inputHash`.

## 2. API (`/v1/apps/:appId/payroll`)

| Method | Đường dẫn | Quyền `hr.payroll.*` |
| --- | --- | --- |
| GET | `/rule-sets`, `/rule-sets/:id` | `rules.read` |
| POST | `/rule-sets` (`{code, name, inputs[], components[{code,name,kind,formula,rounding}]}`) | `rules.create` |
| POST | `/rule-sets/validate` (kiểm công thức, không lưu) | `rules.create` |
| POST | `/rule-sets/:id/actions/approve` | `rules.approve` |
| GET | `/periods`, `/periods/:id` (kèm `inputBatches`, `runs`) | `periods.read` |
| POST | `/periods` (`{code, name, startDate, endDate}`) | `periods.create` |
| POST | `/periods/:id/inputs` (`{sourceType:"manual", sourceRef?, lines[{employeeRecordId, employeeCode, fullName, membershipId?, values{tên: "số dạng chuỗi"}}]}`, tối đa 1000 dòng) | `inputs.import` |
| POST | `/periods/:id/inputs/sync` (lấy từ nguồn đã kết nối) | `inputs.import` |
| GET | `/periods/:id/inputs/:batchId` | `inputs.read` |
| POST | `/periods/:id/runs` (`{ruleSetId, inputBatchId}`) | `runs.compute` |
| GET | `/runs/:id` (kèm `lines`) | `runs.read` |
| POST | `/runs/:id/actions/submit` · `approve` (`{expectedVersion}`) · `reject` (`{expectedVersion, reason}`) | `runs.submit` · `runs.approve` · `runs.reject` |
| GET | `/payslips/me` (chỉ dòng của chính người gọi) | `payslips.read` |

Mọi lệnh ghi đều cần `Idempotency-Key`. Số tiền trả về dạng chuỗi thập phân.

Mã lỗi:
- `400 INVALID_PAYROLL_INPUT` (kèm `path`), `400 INVALID_PAYROLL_FORMULA` (kèm `reason`)
- `403 PAYROLL_SELF_APPROVAL`
- `404 PAYROLL_NOT_FOUND` (cả khi app chưa publish `hr.payroll`)
- `409`: `PAYROLL_PERIOD_CODE_EXISTS`, `PAYROLL_PERIOD_CLOSED`, `PAYROLL_RULE_SET_NOT_DRAFT`, `PAYROLL_RULE_SET_NOT_APPROVED`, `PAYROLL_RUN_STATUS_INVALID`, `PAYROLL_RUN_HAS_BLOCKED_LINES`, `PAYROLL_SOURCE_BLOCKED`, `PAYROLL_SOURCE_EMPTY`, `PAYROLL_MEMBERSHIP_INVALID`, `VERSION_CONFLICT`, `IDEMPOTENCY_KEY_REUSED`

## 3. Nguồn Employee và Chấm công

`PayrollSourcePort.load(scope, period)` trả về một trong hai:
- `{status:"ok", sourceType, sourceRef, sourceRevision, lines}`;
- `{status:"blocked_source", reason:"not_connected"|"not_granted"|"not_closed"}`.

Mặc định dùng `UnconnectedPayrollSource`: luôn `blocked_source/not_connected`, nên `/inputs/sync` trả `409 PAYROLL_SOURCE_BLOCKED`. Trong lúc chờ tích hợp, HR nhập lô `manual`. Lô này ghi rõ nguồn là thủ công, không giả làm nguồn tự động.

**Hợp đồng cần từ hai app kia** (không gọi trực tiếp bảng của họ):
- **Employee → Tiền lương:** `employeeRef {sourceAppId, employeeRecordId}`, mã NV, họ tên, `membershipId`, trạng thái và hiệu lực trong kỳ, `sourceVersion`. Chỉ đọc qua share được cấp và có thể thu hồi. Lương cơ sở có chia sẻ hay nhập ở app Tiền lương hay không: **cần An chốt (Q5)**.
- **Chấm công → Tiền lương:** chỉ dùng snapshot **đã chốt**, kèm `{snapshotId, periodId, revision}` để ghim vào `source_ref`/`source_revision`, và tên input khớp bộ quy tắc (ví dụ `work_days`, `standard_days`, `ot_hours`). Chưa chốt thì trả `not_closed`; chưa cấp hoặc đã thu hồi thì trả `not_granted`.
- Dữ liệu đến muộn sau khi kỳ đã đóng không sửa run đã duyệt. Mở lại kỳ hay tạo kỳ điều chỉnh: **cần chốt (Q5)**.

## 4. PR tích hợp (tách riêng)

Patch `payroll-dang-ky` chỉ sửa các file dùng chung: `catalog.registry.ts`/`catalog.types.ts` (feature `hr.payroll`, domain `hr`), `migrations.ts`, `app.module.ts` và test tương ứng. Khi gộp với Employee và Chấm công:
1. Đánh số migration cuối cùng theo thứ tự merge. Nếu `0015` đã bị dùng thì đổi id file này trước khi merge.
2. Đăng ký adapter thật cho `PAYROLL_SOURCE` thay `UnconnectedPayrollSource`.
3. Gateway: APISIX đã chuyển `/v1/*`, chỉ cần thêm ca smoke.
4. Runtime UI và vai trò mặc định: phần frontend.

## 5. Q5 cần An chốt

| # | Câu hỏi |
| --- | --- |
| Q5.1 | Công thức demo dùng những thành phần nào? Lương theo công, làm thêm, phụ cấp, khấu trừ tạm ứng? Có cần thuế/BHXH ở bản demo không (đề xuất: không)? |
| Q5.2 | Lương cơ sở lấy từ Employee (share) hay nhập ở Tiền lương? |
| Q5.3 | Làm tròn: theo từng thành phần đến đồng (đề xuất), hay chỉ làm tròn tổng? |
| Q5.4 | Ai lập, ai duyệt? Có cần nhiều cấp duyệt không (hiện tại: một cấp, người duyệt khác người lập và người gửi)? |
| Q5.5 | Kỳ đã chốt mà có dữ liệu đến muộn thì mở lại kỳ hay tạo kỳ điều chỉnh? |

## 6. Đã kiểm thử

Chạy trên PostgreSQL thật, cả DB sạch lẫn DB nâng cấp từ `0014`. Lệnh: `PAYROLL_TEST_DB=<db> npm test -- src/payroll`. Các trường hợp đã kiểm:
- Duyệt bộ quy tắc: chặn tự duyệt, tạo revision mới.
- Trùng mã kỳ.
- Dòng thiếu input bị chặn và không gửi duyệt được.
- Chặn dùng bộ quy tắc chưa duyệt.
- Idempotency; tính lại ra cùng `inputHash` và cùng tổng.
- Run cũ chuyển `superseded`.
- Chặn tự duyệt run, chặn `expectedVersion` cũ.
- Duyệt run thì đóng kỳ; kỳ đã đóng không tính lại được.
- Phiếu lương chỉ của chính mình.
- Cô lập giữa các app.
- Từ chối kèm lý do.
- Nguồn chưa kết nối bị chặn; nguồn giả lập trả `ok` thì tạo lô được.

Engine có test golden và test chặn biểu thức nguy hiểm.
