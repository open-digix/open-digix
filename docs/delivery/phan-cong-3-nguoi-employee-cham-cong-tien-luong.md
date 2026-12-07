# Ba công việc song song: Employee · Chấm công · Tiền lương

**Trạng thái:** đề xuất phân công, chưa xác nhận năng lực/giờ khả dụng hoặc quyết định nghiệp vụ Q1–Q6.
[Kế hoạch kỹ thuật chi tiết](ke-hoach-code-employee-cham-cong-tien-luong.md) định nghĩa backlog C/E/A/P/X, ràng buộc bảo mật và điều kiện nghiệm thu;
tài liệu này **chỉ tái phân công** để ba người có thể mở ba PR độc lập, không tuyên bố ba app đã chạy. Đối chiếu [thiết kế luồng liên app](../product/design/luong-du-lieu-employee-cham-cong-tien-luong-hpdi.md).

## Nguyên tắc độc lập

- **Ba nhánh/PR riêng, mỗi người sở hữu cả lát cắt API + Web + test của một app.** Không đồng thời sửa `catalog.registry.ts`, `app.module.ts`, `migrations.ts`, menu chung hoặc cùng một migration ID.
  Giao diện các điểm nối được mô tả trước bằng contract + dữ liệu **synthetic**, không gọi endpoint của app chưa sẵn sàng.
- **Độc lập về phát triển, không độc lập về nghiệp vụ:** Payroll chỉ tiêu thụ bảng công đã xác nhận; Chấm công chỉ dùng nhân viên được cấp phép.
  Các luồng tích hợp phải chờ cả ba PR và kiểm thử quyền. Demo stub không được coi là E2E thật.
- **Phân công theo tên là đề xuất:** Dũng phụ trách Employee + hợp đồng lõi; An phụ trách Chấm công; Duy Anh phụ trách Tiền lương.
  Kế hoạch v2.5 trước đó phân Duy Anh chủ yếu frontend, An backend: nếu không đủ năng lực/thời gian full-stack, cần đổi owner hoặc bố trí người hỗ trợ **trước khi nhận việc**; không coi đề xuất này là đã giao việc.
- Mỗi PR chỉ thêm tài nguyên của app mình, migration dải ID đã đặt trước (đăng ký trong một PR tích hợp, xem dưới); không amend/push nhánh của người khác. Có reviewer chéo, người viết không tự ký nghiệm thu.

## Contract chung cần đóng băng một lần trước khi chia nhánh

Chủ trì: **Dũng**, review bởi **An và Duy Anh**. Đầu ra là một PR/commit tài liệu nhỏ được duyệt **trước** khi bắt đầu ba nhánh, không phải bước phải đợi lúc runtime:

1. Chốt Q1–Q5 trong [kế hoạch gốc](ke-hoach-code-employee-cham-cong-tien-luong.md): ba published apps trong một tenant, phiên bản catalog, nghĩa ca/đơn, quy tắc công, đầu vào lương/rounding, quyền PII và chính sách giữ snapshot. Nếu chưa quyết định công thức lương, Duy Anh vẫn làm engine trên fixture giả; không công bố kết quả là lương thực.
2. Đóng băng `employee_ref = {tenantId, sourceAppId, employeeId}` (UUID, không dùng mã nhân viên hiển thị); `attendance_snapshot_ref = {tenantId, sourceAppId, snapshotId, periodId, revision}`. Mọi payload có `schemaVersion`, `sourceVersion`, `effectiveAt`, `recordedAt`, trạng thái duyệt; nguồn cung cấp **projection trường tối thiểu**.
3. Định nghĩa **ba quyền share read riêng**: Employee→Chấm công (trạng thái, đơn vị/vị trí, hiệu lực); Employee→Tiền lương (thuộc tính hợp đồng được duyệt); Chấm công→Tiền lương (snapshot công đã chốt và lineage được phép). Không truyền hồ sơ cá nhân đầy đủ, GPS/ảnh hoặc phiếu lương ngược về nguồn. Cơ chế share hiện tại trong code mới có `recordIds` cho vật tư: **mở rộng field projection, scope/expiry, revoke và consumer authorization là một PR nền riêng** (C2), hoặc ba app chỉ chạy độc lập và integration bị chặn. Dũng làm đầu mối contract; owner PR nền cần được xác nhận để không lén gán cho An/Duy Anh.
4. API của từng app nằm dưới `/v1/apps/:appId/`; tất cả kiểm tenant, published feature, app role/action, record/field/version và share mỗi lần đọc. Lệnh ghi có `expectedVersion`, `Idempotency-Key`; lỗi `401/403/404/409/422`. Mock contract được lưu trong test fixture thuộc từng app, ghi rõ **synthetic**, không tạo “mock backend” trong đường production.
5. Reserve mã migration **sau ID cuối thực tế tại thời điểm bắt đầu**, mỗi owner nhận dải/ID không trùng; người tích hợp thêm imports vào `migrations.ts` theo thứ tự sau review. Không cứng mã `0015` nếu người khác đã thêm migration. Đăng ký feature/catalog, `AppModule` và menu runtime **một lần tại PR tích hợp**, không để ba nhánh cùng sửa.

