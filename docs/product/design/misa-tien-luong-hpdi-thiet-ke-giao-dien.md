# AMIS Tiền lương → H-P-D-I — đề xuất giao diện DigiX

**Trạng thái:** thiết kế UI/UX đề xuất, **chưa triển khai/nghiệm thu**.  
**Nguồn giao diện:** [kiểm kê AMIS Tiền lương](kiem-ke-chuc-nang-misa-tien-luong.md). **Khung:** [SRS DigiX Lab v2.5](../requirements/SRS%20DigiX%20Lab%20-%20%C4%90%E1%BA%B7c%20t%E1%BA%A3%20y%C3%AAu%20c%E1%BA%A7u%20ph%E1%BA%A7n%20m%E1%BB%81m.md), [UI/UX v2.5](DigiX%20Lab%20-%20UI%20UX%20v2.5.md) và [thiết kế Chấm công H-P-D-I](misa-cham-cong-hpdi-thiet-ke-giao-dien.md). Tham chiếu mô hình HPDI: `~/vault/00 - Inbox/Đề thi Phần mềm nguồn mở - OLP 2026.md` (§1, §2.2) và `~/vault/01 - Notes/DX-OS 2 - Chương 2 - Mô hình HPDI và Phương pháp đánh giá năng lực số (DTI).md` (§2.1–2.3).

## 1. Chuyển hóa: người chịu trách nhiệm, quy trình, bằng chứng, trợ lý

| Không gian | Câu hỏi trên giao diện Tiền lương | Thành phần đề xuất |
| --- | --- | --- |
| **H · Con người** | Ai chuẩn bị, kiểm tra, duyệt, xác nhận và được xem phiếu nào? | Hộp việc cá nhân; vai trò kế toán lương/HR/người duyệt/người lao động; người phụ trách từng kỳ, phiếu lương của chính mình; phân quyền theo trường và bản ghi. |
| **P · Quy trình** | Kỳ lương đang ở bước nào? Cần điều kiện gì trước khi chốt/chi? | Cấu hình quy tắc/mẫu có phiên bản → nạp đầu vào → kiểm tra → tính → rà soát → duyệt → phát phiếu/xác nhận → lập lệnh chi → đối soát; rào chắn và xử lý lại an toàn. |
| **D · Dữ liệu** | Con số lương này đến từ công, KPI, phụ cấp, khấu trừ và phiên bản quy tắc nào? | Bảng chi tiết có drill-down tới nguồn đầu vào, phép tính và lịch sử; bảng tổng hợp, thuế và báo cáo theo đúng quyền. |
| **I · Trí tuệ** | Có cảnh báo/gợi ý nào có dẫn nguồn đáng tin cậy? | Gợi ý kiểm tra công thức, đầu vào thiếu, khoản bất thường; giải thích cách tính từ phiên bản đã duyệt nếu AI được phép. Không tự quyết định thuế, duyệt hoặc trả tiền. |

HPDI là **bốn năng lực trong cùng một kỳ lương**, không phải bốn ứng dụng tách rời. Không suy ra “điểm HPDI” từ số module hoặc gán tỷ lệ H/P/D/I tùy ý; nguồn vault §2.4 chưa đưa công thức quy đổi. AMIS là **tham chiếu UX**, không phải nguồn mã, dữ liệu, biểu thuế hay quyền cho DigiX.

**Ranh giới nghiêm ngặt:** DigiX hiện chưa được tài liệu này xác nhận có engine Payroll, kết nối ngân hàng hoặc API thuế. Chỉ thiết kế app Tiền lương **tương lai** khi có feature/schema/quyền/workflow/API được phê duyệt. Không dùng dữ liệu lương thật trong prototype.

## 2. Điều hướng trong app và vai trò

`Tenant → App được cấp quyền → Tiền lương (phiên bản đã xuất bản) → menu theo feature/role`. Header ghi tenant, app, phiên bản, vai trò và kỳ đang chọn. Menu đề xuất:

| Menu | Năng lực chủ đạo | Đối chiếu AMIS |
| --- | --- | --- |
| **Kỳ lương của tôi** | H/P/D/I | Việc được giao, trạng thái kỳ, nguồn thiếu, gợi ý có điều kiện. |
| **Việc cần xử lý** | H/P | Kiểm tra đầu vào, duyệt, xác nhận phiếu, đối soát chi trả theo phân công. |
| **Dữ liệu đầu vào** | D/P | Công, doanh số, KPI, sản phẩm, thu nhập/khấu trừ khác — chỉ mục được cấu hình. |
| **Bảng lương** | P/D | Thành phần, mẫu, bảng theo kỳ, tổng hợp/phân bổ/ngân sách nếu bật. |
| **Thuế & bảo hiểm** | P/D | Bảng tạm tính/quyết toán và chính sách theo quyền, chỉ khi có chức năng pháp lý được kiểm định. |
| **Chi trả** | P/D/H | Bảng/lệnh chi, đối soát kết quả thực tế và người phê duyệt; không đồng nhất “tính xong” với “đã trả”. |
| **Báo cáo** | D | Thu nhập, cơ cấu, chi phí, lịch sử, chi trả, công nợ/ngân sách, có nguồn và phạm vi quyền. |
| **Cấu hình** | P/D | Thành phần/công thức, mẫu, kỳ, phụ cấp/khấu trừ, quyền, nguồn tích hợp, mẫu phiếu/thông báo. |

**Vai trò minh họa, không cấp mặc định:** người lao động chỉ xem phiếu của chính mình; HR kiểm tra dữ liệu nhân sự được giao; người lập lương tính/đối soát; người duyệt có quyền duyệt riêng; người thực hiện chi có quyền riêng; quản trị cấu hình và audit. Tách nhiệm vụ *lập–duyệt–chi* theo cấu hình tenant; nếu một người kiêm nhiều vai trò phải có quy tắc xung đột/ngoại lệ rõ ràng. Quản lý đội không mặc nhiên xem lương từng người. Hành động **xuất dữ liệu, gửi phiếu, duyệt, phát lệnh chi và xem số tài khoản** cần quyền riêng trên API, không chỉ ẩn nút.

## 3. Wireframe: kỳ lương

```text
Tenant / App Tiền lương / Phiên bản / Vai trò       Kỳ: <tháng/năm>
Kỳ lương của tôi · Việc cần xử lý · Đầu vào · Bảng lương · Chi trả

┌ H  Việc của tôi ───────────────┬ P  Tiến độ kỳ ───────────────────┐
│ <số giả> đầu vào chờ rà soát  │ Nháp → Kiểm tra → Chờ duyệt      │
│ <số giả> phiếu cần xác nhận   │ → Đã chốt → Chờ chi → Đã đối soát│
│ [Mở hộp việc]                 │ [Xem điều kiện chặn bước]        │
├───────────────────────────────┼───────────────────────────────────┤
│ D  Độ đầy đủ dữ liệu          │ I  Hỗ trợ có căn cứ              │
│ Công / KPI / Phụ cấp / …      │ Cảnh báo thiếu nguồn hoặc        │
│ Nguồn + phiên bản + cập nhật  │ “Trợ lý chưa khả dụng”           │
│ [Xem nguồn được phép]         │ [Xem căn cứ] [Bỏ qua]            │
└───────────────────────────────┴───────────────────────────────────┘
```

`<số giả>` chỉ dành cho prototype. Không hiển thị tổng quỹ lương hoặc số tiền của người khác cho vai trò không có quyền, kể cả trong KPI/notification. Nếu không có nguồn Chấm công hay KPI, ghi rõ “Chưa kết nối/không được cấp quyền”; không mặc định bằng 0. Trạng thái **Đã chốt**, **Đã phát phiếu**, **Đã gửi lệnh chi**, **Ngân hàng xác nhận** và **Đã đối soát** phải là các mốc khác nhau, chỉ hiển thị mốc có nghiệp vụ được bật.

## 4. Wireframe: bảng lương và phiếu lương

