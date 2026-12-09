# Kế hoạch remake Chấm công DigiX

**Trạng thái:** kế hoạch triển khai, chưa phải đặc tả quy tắc tính công đã được phê duyệt.  
**Phạm vi:** các trang Chấm công ngoài **Danh mục ca/Mẫu ca** đang được triển khai; bao gồm phân lịch, lưới lịch ca, sự kiện, đơn, đối soát, kỳ công và báo cáo. Không sửa code trang Ca theo tài liệu này nếu chưa thống nhất hợp đồng dữ liệu.  
**Nguồn tham chiếu:** [kiểm kê giao diện MISA](kiem-ke-chuc-nang-misa-cham-cong.md), [đề xuất H-P-D-I](misa-cham-cong-hpdi-thiet-ke-giao-dien.md), [luồng Employee → Chấm công → Tiền lương](luong-du-lieu-employee-cham-cong-tien-luong-hpdi.md), [luồng HR đang triển khai](hr-workspace-implementation.md).

> Kiểm kê MISA là kết quả quan sát menu/biểu mẫu, **không** xác nhận API, công thức, quyền, thiết bị hoặc luồng chạy đầu-cuối. Các hành vi dưới đây là đề xuất cho DigiX; nơi ghi **cần chốt** không được biến thành luật mặc định chỉ vì MISA có trường/nút tương tự.

## Tiến độ đối chiếu hai nhánh (09/12/2026)

Đã đọc `andev/attendance-daily-api` (`d1321ed5`) và nhánh UI xếp trên nó `andev/attendance-daily-ui` (`dd1dcf40`). Các trạng thái sau chỉ tính **hai commit này**, không coi test mock là nghiệm thu gateway/database thật.

| Phạm vi | Đã có | Còn trong kế hoạch |
| --- | --- | --- |
| **Nền tảng mẫu/ca theo ngày — Người 1** | Mẫu ca lưu tên, 08:00–17:00, nghỉ tùy chọn 12:00–13:00 (chỉ ca trong ngày), múi giờ `Asia/Ho_Chi_Minh`. API `POST /templates/:id/schedule` nhận **một nhân viên**, khoảng ≤62 ngày, thứ áp dụng và ngày loại trừ thủ công; tạo từng shift + assignment trong giao dịch, kiểm chồng ca/hiệu lực nhân viên. Ca qua đêm có giờ kết thúc ngày sau; ca >24 giờ mới bị từ chối khi tạo/gán/review. | Giờ nghỉ chưa tham gia tính phút; chưa có nhóm, lịch lễ cấu hình, đợt phân lịch có ID/provenance, idempotency cho apply, phiên bản mẫu/snapshot/quy tắc theo ca hay sửa/hủy một ngày. |
| **Form lập lịch — Người 2** | UI mặc định thứ Hai–thứ Sáu, nhập ngày loại trừ, liệt kê ngày/giờ dự kiến trên client và yêu cầu tích xác nhận trước khi POST. Có danh sách phân ca dạng dòng. | **Chưa có preview từ API**: không biết xung đột/nhân viên không hiệu lực/nguồn đổi trước lúc xác nhận; chưa bảo đảm stale preview trả 409 hoặc retry không sinh đôi. Chưa có lưới tháng/tuần và lịch của tôi. |
| **Người 3 và backlog sau** | Hai commit không bổ sung nghiệp vụ mới ở đây. | Sự kiện/đơn/đối soát/bảng công tiếp tục theo gói 03; báo cáo, sổ phép và loại đơn mở rộng để đợt sau, chưa phân người. |

Kiểm thử đã chạy lúc đối chiếu: API `attendance.schedule.spec.ts` + `attendance.service.spec.ts` **18/18**; Web `AttendanceWorkspace.spec.tsx` **28/28**. Đây là unit/component test; chưa chạy E2E phân lịch với PostgreSQL/Gateway thật.

## Phân công lại cho ba người (sau hai nhánh daily)

Tài liệu này là **bản đồ tổng thể**, không phải ba backlog cùng làm một lúc. Giao việc mới bám đúng hai nhánh đã có:

| Người phụ trách | Gói kế tiếp | Tài liệu giao việc | Ranh giới |
| --- | --- | --- | --- |
| **Người 1** | **API lịch ca**: preview từ server, đợt phân lịch, đọc/sửa ca theo ngày | [01 — API lịch ca](ke-hoach-cham-cong-01-api-lich-ca.md) | Tiếp nối `andev/attendance-daily-api`; không làm UI hoặc Mẫu ca mới. |
| **Người 2** | **UI lịch ca**: phân lịch dựa trên preview API, lưới tháng/tuần, danh sách, lịch của tôi | [02 — UI lịch ca](ke-hoach-cham-cong-02-ui-lich-ca.md) | Tiếp nối `andev/attendance-daily-ui`; không tự tạo quy tắc/API lịch. |
| **Người 3** | **Chấm công → đơn → đối soát/kỳ công**: nguồn, workflow và bảng công có truy nguồn | [03 — Chấm công và đối soát](ke-hoach-cham-cong-03-cham-cong-doi-soat.md) | Không làm lại lập lịch; **không ôm báo cáo mở rộng** trong đợt này. |

**Làm song song có điều kiện:** chốt hợp đồng `DailyShift` với `employeeRef`, `localStartDate`, `[startsAt, endsAt)`, timezone, trạng thái/phiên bản, snapshot giờ nghỉ, truy vấn ca theo ID/kỳ và quyền. Người 1 tiếp nhận phần Mẫu ca; Người 2 và 3 phát triển bằng fixture cùng contract, không đợi API/UI của nhau. Các file dùng chung (`attendance.controller.ts`, `attendance.service.ts`, `attendance.repository.ts`, migration registry, catalog/role presets, `AttendanceWorkspace.tsx`, navigation) chỉ nối **theo thứ tự sau khi ba phần riêng có test**, người sở hữu từng module duyệt patch tích hợp. Không giao Người 3 quyền tự sửa nghiệp vụ ca của Người 1/2.

**Sau đợt ba người:** báo cáo 14 loại, lịch gửi, sổ phép, loại đơn mở rộng, thiết bị/nhập khẩu và tích hợp ngoài vẫn nằm trong mục tiêu tổng thể (§5–7) nhưng là backlog **chưa phân người/chưa coi đã xong**. Chọn đợt và người phụ trách sau khi bảng công/kỳ công đáng tin; không bật menu hoặc nút giả.

## 1. Mục tiêu và ranh giới

Người dùng tạo **mẫu ca** một lần, **phân lịch** cho nhiều ngày một lần, nhưng hệ thống lưu và đối soát **ca của từng nhân viên theo ngày**. Ca 22:00–06:00 hôm sau thuộc ngày bắt đầu. Luồng xuyên suốt:

```text
Employee có hiệu lực và quyền chia sẻ
  → Mẫu ca → Đợt phân lịch → Ca theo ngày của nhân viên
                          ↘ Đơn nghỉ / đổi ca / cập nhật công
                 Sự kiện vào/ra → Đối soát theo ca
                                   → Bảng công chi tiết / tổng hợp
                                   → Snapshot kỳ đã xác nhận
                                   → Báo cáo / đầu vào Payroll theo quyền riêng
```

- Không lưu 01/12 08:00 → 31/12 17:00 thành một ca; không bắt tạo 31 ca bằng tay.
- Phân biệt **phút quan sát** (từ sự kiện), **công được công nhận** (sau quy tắc/điều chỉnh) và **đầu vào lương** (từ bản xác nhận). Thiếu sự kiện hoặc chưa đồng bộ ≠ vắng mặt/0 công.
- Không tự tạo sự kiện chấm công từ đơn được duyệt, không sửa sự kiện gốc và không ghi đè snapshot đã chốt.
- Không mặc định tích hợp thiết bị, GPS/ảnh/khuôn mặt, AI/AVA, email, lịch gửi, nhập khẩu hoặc Payroll. Chỉ có UI thao tác khi đã có backend, chính sách, quyền và kiểm chứng tương ứng.

### Ranh giới với công việc trang Ca đang làm