## Công việc 1 — Dũng: Employee

**Kết quả độc lập:** trên app Employee được seed/publish để kiểm thử, admin/HR tạo hồ sơ khi doanh nghiệp chưa có nhân viên;
cập nhật hiệu lực, liên kết tài khoản tùy chọn;
API xuất projection đúng quyền theo contract. **Không đợi Chấm công hoặc Payroll** để hoàn thiện/thử nghiệm app này.

| Nhóm         | Việc / đầu ra                                                                                                                                                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database/API | `employees`, `employee_assignments` hiệu lực, `employee_membership_links` nullable; code hiển thị unique trong app; CRUD + lịch sử không ghi đè; phân trang. Mapping không tự tạo quyền.                                                                                                                             |
| Identity     | Tái dùng `POST /v1/tenant/memberships` khi được chốt Q3: hiện có Keycloak và mật khẩu tạm trả một lần. Tách “chỉ tạo hồ sơ”, “liên kết tài khoản có sẵn”, “tạo tài khoản + liên kết”; không ghi mật khẩu vào Employee DB, xử lý Keycloak lỗi/retry/compensation. Mời tự đặt mật khẩu là cải tiến riêng, **chưa có**. |
| Quyền        | HR tạo/sửa theo phạm vi; nhân viên tự xem trường được cấp; quản lý không mặc định xem lương/giấy tờ. API projection riêng cho Attendance/Payroll qua share, có version/hiệu lực.                                                                                                                                     |
| Web          | Zero-state “Chưa có nhân viên”, thêm hồ sơ, chi tiết/lịch sử, trạng thái tài khoản; nếu tenant admin chưa có hồ sơ nhân viên vẫn dùng được màn thiết lập.                                                                                                                                                            |
| Test/DoD     | Tenant mới→admin→hồ sơ đầu tiên; không cần login để tạo hồ sơ; mã trùng, chuyển đơn vị giữa kỳ, cùng tên; direct URL/list/search sai quyền; Keycloak lỗi không để trạng thái “đã cấp tài khoản” sai; API contract tests với consumer giả.                                                                            |

**Phạm vi file chủ yếu:** `apps/api/src/employees/`, migration Employee mới, `apps/web/app/...` và client riêng Employee, test/fixture tương ứng. PR này **không** thay công thức công hoặc lương.

## Công việc 2 — An: Chấm công

**Kết quả độc lập:** app Chấm công có thể chạy trên danh sách nhân viên giả tuân contract; tạo ca/phân ca, nhận sự kiện, lập/duyệt đơn, đối soát và chốt snapshot. **Không** gọi trực tiếp bảng `employees` hoặc đợi Employee hoàn tất; adapter nguồn chỉ chuyển từ fake sang share resolver sau cổng tích hợp.

| Nhóm         | Việc / đầu ra                                                                                                                                                                                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database/API | Ca và phân ca có thời gian hiệu lực/múi giờ; `attendance_events` append-only, idempotency; `attendance_requests` + duyệt/từ chối; `attendance_periods/runs/snapshots` bất biến sau xác nhận, lineage tới sự kiện/đơn.                                                            |
| Quyền/nguồn  | Chỉ projection nhân viên Employee→Attendance được cấp; self chấm công/xem ca mình; người phân ca và approver riêng; cấm tự duyệt, chặn chốt khi ngoại lệ chưa xử lý.                                                                                                             |
| Web          | Lịch ca, chấm công, đơn, hộp việc duyệt, bảng công đối chiếu nguồn; trạng thái chưa share/thiếu công/đã chốt khác nhau.                                                                                                                                                          |
| Test/DoD     | Fixture Employee có hiệu lực theo ngày; ca qua nửa đêm/DST; chấm trùng/out-of-order; thiếu check-in không tự trừ lương; đơn chờ không tính; duyệt cạnh tranh; late event tạo bản đối soát mới, không sửa snapshot đã chốt; contract test snapshot xuất cho consumer Payroll giả. |

