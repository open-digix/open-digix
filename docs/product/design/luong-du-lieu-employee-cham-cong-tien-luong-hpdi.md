# Luồng Employee → Chấm công → Tiền lương theo H-P-D-I

**Trạng thái:** thiết kế liên ứng dụng **đề xuất**, chưa triển khai/kiểm thử; không phải API, migration hay quy tắc tính lương đã chốt.  
**Tham chiếu:** [kiểm kê Odoo Employees](kiem-ke-chuc-nang-odoo-digix1.md), [AMIS Chấm công](kiem-ke-chuc-nang-misa-cham-cong.md), [AMIS Tiền lương](kiem-ke-chuc-nang-misa-tien-luong.md); ba bản thiết kế [Employees](employees-hpdi-thiet-ke-giao-dien.md), [Chấm công](misa-cham-cong-hpdi-thiet-ke-giao-dien.md), [Tiền lương](misa-tien-luong-hpdi-thiet-ke-giao-dien.md). [Sơ đồ dòng dữ liệu](luong-employee-cham-cong-tien-luong.html) là bản tóm tắt trực quan, không thay các điều kiện bên dưới.

> Hình minh họa của người yêu cầu gợi ý nhánh **tạo ca → phân ca → chấm công / tạo đơn → dữ liệu công → chuyển tính lương**. Bản thiết kế này giữ cấu trúc đó, nhưng thêm điều kiện **quyền chia sẻ, duyệt, khóa kỳ, truy nguồn và đối soát chi trả**. Không hiểu mũi tên giữa hai app là quyền truy cập dữ liệu mặc định; không coi “đã chuyển tính lương” là “đã thanh toán”.

## 1. Phạm vi và ranh giới

Ba app là ba ngữ cảnh nghiệp vụ độc lập trong **cùng tenant**:

1. **Employee** sở hữu hồ sơ nhân sự và sự kiện hiệu lực: mã định danh nội bộ, trạng thái làm việc, đơn vị/vị trí, lịch làm việc cơ sở, các thuộc tính được phép dùng để tính công/lương.
2. **Chấm công** sở hữu ca, phân ca, sự kiện giờ vào/ra, đơn nghỉ/đổi ca/cập nhật công, quyết định duyệt và **bảng công đã xác nhận**.
3. **Tiền lương** sở hữu danh mục thành phần, mẫu/công thức có phiên bản, kỳ và bản chạy tính lương, phiếu lương, bảng chi trả và kết quả đối soát.

Phải có **liên kết chia sẻ tường minh cùng tenant** giữa từng cặp app: app nguồn/đích, loại dữ liệu, phạm vi bản ghi/trường, quyền hành động, thời hạn, người cấp; mỗi truy vấn kiểm lại quyền hiện hành và audit. Dữ liệu có thể được *đọc thành bản sao đầu vào có nguồn* cho tác vụ tính toán; không tạo quyền ghi ngược vào app nguồn. Thu hồi liên kết chặn **truy cập mới**, kể cả cache/search; snapshot đã dùng cho kỳ chốt xử lý theo chính sách giữ chứng cứ/thu hồi/quyền, **không tự xóa hay sửa lại lịch sử**. Không liên kết chéo tenant. Căn cứ: [SRS FR-WRK-06](../requirements/SRS%20DigiX%20Lab%20-%20%C4%90%E1%BA%B7c%20t%E1%BA%A3%20y%C3%AAu%20c%E1%BA%A7u%20ph%E1%BA%A7n%20m%E1%BB%81m.md) và [thiết kế dữ liệu đa ứng dụng](../../engineering/architecture/du-lieu-da-ung-dung-v2.5.md). Liên kết **không tự cấp quyền AI**.

## 2. Luồng hoạt động đầu-cuối

