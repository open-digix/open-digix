# Employees → H-P-D-I — đề xuất chuyển hóa giao diện

**Trạng thái:** thiết kế UI/UX đề xuất, **chưa triển khai hoặc nghiệm thu**.  
**Đầu vào:** [kiểm kê Employees trên Odoo digix1](kiem-ke-chuc-nang-odoo-digix1.md), [SRS DigiX Lab v2.5](../requirements/SRS%20DigiX%20Lab%20-%20%C4%90%E1%BA%B7c%20t%E1%BA%A3%20y%C3%AAu%20c%E1%BA%A7u%20ph%E1%BA%A7n%20m%E1%BB%81m.md) và [UI/UX v2.5](DigiX%20Lab%20-%20UI%20UX%20v2.5.md).  
**Cơ sở HPDI:** `~/vault/00 - Inbox/Đề thi Phần mềm nguồn mở - OLP 2026.md` (§1, §2.2) và `~/vault/01 - Notes/DX-OS 2 - Chương 2 - Mô hình HPDI và Phương pháp đánh giá năng lực số (DTI).md` (§2.1–2.3).

## 1. Định hướng

Giữ công việc quen thuộc của Employees — tìm người, xem hồ sơ, phòng ban, kỹ năng, hợp đồng — nhưng tổ chức lại quanh **ai chịu trách nhiệm, bước nào phải làm, bằng chứng nào được phép xem, hệ thống có thể hỗ trợ gì**:

| Không gian        | Câu hỏi trên giao diện                                  | Biểu hiện trong Employees                                                                                                                         |
| ----------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **H · Con người** | Tôi là ai, được làm gì, việc nào đang chờ tôi?          | Vai trò hiện hành, người phụ trách, hộp việc, danh bạ/đội nhóm, trao đổi và phân công. Con người giữ quyết định cuối.                             |
| **P · Quy trình** | Hồ sơ đang ở bước nào, điều kiện/đầu ra của bước là gì? | Onboarding/offboarding, cập nhật hồ sơ, hợp đồng/chứng chỉ theo quy trình có phiên bản; kiểm tra bắt buộc và chặn thao tác sai.                   |
| **D · Dữ liệu**   | Chứng cứ và chỉ số lấy từ đâu, mới đến lúc nào?         | Hồ sơ có nguồn, lịch sử thay đổi, bộ lọc/kỹ năng, KPI truy về các bản ghi người dùng được phép xem.                                               |
| **I · Trí tuệ**   | Có gợi ý nào có dẫn nguồn và trong đúng quyền của tôi?  | Trợ lý theo ngữ cảnh nhân sự, nhắc thiếu thông tin/hạn sắp đến **chỉ khi có nguồn và năng lực được cấp phép**; luôn có trạng thái không khả dụng. |

**HPDI không phải bốn kho dữ liệu độc lập hoặc bốn bước bắt buộc theo thứ tự.** Một hồ sơ nhân viên có thể đồng thời xuất hiện ở H (người chịu trách nhiệm), P (bước xử lý), D (dữ liệu có nguồn) và I (đề xuất dựa trên nguồn). Không lấy số màn hình hoặc số module để tự suy ra “tỉ lệ HPDI” hay điểm DTI: tài liệu vault §2.4 chưa công bố công thức quy đổi, còn SRS không đòi dashboard chấm điểm HPDI.

**Ranh giới:** đây là mẫu thiết kế cho một **ứng dụng nhân sự có thể được chọn/xuất bản trong tương lai**, không khẳng định DigiX hiện đã có module Employees hay API HR tương ứng. Không sao chép UI Odoo, tài khoản Odoo hoặc dữ liệu cá nhân demo vào DigiX. Trước khi hiện menu thật phải có feature, quyền, API và workflow theo hợp đồng của ứng dụng đã xuất bản.

## 2. Kiến trúc thông tin và vai trò

Điều hướng theo [UI/UX v2.5](DigiX%20Lab%20-%20UI%20UX%20v2.5.md): **tenant → ứng dụng được phép → Employees**. Header hiển thị tenant, tên app, phiên bản, vai trò; không dùng menu HR toàn cục cho mọi app. Trong app:

| Menu đề xuất          | Trọng tâm                                                                                        | Điều kiện hiện                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| **Tổng quan**         | Tóm tắt việc của tôi (H), trạng thái hồ sơ (P), chỉ số có nguồn (D), ô trợ lý/trạng thái AI (I). | Chỉ hiện các khối có feature và quyền; không tự tạo KPI nếu thiếu nguồn. |
| **Việc của tôi**      | Hồ sơ/bước được giao, hạn, thao tác xử lý.                                                       | Có workflow và quyền xử lý.                                              |
| **Nhân viên**         | Danh sách/chi tiết hồ sơ, tìm kiếm, phòng ban, sơ đồ tổ chức, kỹ năng.                           | Có feature hồ sơ và quyền đọc.                                           |
| **Quy trình nhân sự** | Kế hoạch onboarding/offboarding; mẫu, bước, điều kiện, lịch sử phiên bản.                        | Có feature workflow; cấu hình chỉ dành cho vai trò quản trị.             |
| **Phân tích**         | Chỉ số nhân sự/kỹ năng và danh sách bản ghi nguồn.                                               | Có feature báo cáo và quyền xem từng nguồn.                              |
| **Cấu hình**          | Phòng ban, loại nhân viên, nơi làm việc, vị trí, kỹ năng, lịch làm việc, mẫu hợp đồng…           | Từng mục chỉ hiện nếu đã chọn feature liên quan **và** có quyền.         |

**Vai trò minh họa, không mặc định cấp quyền:** nhân viên xem phần hồ sơ của mình và việc của mình; quản lý xem đội mình được phân quyền; HR xử lý hồ sơ được giao; quản trị HR cấu hình danh mục/quy trình. Các quyền nhạy cảm (lương, giấy tờ, PIN, xuất dữ liệu) cần quyền riêng theo hành động và theo bản ghi; quản lý **không** mặc nhiên xem tất cả dữ liệu cá nhân của cấp dưới. Tên vai trò/chủ thể duyệt cuối cùng phải do tenant cấu hình, không suy đoán từ Odoo.

## 3. Wireframe: Tổng quan

```text
┌ Tenant / App Employees / Phiên bản / Vai trò ────────────────────┐
│ Điều hướng: Tổng quan · Việc của tôi · Nhân viên · Quy trình …   │
├──────────────────────────────────────────────────────────────────┤
│ H  Việc của tôi              │ P  Hồ sơ theo bước                │
│    3 việc chờ [Mở hộp việc]  │    2 chờ kiểm tra [Xem hồ sơ]    │
│    Người phụ trách: Tôi      │    Bước + hạn + phiên bản        │
├──────────────────────────────┼───────────────────────────────────┤
│ D  Số liệu được phép xem     │ I  Trợ lý nhân sự                │
│    2 hồ sơ sắp hết hạn       │    Có nguồn / Chưa cấu hình /    │
│    [Xem 2 hồ sơ nguồn]       │    Tạm ngừng [Xem lý do]         │
└──────────────────────────────┴───────────────────────────────────┘
```

Các con số trên chỉ là **dữ liệu giả cho wireframe**, không phải kết quả khảo sát hay dữ liệu runtime. Chỉ số D ghi khoảng thời gian cập nhật, định nghĩa và điều kiện lọc; nhấn vào số mở tập bản ghi nguồn đúng quyền, không hiện số liệu tổng nếu không thể giải thích/phân quyền drill-down. I không chiếm chỗ thao tác chính; khi tắt, ba vùng H/P/D vẫn dùng bình thường.

## 4. Wireframe: Danh sách Nhân viên

```text
Nhân viên                                      [Tạo hồ sơ] (nếu được phép)
[Tìm theo tên/vị trí] [Phòng ban ▾] [Trạng thái ▾] [Bộ lọc ▾]
[Danh sách] [Thẻ] [Sơ đồ]           X kết quả được phép xem

Tên / vị trí         Phòng ban     Người phụ trách   Bước hiện tại   Hạn
<Tên minh họa>       <Phòng>       <Vai trò>         Chờ kiểm tra   <Ngày>
  [Mở hồ sơ]                         [Xem việc] [Xem lịch sử]
```

- **H:** tìm đồng nghiệp/đội nhóm, hiển thị người chịu trách nhiệm cho từng việc; không hiển thị dữ liệu liên hệ riêng trong bảng phổ thông.
- **P:** trạng thái/bước/hạn có nguồn từ phiên bản workflow gắn hồ sơ; danh sách không tự coi “đã gửi lời mời” là “đã onboarding”.
- **D:** bộ lọc theo phòng ban, vị trí, loại hợp đồng, kỹ năng, hạn và trạng thái; lưu bộ lọc cá nhân nếu feature hỗ trợ. Chỉ cho xuất theo quyền riêng, loại bỏ trường không được phép ở phía server.
- **I:** biểu tượng gợi ý chỉ xuất hiện khi có căn cứ và quyền, không tự gắn nhãn “rủi ro” lên người từ suy đoán. Mọi gợi ý dẫn tới bằng chứng; AI tắt thì bảng vẫn tìm/lọc được.
- Chế độ **Graph/Pivot/Activity** của Odoo chỉ là tham chiếu; không đưa vào MVP nếu chưa có API/feature tương ứng. Danh bạ read-only khác màn quản lý có thao tác tạo/sửa.