Đầu ra tối thiểu cần thống nhất: `templateId`, tên/mã hiển thị, giờ bắt đầu/kết thúc `HH:mm`, múi giờ, giờ nghỉ, trạng thái, phiên bản/hiệu lực. Phân lịch **chụp lại** thông số mẫu tại lúc áp dụng; thay đổi mẫu sau đó không tự sửa các ca đã phân. Hai commit mới đã lưu giờ nghỉ **tham chiếu** cho ca trong ngày nhưng chưa snapshot giờ nghỉ xuống ca theo ngày hay trừ khỏi phút công. Khung chấm vào/ra, hệ số, ngày/giờ công chỉ được truyền sang đối soát sau khi có quy tắc tính và phiên bản đã duyệt.

## 2. Hiện trạng kỹ thuật cần giữ và các khoảng trống

| Hiện có trong code | Khoảng trống ảnh hưởng đến remake |
| --- | --- |
| `apps/api/src/attendance/attendance.schedule.ts` sinh các ca độc lập theo ngày, tối đa 62 ngày, có thứ áp dụng/ngày loại trừ và hỗ trợ qua đêm. `attendance.service.ts` có endpoint lập lịch cho một nhân viên, giao dịch và kiểm chồng ca. UI có **preview ngày trên client** và checkbox xác nhận. | Chưa có đợt phân lịch có danh tính/phiên bản, nhóm nhân viên, lịch nghỉ/lễ có cấu hình, **preview từ server kiểm xung đột trước ghi**, sửa/hủy một ngày, chống lặp yêu cầu phân lịch. |
| `attendance_shifts` là ca thời điểm; `attendance_assignments` gắn ca với nhân viên; nguồn Employee được kiểm khi gán. | Chưa có provenance từ mẫu/đợt, snapshot giờ nghỉ/quy tắc, `localStartDate`, phiên bản sửa ca và lịch sử thay đổi. Cần đánh giá/migration tương thích bản ghi cũ, không đổi nghĩa dữ liệu cũ âm thầm. |
| `AttendanceShifts.tsx` hiện chứa tạo ca/phân ca; `AttendanceWorkspace.tsx` tải theo kỳ; các view chuyên dụng là `shifts`, `assignments`, `events`, `requests`, `approvals`, `periods`. | Chưa có lưới lịch, màn danh sách ca theo ngày, lịch của tôi, màn dữ liệu sự kiện có drill-down, bảng công chi tiết/tổng hợp hay trang báo cáo. Nav hiện dựa trên trang đã xuất bản/quyền; không thêm link vào màn chưa hoạt động. |
| API có sự kiện web `in/out` của chính mình, đơn `leave/correction/overtime` và workflow nháp → gửi → duyệt/từ chối. | Chưa có import/thiết bị, đơn đổi ca, đi muộn/về sớm, công tác/từ xa, sổ phép, chứng cứ/điều chỉnh công đã phê duyệt. |
| `reconcile()` ghép sự kiện theo khoảng ca, đánh dấu thiếu vào/ra, ngoài lịch, đơn chờ. Kỳ công có snapshot revision bất biến. | Đơn correction đã duyệt vẫn là `UNRESOLVED_CORRECTION`; chưa có nghiệp vụ giải quyết. Ca cuối tháng vượt ranh giới kỳ hiện bị chặn khi chốt. Truy vấn nguồn giới hạn 1.000 phân ca/5.000 sự kiện; không được chốt kỳ với nguồn bị cắt cụt. |

Nền tảng ca/ngày đã được commit trên hai nhánh nêu ở phần tiến độ; khi thực hiện các gói dưới đây, đối chiếu hợp đồng với người phụ trách trang Ca trước. Không ghi đè công việc mới của họ trong workspace.

## 3. Quyết định kiến trúc phải chốt trước khi dựng lưới