```text
<Bảng lương kỳ ...>  <Đơn vị/phạm vi>  <Trạng thái & phiên bản quy tắc>
H  Người lập · Người kiểm tra · Người duyệt · Người chi (theo quyền)
P  Nạp dữ liệu → Kiểm tra → Tính nháp → Duyệt → Chốt
   Lỗi/ràng buộc ở bước hiện tại   [Gửi duyệt]* [Yêu cầu sửa]*
D  Dòng tổng hợp và chi tiết có quyền
   Thành phần → công thức/version → đầu vào có nguồn/timestamp
   Khác biệt so với lần tính trước; lịch sử điều chỉnh có lý do
I  Gợi ý kiểm tra thiếu đầu vào/bất thường (có nguồn) hoặc AI-off
```

`*` Chỉ hiện khi vai trò và trạng thái cho phép, API kiểm lại. **Phiếu lương cá nhân** là một view riêng cho đúng nhân viên được phép: thành phần thu nhập/khấu trừ, kết quả, kỳ, phiên bản quy tắc và liên kết giải thích theo quyền. Không đưa số tài khoản, mã số thuế hoặc thu nhập cá nhân vào preview/log/trợ lý mặc định. Dữ liệu báo cáo tổng hợp cần kiểm cả quyền xem chi tiết/drill-down; không cho thống kê suy ngược lương cá nhân từ nhóm quá nhỏ.

## 5. Luồng mẫu: từ đầu vào đến chi trả

1. **P/D — Chốt nguồn:** người có quyền chọn kỳ, mẫu/công thức đã phê duyệt và nguồn công, KPI, phụ cấp/khấu trừ. Mỗi lô có nguồn, phiên bản, thời điểm, độ trễ và trạng thái. Liên kết Employees/Chấm công cùng tenant chỉ đọc đúng phạm vi được cấp; mặc định **không có liên kết**.
2. **D/P — Tính nháp:** kiểm dữ liệu thiếu/trùng, lỗi công thức, kỳ không khớp; tính ra bản nháp có input snapshot và phiên bản công thức. Chưa có nguồn thì báo thiếu, **không tự điền 0**. Tính lại phải lưu lần chạy mới, không sửa đè kết quả cũ.
3. **H/P — Rà soát và duyệt:** người được phân công xem thay đổi, bằng chứng và xử lý ngoại lệ; gửi duyệt có lý do. API chặn người không có quyền, tự duyệt nếu bị cấm và duyệt lại sau khi hoàn tất. Chỉnh quy tắc đã duyệt phải tạo phiên bản mới và chính sách tính lại; không ngầm thay đổi kỳ đã chốt.
4. **P/D — Chốt và phát phiếu:** chỉ sau duyệt đúng nhánh/quyền; phiếu gửi tới người có quyền, ghi trạng thái gửi/nhận/xác nhận riêng. Retry idempotent để không tạo/gửi trùng. Báo cáo truy ngược được từng dòng về nguồn phù hợp quyền.
5. **P/H/D — Chi trả:** lập đề nghị chi từ bảng **đã chốt**, kiểm quyền người phát lệnh, ngân hàng/đối tác và phê duyệt bổ sung theo chính sách; chỉ đánh dấu “đã chi” khi có xác nhận thực tế đáng tin cậy. Lỗi/không rõ kết quả cần đối soát, không tự thử lại lệnh chuyển tiền có nguy cơ chi trùng. **Không phát lệnh thật trong prototype hoặc khi chưa có tích hợp đã phê duyệt.**
6. **I — Nếu có nguồn được phê duyệt:** đề xuất lỗi/cảnh báo chênh lệch và giải thích công thức **với dẫn nguồn** tới phiên bản và dữ liệu người hỏi được xem. Không tự sửa công thức, quyết toán, duyệt, phát phiếu hoặc trả tiền; AI tắt thì các bước 1–5 vẫn hoạt động.

**Thuế TNCN, bảo hiểm/công đoàn:** cần biểu/mức, thời điểm hiệu lực, căn cứ pháp lý và cơ chế cập nhật/kiểm định riêng cho từng tenant/kỳ; UI phải nêu nguồn, phiên bản, ngày hiệu lực. Không bê số liệu/công thức mặc định của AMIS thành quy tắc cho DigiX và không quảng bá trợ lý như tư vấn pháp lý.

## 6. Ánh xạ AMIS → H-P-D-I