## 5. Wireframe: Chi tiết một hồ sơ

```text
<Trở về danh sách>  <Tên nhân viên>  <Vị trí>      [Sửa] [Tác vụ ▾]
Phòng ban · Người phụ trách · Vai trò của tôi · Phạm vi truy cập

H  Người và trách nhiệm      P  Tiến trình hồ sơ
   Liên hệ công việc            Bước hiện tại → Bước kế
   Đội/quan hệ quản lý          Điều kiện, người xử lý, hạn
   Trao đổi · Việc của tôi      [Gửi bước] [Yêu cầu bổ sung]

D  Hồ sơ và bằng chứng       I  Hỗ trợ theo ngữ cảnh
   [Công việc] [Năng lực]       Hỏi về bước/chính sách được phép
   [Hợp đồng*] [Cá nhân*]       Dẫn nguồn, thời điểm, giới hạn
   Lịch sử / tệp / nguồn        Hoặc “Chưa có nguồn AI”
```

`*` Chỉ hiện khi được cấp quyền. **Hồ sơ** giữ nhóm nội dung quan sát ở Odoo: Work (vị trí, phòng ban, quản lý, lịch), Resume (kinh nghiệm, học vấn, kỹ năng/chứng chỉ), Payroll/Contract (loại hợp đồng, thời gian, lương nếu được phép), Personal (thông tin riêng và giấy tờ), Settings (liên kết tài khoản, timezone, người phụ trách). Không bê nguyên cấu trúc tab Payroll/Personal của Odoo sang cho mọi vai trò. PIN/badge và tài liệu định danh là trường nhạy cảm: che giá trị, truy cập có mục đích/quyền riêng; không đưa vào tìm kiếm, KPI, AI hay log mặc định.

Mỗi sửa đổi có trạng thái **Chưa lưu / Đang lưu / Đã lưu / Lỗi**, có thông tin nguồn, người sửa, thời gian. Lịch sử P/D hiển thị bước, người xử lý, lý do, timestamp, **phiên bản quy trình**; không sửa đè lịch sử. Tránh diễn đạt “AI đã xác minh” khi chỉ có gợi ý.

## 6. Luồng mẫu: tiếp nhận nhân viên

1. **H — HR được phân công** mở “Tạo hồ sơ”, nhập thông tin công việc tối thiểu, chọn người phụ trách; nút lưu nháp và trạng thái lưu rõ ràng.
2. **P — Kiểm tra:** ràng buộc bắt buộc theo _mẫu workflow đã xuất bản_ (ví dụ: thiếu vị trí/phòng ban thì không gửi bước); màn hình chỉ rõ lỗi và người có quyền xử lý. Điều kiện pháp lý/tài liệu bắt buộc là **cấu hình tenant**, không tự áp đặt từ mẫu Odoo. Gửi bước chỉ thành công khi API xác nhận, có idempotency để retry không tạo hồ sơ trùng.
3. **H/P — Người xử lý** nhận việc trong hộp việc, xem dữ liệu được phép, xác nhận hoặc yêu cầu bổ sung kèm lý do; API kiểm quyền, chặn tự duyệt nếu quy trình cấm và chặn xử lý lại task đã hoàn tất.
4. **D — Theo dõi:** lịch sử và chỉ số “hồ sơ chờ kiểm tra” dẫn về chính hồ sơ nguồn (theo quyền), giữ người, thời điểm và phiên bản. Người không có quyền chỉ thấy trạng thái an toàn, không thấy dữ liệu bị ẩn qua KPI.
5. **I — Nếu được bật:** gợi ý bước thiếu/giải thích chính sách từ nguồn được duyệt của đúng tenant, app, phiên bản và quyền người hỏi; dẫn nguồn hoặc nói “không đủ thông tin”. Không tự duyệt, không tự chỉnh quyền, không gửi email/tệp ra ngoài. Nếu AI không khả dụng, hiển thị lý do và tiếp tục các bước 1–4.

**Offboarding, nhắc hạn hợp đồng/chứng chỉ, đào tạo** áp dụng cùng mẫu H/P/D/I nhưng cần workflow, quy tắc cảnh báo và quyền riêng trước khi biến thành màn hình hoạt động. Không giả lập rằng mọi tính năng Learning/Reporting của Odoo đã có trong DigiX.