1. **Khóa ngày và kỳ cho ca qua đêm:** đề xuất `localStartDate` theo múi giờ ca; ca thuộc kỳ của ngày bắt đầu. Truy vấn kỳ phải lấy cả sự kiện giờ ra sau ranh giới tháng mà không lấy nhầm sự kiện của kỳ sau. Review và confirm dùng **cùng** quy tắc; kiểm thử ca đêm 31/12 → 01/01.
2. **Định nghĩa ngày nghỉ/lễ:** nguồn calendar, phạm vi đơn vị, ngày hiệu lực, ưu tiên khi lịch lễ trùng ngoại lệ thủ công; preview và apply phải pin phiên bản lịch, hoặc phát hiện lịch đã đổi và yêu cầu preview lại. Không tự sinh lịch lễ pháp định nếu chưa có nguồn đã duyệt.
3. **Trạng thái ca/ngày:** ca được tạo, thay, hủy, đã có sự kiện/đơn, đã thuộc snapshot; quyền sửa và yêu cầu lý do ở mỗi trạng thái. Sau khi chốt kỳ, chỉ lập phiên đối soát mới, không cập nhật bản chốt.
4. **Quy tắc chấm và nghỉ giữa ca:** mốc vào/ra, khung chấm, số phút ân hạn, nghỉ có/không chấm, ca vắt qua nửa đêm, làm thêm và phép. Chính sách `vn-office-v1` trong code là baseline có phiên bản; UI không được thể hiện các ngưỡng này là luật áp dụng cho mọi tenant.
5. **Phạm vi người xem:** nhân viên chỉ thấy lịch/sự kiện/đơn của mình; người phân ca theo đơn vị/nhóm được giao; HR theo phạm vi được cấp. Quyền `assignments.read` hiện không đủ diễn tả `read_self`/`read_team`/`change`. API lọc hàng, không chỉ ẩn nút trên UI.

## 4. Trang Phân lịch và Bảng phân ca — thiết kế chi tiết

### 4.1. Điều hướng

- **Mẫu ca** (`/cham-cong/shifts`): giữ trang đang triển khai.
- **Phân lịch** (`/cham-cong/assignments` hoặc view mới nếu hợp đồng trang xuất bản yêu cầu): tạo đợt, xem lịch đã phân; không chỉ là form gán một ca.
- **Lịch của tôi:** cùng nguồn ca theo ngày nhưng API `me` và giao diện cá nhân. Không cho sửa lịch từ màn nhân viên.
- **Lịch đội/bảng phân ca:** mặc định bộ lọc nhóm/đơn vị có quyền, khoảng tháng hiện tại; có hai kiểu xem **Lưới** và **Danh sách** dùng chung query/URL bộ lọc.

### 4.2. Lưới lịch là kiểu xem chính, không phải nơi nhập 31 bản ghi

| Chế độ | Cấu trúc và trường tối thiểu | Hành động |
| --- | --- | --- |
| **Lưới tháng đội** | Hàng = nhân viên; cột = ngày địa phương trong tháng; cố định cột tên, header ngày/thứ. Ô có mã/tên ca, giờ bắt đầu–kết thúc, nhãn `+1 ngày` cho ca đêm, trạng thái và số lượng ca nếu nhiều ca không chồng nhau. Ngày nghỉ/lễ, ngày chưa có ca và ca xung đột có nhãn/icon/văn bản khác nhau; không dùng màu đơn độc. | Bấm/Enter vào ô để xem ngày; thêm/thay/hủy riêng ngày nếu có quyền. Chọn nhiều ô để mở **form phân lịch** có preview, không ghi trực tiếp lên từng ô. |
| **Tuần/ngày** | Trục thời gian hiển thị khoảng giờ và các ca cắt qua nửa đêm; một ca qua đêm vẫn mang ngày bắt đầu, có chú thích phần kéo sang hôm sau. | Xem chi tiết ca và sự kiện liên quan; phát hiện trùng/giáp ca. |
| **Danh sách** | Mỗi dòng = ca theo ngày × nhân viên; ngày bắt đầu, giờ, mẫu/đợt nguồn, trạng thái, lịch sử sửa. Tìm kiếm/lọc/sắp xếp theo quyền. | Xử lý ngoại lệ hàng loạt và dùng trên màn hẹp/đọc bằng bàn phím. |
| **Lịch của tôi** | Tuần mặc định, tháng dạng danh sách ngày; ca, giờ, đơn liên quan, nút xem chi tiết. | Đi tới chấm công/tạo đơn; không hiển thị tên đồng nghiệp nếu không có quyền. |