| Bước / chủ thể | Dữ liệu vào → dữ liệu ra | Chốt chặn và trạng thái |
| --- | --- | --- |
| **1. HR — Employee** | Hồ sơ hợp lệ, đơn vị/vị trí, thời điểm hiệu lực, định danh nhân viên → sự kiện `employee_changed` hoặc bản đọc theo phiên bản. | Chỉ trường cần dùng; mã nhân viên là mã hiển thị, **không** dùng làm khóa xuyên app. Người nghỉ việc/chuyển đơn vị giữa kỳ phải có lịch sử hiệu lực, không sửa đè. |
| **2. Quản lý ca — Chấm công** | Thuộc tính nhân sự được chia sẻ → ca và phân ca có khoảng ngày/giờ, múi giờ, phiên bản. | Phân ca thuộc app Chấm công; không giả định trường “giờ làm việc” ở Employee tự động là ca chấm công. Xung đột ca/thiếu người phải xử lý trước. |
| **3. Nhân viên/thiết bị — Chấm công** | Phân ca + sự kiện chấm vào/ra (thiết bị/app/manual theo cấu hình) → bản ghi giờ công có nguồn. | Lưu `event_at`, múi giờ, `received_at`, nguồn và khóa chống trùng. Thiếu đồng bộ ≠ vắng mặt; thiếu giờ vào/ra → **cần đối soát**, không tự trừ lương. GPS/ảnh chỉ khi có cơ sở và quyền riêng, không chuyển sang Payroll mặc định. |
| **4. Nhân viên/quản lý — đơn** | Nghỉ, đổi ca, làm thêm, công tác, cập nhật công → yêu cầu, bước duyệt, quyết định và lý do. | Đơn nháp/chờ duyệt không tự thay công. API chặn tự duyệt khi quy trình cấm, xử lý lại task và yêu cầu thiếu chứng từ theo cấu hình. Đơn đã duyệt tác động theo hiệu lực/quy tắc cụ thể, không mặc định mọi đơn nghỉ được trả lương. |
| **5. HR/đối soát — Chấm công** | Sự kiện + phân ca + đơn **đủ điều kiện** → bản công chi tiết/tổng hợp, lần tính và `attendance_snapshot` cho kỳ. | Dùng phiên bản quy tắc, ghi khoản điều chỉnh/lý do, khóa snapshot **sau xác nhận**, có người/thời điểm. Sự kiện đến muộn sau khóa tạo phiên đối soát/chênh lệch, không sửa âm thầm snapshot cũ. |
| **6. Người lập lương — Tiền lương** | Snapshot công **đã xác nhận** + thuộc tính nhân sự được cấp + nguồn khác có hợp đồng riêng → `payroll_input_batch` và bản chạy tính nháp. | Đọc qua quyền chia sẻ còn hiệu lực; kiểm kỳ, đơn vị, múi giờ, đủ nguồn, chống trùng. Không có dữ liệu ≠ 0. Pin nguồn, quy tắc và phiên bản app; không tự kéo dữ liệu từ app khác không được cấp. |
| **7. Người duyệt — Tiền lương** | Bản nháp + công thức/thuế/bảo hiểm được kiểm định → bảng lương chờ duyệt → bản chốt/phiếu lương. | Tách lập–duyệt, xem khác biệt, giải thích từng dòng theo nguồn. Tính lại tạo lần chạy mới; điều chỉnh kỳ đã chốt theo quy trình mới, không ghi đè. Không dùng công thức mẫu MISA làm luật áp dụng. |
| **8. Người chi — Tiền lương** | Bảng **đã chốt** → đề nghị/bảng chi → trạng thái gửi lệnh → xác nhận ngân hàng/đối soát. | Quyền chi riêng, xác nhận số tiền/người nhận; timeout không tự retry chuyển tiền. Chỉ “đã chi” khi có chứng cứ đáng tin; gửi phiếu lương, duyệt và thanh toán là các trạng thái khác nhau. |
| **9. Báo cáo & trợ lý** | Các snapshot/kết quả có quyền → KPI và gợi ý có dẫn nguồn. | Báo cáo truy về nguồn theo quyền. AI chỉ dùng nguồn được **chọn riêng**, đúng tenant/app/version/người hỏi; AI-off thì H/P/D chạy bình thường. |

**Nhánh song song:** đơn đã duyệt và sự kiện chấm công cùng hội tụ vào bước 5; đơn không phải “bản ghi chấm công”. Dữ liệu Employee có thể được đọc riêng ở bước 2 và 6 nếu có **hai liên kết quyền riêng**; Chấm công không tự chuyển toàn bộ hồ sơ cá nhân sang Tiền lương.

## 3. Dữ liệu liên kết tối thiểu

Các tên dưới đây là **khái niệm/hợp đồng đề xuất**, không phải bảng/API hiện có:

| Chủ sở hữu → bên nhận | Đối tượng / khóa liên kết và dữ liệu tối thiểu | Không chuyển mặc định |
| --- | --- | --- |
| Employee → Chấm công | `employee_ref` bất biến trong tenant, gồm `source_app_id`, `employee_record_id`; trạng thái và `effective_from/to`, đơn vị/vị trí, lịch cơ sở chỉ nếu cần, `source_version`/`updated_at`. | Lương, số tài khoản, giấy tờ định danh, thông tin cá nhân, hồ sơ sức khỏe. |
| Employee → Tiền lương | Cùng `employee_ref` qua **liên kết cấp riêng**; trạng thái/đơn vị theo ngày hiệu lực, thuộc tính hợp đồng hoặc lương cơ sở **chỉ trường được phép**; nguồn/phiên bản. | Bản sao toàn bộ hồ sơ, quyền xem phiếu của người khác, GPS/ảnh. |
| Chấm công → Tiền lương | `attendance_snapshot_id`, `employee_ref`, `period_id`, đơn vị, ngày/giờ công và phân loại đã xác nhận, khoản làm thêm/nghỉ có quy tắc, `rule_version`, `approved_at/by`, `source_event_refs`, `source_request_refs`, `snapshot_hash`. | Raw GPS, ảnh/biometric, ghi chú riêng, đơn đang chờ, sự kiện chưa đối soát. |
| Tiền lương → Employee/Chấm công | **Không có ghi ngược mặc định.** Nếu cần trạng thái “đã tính” trong app khác, cấp liên kết đọc trạng thái tối thiểu riêng, không chuyển số tiền hoặc quyền sửa. | Phiếu lương, bảng chi, dữ liệu thuế, thông tin ngân hàng. |

**Khóa và phiên bản:** mỗi đối tượng thuộc `(tenant_id, application_id, application_version_id, record_id)`; liên kết nội bộ phải kiểm cặp tenant/app trước khi map `employee_ref`. Cùng một người thay mã nhân viên vẫn giữ ref ổn định. `period_id` xác định kỳ, `time_zone` và quy tắc cắt ngày; mọi đầu vào có thời điểm hiệu lực, thời điểm ghi nhận, phiên bản nguồn. Snapshot được pin theo **phiên bản quy trình/quy tắc áp dụng**, không bị thay theo phiên bản mới của app. `snapshot_hash` chỉ hỗ trợ kiểm tính toàn vẹn, không thay chữ ký/kiểm toán.

**Hợp đồng đọc đề xuất:** nguồn cung cấp bản đọc có `source_ref`, `schema_version`, `effective_at`, `recorded_at`, `approval_state`, `grant_id`, `request_id` và dấu vết người/hệ thống tạo; đích lưu một *input reference* và snapshot dữ liệu tối thiểu được phép cho kỳ. Yêu cầu idempotency trên `(tenant, source_app, source_record, source_revision, target_app, purpose)` để sync/retry không tạo hai lần. Không cho client tự gửi `tenant_id`/`app_id` làm bằng chứng quyền.

**Thứ tự sự kiện/lỗi:** trùng sự kiện → no-op có audit; sự kiện đến muộn → phiên đối soát; mất nguồn/thu hồi quyền → dừng đồng bộ mới, báo trạng thái `blocked_source`, giữ chứng cứ đã chốt theo chính sách; chi trả không rõ kết quả → đối soát thủ công/trạng thái `unknown`, không tái phát lệnh tự động. Chỉ hiện dữ liệu được phép trong tìm kiếm, tệp, dashboard và xuất báo cáo.

## 4. H-P-D-I xuyên ba ứng dụng

| Không gian | Employee | Chấm công | Tiền lương |
| --- | --- | --- | --- |
| **H** | HR/quản lý/nhân viên, vai trò và trách nhiệm hồ sơ. | Nhân viên chấm công/lập đơn, người phân ca/duyệt, việc cần xử lý. | Người lập/kiểm tra/duyệt/chi, người lao động xem phiếu mình. |
| **P** | Hiệu lực thay đổi hồ sơ, onboarding/offboarding. | Quy tắc ca/đơn và duyệt → xác nhận bảng công. | Nạp → tính nháp → duyệt/chốt → phát phiếu → chi/đối soát. |
| **D** | Nguồn danh tính/đơn vị/hợp đồng theo ngày hiệu lực. | Sự kiện gốc + đơn đã duyệt + snapshot công có lineage. | Input batch pin nguồn + dòng công thức + phiếu/bảng chi có lịch sử. |
| **I** | Gợi ý thông tin thiếu/chính sách theo quyền. | Cảnh báo thiếu ca/sự kiện cần đối soát, không tự kết luận vi phạm. | Gợi ý kiểm công thức/đầu vào bất thường, không tự duyệt/chi. |