## 7. Bảng chuyển hóa từ Odoo sang HPDI

| Thành phần Odoo quan sát                               | Thiết kế HPDI                                                 | Quyết định                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Management, Directory, Departments, hierarchy          | H: người/đội/phòng ban; D: hồ sơ có nguồn                     | Giữ tác vụ và cấu trúc; tách danh bạ xem khỏi quản lý sửa.                         |
| New, tab Work/Resume/Personal/Payroll/Settings         | H: người phụ trách; D: nội dung hồ sơ; P: kiểm tra và lịch sử | Tái nhóm theo tác vụ/quyền, không sao chép toàn bộ biểu mẫu cho mọi vai trò.       |
| Onboarding / Offboarding, Activities                   | P: bước, điều kiện, hộp việc; H: người xử lý                  | Chỉ hiển thị tiến trình có workflow thật, không lấy thông báo Odoo làm bằng chứng. |
| Certifications, Training Attendances, Skills Inventory | D: kỹ năng/chứng chỉ có nguồn; P: hạn/đào tạo nếu cấu hình    | Báo cáo phải drill-down và kiểm quyền; không hứa có sẵn module.                    |
| Graph/Pivot, báo cáo                                   | D: chỉ số theo quyền, định nghĩa và nguồn                     | Chỉ đưa vào nếu có feature/báo cáo thật; không dùng KPI tĩnh.                      |
| Nút AI và trao đổi chung                               | I: trợ lý đúng ngữ cảnh app/role; H: trao đổi                 | Không coi nút AI Odoo là bằng chứng AI HR hoạt động.                               |
| Import/Export/Spreadsheet, cấu hình                    | D: nguồn/kiểm soát dữ liệu; P: quyền và kiểm tra              | Thiết kế quyền/audit riêng; không mặc định đưa vào menu người dùng.                |

## 8. Trạng thái, quyền và nghiệm thu thiết kế

- **Loading / rỗng / 403 / 409 / lỗi mạng:** thông báo riêng; không nhầm “không có hồ sơ” với “không có quyền”; retry không nhân đôi hồ sơ/task. Deep link khác tenant/app/role không lộ tên hoặc dữ liệu.
- **Đổi tenant/app:** hỏi trước nếu có nháp chưa lưu; hủy request cũ, xóa cache/bộ lọc/toast/phiên trợ lý ngữ cảnh trước; không hiện dữ liệu cũ trong lúc tải. Dữ liệu liên app mặc định bị chặn; liên kết chia sẻ không tự thành nguồn AI.
- **Quyền:** UI ẩn menu/hành động theo feature + role + bản ghi; server kiểm độc lập. Không dùng CSS ẩn trường nhạy cảm rồi trả toàn bộ dữ liệu về client. Cơ chế audit ghi ai xem/sửa/duyệt/xuất hồ sơ nhạy cảm theo chính sách.
- **AI-off:** ô I nêu “Chưa có nguồn AI được duyệt” hoặc “Trợ lý tạm ngừng”; không hiện spinner vô hạn/khuyến nghị bịa. H/P/D và tìm kiếm hồ sơ thông thường hoạt động.
- **Responsive và tiếp cận:** desktop dùng bố cục hai cột, mobile xếp H→P→D→I, nút xử lý P luôn tìm được; hỗ trợ bàn phím, focus rõ, nhãn tiếng Việt, WCAG 2.1 AA. Dùng token và quy tắc sáng/tối của [UI-04](DigiX-UI04-thiet-ke-giao-dien.md), không dùng màu là tín hiệu trạng thái duy nhất.

**Frame prototype cần bàn giao:** tổng quan (có/không có AI), danh sách (nhân viên vs HR), chi tiết (quyền thường vs quyền HR), hồ sơ đang xử lý, trạng thái bị từ chối và mobile. Mỗi frame ghi `tenant/app/version/role`, feature, nguồn dữ liệu giả và quyền tương ứng. Chỉ coi là **prototype thiết kế**, không phải bằng chứng chạy thật của `TC-HPDI-01..03`.

**Điều kiện trước khi triển khai:** chốt phạm vi feature HR, schema và quyền theo trường/bản ghi, workflow phiên bản hóa, API hồ sơ/task/lịch sử/báo cáo, chính sách PII, nguồn AI được duyệt (nếu có). Nếu chưa đáp ứng, chỉ dựng prototype bằng dữ liệu giả có nhãn; không thêm menu Employees vào runtime như tính năng đã có.