Thanh lọc: đơn vị/nhóm được phép, nhân viên, tháng/tuần, mẫu ca, trạng thái, `chưa phân`, `xung đột`, `có đơn`; URL giữ bộ lọc để chia sẻ lại **trong phạm vi quyền**. Mỗi ô mở panel chi tiết với ID ca/ngày, giờ, múi giờ, nguồn phân lịch, lịch sử, đơn/sự kiện có quyền; thao tác khác nhau giữa ca trống và ca đã có. Lưới không phải nguồn sự thật: khi refresh/đổi quyền phải xóa dữ liệu cũ và tải lại từ API.

**Tải dữ liệu:** chỉ query khoảng nhìn thấy và nhóm có quyền; phân trang nhân viên/virtualize hàng nếu nhiều người, không tải cả công ty hay mọi sự kiện để tô lịch. Danh sách dùng phân trang server. Màn hẹp dùng tuần/danh sách, không thu nhỏ lưới 31 cột đến mức không đọc được. Có loading, rỗng, 403, lỗi mạng, nguồn Employee bị thu hồi và xung đột 409 riêng; ngày trống không đồng nghĩa nhân viên vắng mặt.

### 4.3. Form phân lịch một lượt

1. Chọn mẫu ca và xem thông số/phiên bản được dùng; chọn một hoặc nhiều nhân viên/nhóm **theo quyền và hiệu lực từng ngày**.
2. Chọn `fromDate`–`toDate`, thứ áp dụng, lịch nghỉ/lễ cấu hình, ngày thêm/bỏ ngoại lệ; hiển thị múi giờ và quy tắc ca qua đêm.
3. **Xem trước không ghi:** tổng ngày xét, ngày loại, ca sẽ tạo, ca đã có, xung đột chồng giờ, hồ sơ chưa hiệu lực/không được phép và từng dòng có nguyên nhân. Nếu thay mẫu/nhân viên/ngày hoặc lịch cấu hình đổi thì preview hết hiệu lực.
4. Chốt chiến lược xung đột: mặc định **không ghi gì nếu còn lỗi**. Không có tùy chọn “ghi đè tất cả” trong MVP. Nếu nghiệp vụ muốn bỏ qua một số ca, người dùng chọn tường minh và preview lại danh sách cuối cùng.
5. Xác nhận bằng idempotency key + phiên bản preview/nguồn. Backend kiểm lại quyền, mẫu, lịch nghỉ, nguồn Employee và xung đột trong giao dịch; thành công trả `batchId`, số ca và liên kết mở lưới. Retry cùng yêu cầu không sinh đôi; preview cũ trả 409 với chỉ dẫn tải lại.

**Sửa riêng ngày:** mở panel ca → chọn mẫu khác hoặc chỉnh khung giờ đã được phép → lý do → preview tác động tới chồng ca/sự kiện/đơn → lưu với `expectedVersion`. Hủy ca giữ tombstone và audit. Nếu ca đã có nguồn hoặc đã chốt, chuyển sang quy trình điều chỉnh theo quyết định ở §3, không xóa/đổi ngầm. Ca mới không tự cập nhật mẫu gốc hay các ca cùng đợt.

### 4.4. Hợp đồng backend đề xuất (không phải endpoint đã có)

| Nhóm | API/hành vi đề xuất | Điều kiện bảo vệ |
| --- | --- | --- |
| Đọc lịch | `GET /schedule?fromDate&toDate&teamId&cursor`, `GET /schedule/me`, `GET /schedule/:dailyShiftId` | Phân trang, server lọc tenant/app/bản ghi và hiệu lực chia sẻ; ngày theo múi giờ ca. Trả mã trạng thái nguồn/phiên bản, không phát tán toàn bộ hồ sơ Employee. |
| Đợt phân lịch | `POST /schedules/preview`, `POST /schedules`, `GET /schedules/:id` | Preview không ghi; apply kiểm lại và trả 409 nếu stale; idempotency; audit ai/tại sao; chống chồng ca ở DB/transaction và kiểm tra lại nguồn Employee. |
| Điều chỉnh ngày | `POST /daily-shifts/:id/change`, `POST /daily-shifts/:id/cancel` hoặc tương đương | `expectedVersion`, reason, phân quyền riêng; ghi lịch sử append-only và tác động tới kỳ đã chốt. |
| Nguồn lịch | API đọc lịch nghỉ/lễ đã cấu hình và danh sách nhân viên đủ điều kiện | Version/effective dates, phạm vi nhóm, quyền từ Employee; thu hồi chia sẻ chặn đọc/ghi mới. |