**Hằng số H:** con người chịu trách nhiệm xử lý ngoại lệ, duyệt các điểm có rủi ro và giám sát AI; tự động hóa không thay quyền phê duyệt. Nếu AI chưa được cấp nguồn hoặc ngừng, đường H/P/D ở cả ba app vẫn hoạt động.

## 5. Hành trình giao diện minh họa

1. **Employee / hồ sơ:** HR cập nhật đơn vị có hiệu lực từ ngày X; người có quyền thấy “đã lưu — chờ đồng bộ sang Chấm công” và nguồn chia sẻ, không thấy tên app đích nếu chưa được cấp liên kết.
2. **Chấm công / phân ca:** người phân ca thấy nhân viên thuộc đơn vị theo ngày X; xung đột/thiếu ca xuất hiện trong hộp việc. Nhân viên xem ca của mình, chấm công hoặc tạo đơn; người duyệt xử lý với trạng thái/lý do.
3. **Chấm công / bảng công:** màn chi tiết đối chiếu **phân ca ↔ sự kiện ↔ đơn đã duyệt**; nút “Xác nhận kỳ” chỉ cho người có quyền, chặn khi có ngoại lệ chưa xử lý; nhãn “Đã sẵn sàng chuyển Tiền lương” **không** đồng nghĩa Payroll đã nạp.
4. **Tiền lương / dữ liệu đầu vào:** hiển thị nguồn từng app, thời gian cập nhật, phiên bản, số bản ghi đã nạp/bị chặn/trùng; chi tiết lỗi dẫn tới bản ghi có quyền. Khi chốt bảng lương hiển thị rõ phiên bản công và công thức.
5. **Tiền lương / chi trả:** “Chờ duyệt → Đã chốt → Chờ chi → Đang đối soát → Đã chi”, tách gửi phiếu; nếu thiếu xác nhận ngân hàng, không tô xanh “thành công”. Báo cáo phân biệt khoản dự kiến và khoản đã thanh toán.

## 6. Điều kiện triển khai và kiểm chứng

- **MVP đề xuất (chưa chốt phạm vi):** Employee ref/hiệu lực → phân ca → sự kiện công/đơn cập nhật công → bảng công được duyệt → lô đầu vào Payroll → tính nháp và drill-down. Chi trả thật, thuế/bảo hiểm pháp lý, GPS/biometric và AI là các phạm vi **riêng**, không gói chung như thể đã có.
- **Kiểm thử dương:** cùng tenant, cấp hai liên kết có phạm vi đúng; sửa đơn vị giữa kỳ; duyệt đơn; chốt công; tính lương dùng đúng snapshot/version; truy một dòng lương về sự kiện/đơn theo quyền.
- **Kiểm thử âm:** chưa cấp/đã thu hồi liên kết, sai tenant/app, nhân viên ngoài phạm vi, đơn chưa duyệt, công chưa chốt, nguồn đến trễ, sự kiện trùng, tự duyệt, tính lại kỳ đã chốt, AI dùng nguồn liên app chưa được chọn, lệnh chi timeout và retry. API phải từ chối cả khi gọi trực tiếp; dữ liệu cũ không rò qua cache/search/notification/export.
- **Trước khi code:** duyệt danh mục feature và hợp đồng nguồn/đích, schema/migration append-only, quyền theo trường/bản ghi, retention/PII, quy trình/chính sách tính công/lương của tenant, điều kiện pháp lý và tích hợp chi trả. Liên kết chia sẻ theo [thiết kế dữ liệu v2.5](../../engineering/architecture/du-lieu-da-ung-dung-v2.5.md) hiện **chưa phải API/migration đã triển khai**; không lấy hình hay tài liệu này làm bằng chứng nghiệm thu.