**Phạm vi file chủ yếu:** `apps/api/src/attendance/`, migration Attendance mới, Web/client Chấm công và fixture/test của app. PR này **không** ghi vào hồ sơ Employee, không tính lương.

## Công việc 3 — Duy Anh: Tiền lương

**Kết quả độc lập:** trên **fixture synthetic** Employee + snapshot công đã chốt, app Tiền lương tạo kỳ/quy tắc có phiên bản, nhập input, tính nháp, duyệt/chốt và phiếu cá nhân. **Không** cần chờ API Employee/Chấm công để code engine/UI; **không** gọi fixture trong production hoặc tuyên bố lương thật đã được tính đúng.

| Nhóm             | Việc / đầu ra                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database/API     | `payroll_periods/components/rules`, `input_batches`, `runs/lines`, `payslips` pin nguồn/version; engine decimal + rounding đã được chủ sản phẩm duyệt, whitelist công thức (không eval/SQL tenant); lệnh tính/retry idempotent. |
| Quyền/trạng thái | Người lập ≠ người duyệt nếu policy cấm; nháp→chờ duyệt→chốt; nhân viên chỉ xem phiếu mình; tách trạng thái phiếu và chi trả. Đọc Employee→Payroll và Attendance→Payroll qua **hai grant**, reject nguồn thiếu/chưa chốt.        |
| Web              | Cấu hình rule, kiểm đầu vào, bảng tính nháp có drill-down, duyệt/chốt, phiếu cá nhân; empty state trước khi có nguồn; che dữ liệu nhạy cảm trong KPI/log.                                                                       |
| Test/DoD         | Golden fixtures công thức đã duyệt; cùng input cho cùng kết quả; thiếu nguồn ≠ 0, share revoke chặn đọc mới; tính lại là run mới; tự duyệt/đọc phiếu người khác bị chặn; contract tests với nguồn HR/công giả.                  |

**Phạm vi file chủ yếu:** `apps/api/src/payroll/`, migration Payroll mới, Web/client Tiền lương và fixture/test của app. **Ngoài phạm vi:** biểu thuế/BHXH chưa thẩm định, ngân hàng, gửi phiếu tự động, AI. Nếu Duy Anh chỉ nhận frontend theo vai trò cũ, cần chuyển owner toàn lát cắt Payroll cho người full-stack hoặc chia lại trước khi khởi công; không thay chữ “độc lập” bằng API do người khác chưa nhận.

## Hợp nhất và nghiệm thu (không thuộc ba PR độc lập)

1. Sau khi ba PR và PR nền share được review, một **PR tích hợp nhỏ** đăng ký catalog/feature/runtime/menu/migrations theo thứ tự đã duyệt; resolve source adapters thật, bỏ fixture khỏi production. Owner PR tích hợp được thống nhất khi chốt contract; reviewer của cả ba app cùng duyệt. Không merge chồng ba bộ thay đổi vào file chung mà không review.
2. Tạo **ba app riêng** trong một tenant synthetic, cấp ba share tối thiểu. Chạy flow: đăng ký doanh nghiệp 0 nhân viên → tạo hồ sơ/tuỳ chọn tài khoản → phân ca/chấm công/duyệt đơn → chốt công → Payroll nhập đúng revision → tính/duyệt/chốt → self xem phiếu. Mọi source đều có quyền, hiệu lực và lineage.
3. Test âm qua Gateway và Web: sai tenant/app/role, share chưa cấp/thu hồi, mã nhân viên thay đổi, đơn chưa duyệt, công chưa chốt, event muộn, tính/retry cạnh tranh, xem phiếu người khác, AI-off, logout/đổi app cache. Lưu bằng chứng commit + test report; người viết app **không tự xác nhận** ca bảo mật của mình.
4. Gate phát hành: chi tiền thật/thuế thực tế **không nằm trong ba việc**; muốn mở cần quyết định chính sách, pháp lý, provider, đối soát và PR/kiểm thử riêng. Không đẩy mock/seed thành tính năng thật vì đã có PR giao diện.

**Tiến độ tham khảo:** ba người có thể làm song song **sau contract + phân dải migration**; không áp dụng tổng 8–14 tuần theo mô hình 1 BE + 1 FE của kế hoạch gốc như một deadline cho ba owner full-stack. Ước lượng lại sau xác nhận năng lực/giờ khả dụng, spike share field-level và phê duyệt quy tắc lương.