Schema đề xuất: bảng **schedule_batch** (template/version, quy tắc chọn ngày, phạm vi đối tượng, holiday-calendar version, actor, idempotency key, trạng thái, createdAt); ca theo ngày gắn `batchId` nullable cho phân ca một ngày, `templateId` nullable cho ca thủ công, `localStartDate`, bản sao giờ/múi giờ/nghỉ, `lockVersion`; bảng **daily_shift_history** ghi trước/sau, actor, reason và thời điểm. Có khóa/index theo `(tenant, app, employeeRef, localStartDate)` và khoảng thời gian để truy vấn lưới, nhưng **không** đặt unique một ca/ngày nếu chính sách cho phép hai ca không trùng. Migration bổ sung, không sửa migration đã chạy; rà cách dữ liệu shift/assignment cũ được đọc và di trú trước khi mở UI mới.

## 5. Các trang tiếp theo theo chuỗi nghiệp vụ

| Ưu tiên | Trang | UI và thao tác | Backend/điều kiện nghiệm thu |
| --- | --- | --- | --- |
| P0 | **Dữ liệu chấm công / chấm vào–ra** | Nhân viên thấy ca hôm nay, hai hành động chấm theo cấu hình, trạng thái ghi nhận; danh sách sự kiện của mình. Người có quyền xem nguồn theo ngày/nhân viên/nguồn, giờ sự kiện và giờ nhận, liên kết ca/đơn. | Dùng `me/employee`, idempotency và sự kiện append-only hiện có; bổ sung kết quả ghép ca, sai lệch múi giờ và trạng thái đồng bộ. Import/thiết bị chỉ khi có pipeline xác thực, preview, chống trùng, audit và cách xử lý lỗi. |
| P0 | **Đơn của tôi** | Danh sách/chi tiết theo trạng thái, ngày/ca liên quan, người duyệt, lịch sử; nháp → gửi. Nghỉ, cập nhật công, làm thêm là đợt đầu. | Quyền tự tạo/tự đọc; kiểm ca/ngày, quy trình có phiên bản, hồ sơ Employee, chứng cứ và lockVersion. Đơn chưa duyệt không tác động công; đơn duyệt cũng không tự sinh sự kiện. |
| P0 | **Phê duyệt chấm công** | Inbox được giao, xem ca/công/đơn liên quan, duyệt hoặc từ chối có lý do; trạng thái sau thao tác xác nhận bởi API. | Chặn tự duyệt, quyết định lặp/stale, quyền theo người được giao; có audit và lọc dữ liệu nhạy cảm. |
| P1 | **Bảng chấm công chi tiết** | Ma trận người × ngày/ca; dự kiến ↔ sự kiện ↔ đơn ↔ công sau đối soát, nguồn và ngoại lệ. Mỗi ô drill-down tới chứng cứ; tách “thiếu nguồn” khỏi “vắng”. | Kết quả đối soát theo ca và rule version; phân trang, tính lại khi lịch/đơn/sự kiện đổi. Thiết kế **bút toán điều chỉnh** để giải quyết correction đã duyệt, có lý do/người/nguồn; không ghi đè punch gốc. |
| P1 | **Bảng tổng hợp / kỳ công** | Tổng theo kỳ và nhân viên, ngoại lệ, phiên bản và người xác nhận; mở tổng → ca → sự kiện/đơn/điều chỉnh. Review → xác nhận hoặc lập revision mới có lý do. | Kiểm đủ nguồn và ranh giới ca qua tháng; khóa khi còn ngoại lệ; snapshot bất biến. Dữ liệu đến muộn yêu cầu reconciliation; Payroll phải nạp riêng qua quyền riêng. |
| P1 | **Hôm nay / Việc của tôi** | Ca sắp tới, punch đã nhận, đơn của mình; người duyệt thấy việc chờ, người phân ca/HR thấy ca trống/xung đột/ngoại lệ theo phạm vi. | API tổng hợp server-side theo quyền, số liệu có thời điểm cập nhật; không tính client từ tập dữ liệu thiếu quyền hoặc bị cắt trang. |
| P2 | **Đơn mở rộng** | Đi muộn/về sớm, đổi ca, từ xa, công tác, đăng ký ca: mỗi loại có form/điều kiện và trạng thái riêng. | Đổi ca duyệt xong mới đổi lịch có phiên bản, kiểm mọi nhân viên liên quan; đơn công tác/từ xa không tự xác nhận đủ công. |
| P2 | **Nghỉ phép/kế hoạch nghỉ** | Kế hoạch, tổng hợp ngày nghỉ và số dư chỉ khi đã chốt sổ phép. | Sổ phép theo ngày/giờ, phát sinh/chuyển kỳ/điều chỉnh và loại nghỉ theo policy; không sao chép số dư từ biểu mẫu MISA. |
| P2 | **Nhân viên dùng cho chấm công** | Danh sách chỉ đọc đủ điều kiện phân ca, trạng thái/đơn vị/người duyệt theo hiệu lực; liên kết hồ sơ gốc. | Không tạo hồ sơ Employee thứ hai; đọc qua chia sẻ còn hiệu lực. QR, ảnh, mã thiết bị là tính năng riêng cần quyền/chính sách. |
| P2 | **Báo cáo** | Danh mục tìm kiếm, bộ lọc; mỗi chỉ số có định nghĩa, múi giờ, kỳ, ngày cập nhật và drill-down theo quyền. | Tính từ nguồn đã đối soát hoặc snapshot đúng phiên bản; phân quyền cả khi xuất. Lịch gửi làm riêng, kiểm quyền tại thời điểm gửi. |