| Thành phần tham chiếu | Thiết kế HPDI | Quyết định |
| --- | --- | --- |
| Nhân viên, phân quyền, gửi xác nhận/duyệt | **H:** ai làm, ai xem phiếu, tách người lập/duyệt/chi | Quyền theo bản ghi và trường; không sao chép quyền AMIS. |
| Thành phần lương, mẫu, quy tắc, kỳ | **P:** cấu hình được duyệt/phiên bản hóa; **D:** công thức và input | Rào chắn khi thiếu nguồn, lỗi công thức, quyền xung đột. |
| Chấm công, doanh số, KPI, sản phẩm, khoản khác | **D:** nguồn từng khoản, đối soát và lineage | Không tự nối ứng dụng khác; liên kết rõ quyền và audit. |
| Bảng lương, tạm ứng, thuế, chi trả | **P:** bước/duyệt/đối soát; **D:** kết quả có lịch sử | Tách tính, chốt, gửi, chi thực tế; thuế cần kiểm định pháp lý. |
| Báo cáo và lịch gửi | **D:** KPI có nguồn và phạm vi; **P:** lịch phát hành có quyền | Kiểm quyền lúc chạy/gửi, không chỉ lúc tạo lịch. |
| Trung tâm AI, AVA, “kiểm tra công thức” | **I:** gợi ý nháp và giải thích có dẫn nguồn | AI tắt thì H/P/D chạy; không tự ra quyết định tài chính. |

## 7. Quyền, trạng thái và bàn giao

- **Bảo mật:** lương, tài khoản ngân hàng, định danh thuế, bảo hiểm và khoản khấu trừ là dữ liệu nhạy cảm. API kiểm tenant/app/role/bản ghi/trường ở mọi danh sách, báo cáo, xuất tệp, thông báo và trợ lý. Không lấy quyền xem “đơn vị” làm quyền xem lương của từng người. Audit xem/sửa/tính/duyệt/phát/chi/xuất theo chính sách.
- **Ngữ cảnh:** đổi tenant/app/kỳ phải hủy request cũ, xóa cache/bộ lọc/toast/phiên AI theo ngữ cảnh, hỏi khi có nháp chưa lưu. Deep link sai quyền không lộ tên/bản ghi. Liên app không tự cấp quyền làm nguồn AI.
- **Trạng thái:** loading, trống thật, chưa cấu hình, chưa được phép, thiếu nguồn, lỗi tính, xung đột phiên bản, 403/409, AI-off và lỗi chi trả phải có lời giải thích khác nhau. Không hiển thị “Đã thanh toán” nếu chỉ có một nút click hoặc giao dịch đang xử lý.
- **Giao diện:** tiếng Việt, WCAG 2.1 AA, hỗ trợ bàn phím/mobile; dùng token theo [UI-04](DigiX-UI04-thiet-ke-giao-dien.md). Ở mobile xếp H→P→D→I, nhưng không để thao tác duyệt/chi dễ bấm nhầm; cần xác nhận có tóm tắt số tiền, kỳ và người nhận theo quyền.

**Frame prototype:** tổng quan kỳ (AI-on/off), bảng nháp thiếu nguồn, đối chiếu một dòng công thức, hộp việc duyệt và xung đột người lập–duyệt, phiếu cá nhân, trạng thái chờ chi/đã đối soát, báo cáo bị giới hạn quyền, lỗi 403/409 và mobile. Mỗi frame ghi tenant/app/version/role, feature, trạng thái và **dữ liệu giả có nhãn**. Đây không phải bằng chứng `TC-HPDI-01..03` chạy thật.

**Điều kiện triển khai:** chốt feature Payroll, schema nguồn/kỳ/phiên bản/phiếu, engine công thức được kiểm định, workflow quyền/audit, API nạp/tính/chốt/duyệt/phát/chi, chính sách PII/lưu giữ, căn cứ thuế/bảo hiểm, phương án liên kết app và tích hợp ngân hàng (nếu có), phê duyệt AI/egress (nếu có). Không thêm menu Tiền lương vào runtime như chức năng đã sẵn sàng chỉ vì có thiết kế.