**Phân kỳ 14 báo cáo chỉ thấy tên trong kiểm kê:** sau bảng chi tiết mới làm (1), (2), (5), (6), (8), (9); sau đơn/sổ phép làm (3), (4), (7); sau quy tắc làm thêm làm (10)–(12); sau nghiệp vụ công tác làm (13)–(14). Các mục (3), (6) không được kết luận “nghỉ không phép/vắng mặt” chỉ vì thiếu sự kiện. Với (4), chỉ bật loại đơn đã triển khai. Trước khi code từng báo cáo phải phê duyệt định nghĩa mẫu số, nguồn, quyền và phiên bản công thức.

## 6. Nền tảng xuyên trang

- **Quyền:** mở rộng catalog `hr.attendance`/role presets và guards theo `read_self`, phạm vi đội, lập/sửa lịch, đọc nguồn, xử lý đơn, review/confirm, xem/xuất báo cáo. Trang đã xuất bản và menu chỉ hiện khi feature, quyền và endpoint đã hoạt động; API vẫn kiểm độc lập. Không lấy quyền xem đội làm quyền xem GPS/ảnh hoặc nội dung nghỉ nhạy cảm.
- **Nguồn Employee:** ref bất biến theo tenant/app; kiểm trạng thái và hiệu lực **từng ngày** khi phân lịch; thay đổi đơn vị giữa kỳ không sửa lịch sử; thu hồi quyền chặn truy vấn mới, không xóa snapshot đã chốt âm thầm.
- **Thời gian:** UTC để lưu instant, IANA timezone và `localStartDate` cho ngày nghiệp vụ; phân biệt `eventAt`, `receivedAt`, thời điểm đồng bộ thiết bị (nếu có). Kiểm khoảng `[start, end)` và ranh giới đúng giờ, ngày lễ, ca đêm, tháng/năm.
- **Audit và concurrency:** idempotency cho punch/apply/import; `expectedVersion` cho sửa lịch/duyệt; append-only cho sự kiện, history và snapshot; retry không tạo hai lần; 409 có cách tải lại, không âm thầm ghi đè.
- **UI chung:** lọc/URL chia sẻ theo quyền, loading/rỗng/403/409/mất nguồn riêng, responsive, bàn phím/focus và không dùng màu đơn lẻ. Không giữ dữ liệu cá nhân cũ sau đổi tenant/app hoặc thu hồi quyền.
- **Thiết lập nâng cao:** policy có phiên bản cho chấm công, nghỉ, làm thêm, duyệt, lịch nghỉ/lễ và retention. GPS/biometric cần đánh giá pháp lý, mục đích, quyền, lưu giữ/xóa trước khi xem xét; AI-off không làm hỏng luồng H/P/D.

## 7. Các gói thực hiện và điều kiện bàn giao

1. **C0 — Chốt hợp đồng chung:** thống nhất mẫu/ca theo ngày, kỳ của ca qua tháng, quyền và cách sửa ca đã có nguồn; ghi quyết định nghiệp vụ, API contract và migration plan. Việc này là điểm bắt đầu chung, không phải gói của một người.
2. **Người 1 — API lịch ca:** **đã có** sinh ca cho một nhân viên/ngày loại thủ công; tiếp tục đợt có ID, server preview, nhóm, lịch nghỉ/lễ, idempotency, query/sửa ca theo ngày và test DB thật. Không có ca “cả tháng”.
3. **Người 2 — UI lịch ca:** **đã có** liệt kê ngày dự kiến và checkbox xác nhận; tiếp tục thay bằng preview API, lưới tháng/tuần, danh sách, lịch của tôi, panel sửa ngày và test quyền/responsive. Dùng fixture contract trong lúc API đang làm.
4. **Người 3 — nguồn/đơn/đối soát:** tiếp nối punch/đơn/period hiện có; hoàn thiện truy nguồn, quy trình xử lý correction, bảng chi tiết/tổng hợp và chốt kỳ kể cả ca cuối tháng. Dùng fixture ca theo ngày trong lúc Người 1 làm API.
5. **I — Tích hợp:** nối từng API/UI theo contract, test Web → Gateway → API → PostgreSQL và hồi quy quyền; chỉ sau đó đánh dấu hoàn thành các gói.
6. **Đợt sau, chưa phân công:** báo cáo, đơn mở rộng, sổ phép, gửi định kỳ và nguồn ngoài theo hợp đồng riêng. Không mặc định đó là phần của Người 3.

**Tiêu chí nghiệm thu tối thiểu cho mỗi gói:** test unit quy tắc, integration API/PostgreSQL và luồng Web → Gateway → API thật theo nhiều vai trò; kiểm tenant/app khác, nhân viên ngoài phạm vi, thu hồi chia sẻ, thay quyền sau tải trang, khóa phiên bản, retry, ngày nghỉ, ca qua đêm/cuối tháng, đơn chờ, nguồn đến muộn và snapshot cũ. Test Web dùng HTTP giả lập hiện có giúp kiểm UI nhưng **không** chứng minh decorators, quyền bản ghi hoặc truy vấn DB thật.

### Chưa chốt — cần người phụ trách nghiệp vụ quyết định

- Một nhân viên có được nhiều ca không chồng trong một ngày? Đổi ca là thay ca cùng nhân viên hay hoán đổi giữa hai người; cần những ai đồng ý?
- Ngày nghỉ/lễ lấy từ nguồn nào, có lịch theo đơn vị không; ngày nghỉ nhưng vẫn phân ca tính như thế nào?
- Ca qua tháng được quy vào tháng bắt đầu hay tách công theo ngày; hạn chốt công với ca chưa kết thúc?
- Nghỉ giữa ca cố định hay cần punch ra/vào; phút đến muộn và làm thêm tính theo quy tắc nào; điều chỉnh đã duyệt được ghi nhận thành những loại bút toán nào?
- Chính sách sổ phép, giữ/xóa sự kiện và tệp chứng cứ, phạm vi HR/đội, gửi xác nhận công và hợp đồng đầu vào Payroll.

Không dùng các câu trả lời giả định để tự động tính công/lương hoặc mở chức năng khi chưa được phê duyệt.
