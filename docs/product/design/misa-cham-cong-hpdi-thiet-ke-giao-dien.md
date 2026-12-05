# AMIS Chấm công → H-P-D-I — đề xuất giao diện DigiX

**Trạng thái:** thiết kế UI/UX đề xuất, **chưa triển khai/nghiệm thu**.  
**Nguồn giao diện:** [kiểm kê AMIS Chấm công](kiem-ke-chuc-nang-misa-cham-cong.md). **Khung:** [SRS DigiX Lab v2.5](../requirements/SRS%20DigiX%20Lab%20-%20%C4%90%E1%BA%B7c%20t%E1%BA%A3%20y%C3%AAu%20c%E1%BA%A7u%20ph%E1%BA%A7n%20m%E1%BB%81m.md) và [thiết kế Employees H-P-D-I](employees-hpdi-thiet-ke-giao-dien.md). Tham chiếu HPDI: `~/vault/00 - Inbox/Đề thi Phần mềm nguồn mở - OLP 2026.md` (§1, §2.2), `~/vault/01 - Notes/DX-OS 2 - Chương 2 - Mô hình HPDI và Phương pháp đánh giá năng lực số (DTI).md` (§2.1–2.3).

## 1. Đích chuyển hóa và ranh giới

Giữ tác vụ cốt lõi “ca → phân ca → ghi nhận công → đơn/duyệt → đối soát bảng công → báo cáo”, nhưng chuyển từ danh sách menu nghiệp vụ sang bốn câu hỏi xuyên suốt:

| Không gian | Người dùng cần thấy | Thành phần trong ứng dụng chấm công đề xuất |
| --- | --- | --- |
| **H · Con người** | Ca của tôi, công của tôi, đơn của tôi, việc cần tôi xử lý, ai chịu trách nhiệm. | Lịch ca cá nhân, chấm công theo quyền, hộp việc duyệt/xác nhận, người thay thế/liên hệ, vai trò và phạm vi đội. |
| **P · Quy trình** | Vì sao công/đơn đang ở trạng thái này, bước kế tiếp là gì, ai được thao tác. | Quy định chấm công có phiên bản, luồng đề nghị nghỉ/đổi ca/cập nhật công, chốt công và gửi xác nhận; kiểm tra điều kiện, xử lý ngoại lệ, audit. |
| **D · Dữ liệu** | Công và báo cáo tính từ sự kiện nào, thiết bị/nguồn nào, cập nhật khi nào. | Dòng sự kiện chấm công, đối soát với ca/đơn, bảng chi tiết/tổng hợp có khả năng truy nguồn, số liệu theo quyền. |
| **I · Trí tuệ** | Gợi ý có căn cứ gì, có được phép xem và dùng không. | Cảnh báo thiếu ca/thiếu giờ vào, phát hiện trường hợp cần đối soát, trợ lý giải thích quy định **nếu được duyệt và có nguồn**; không tự kết luận vi phạm, tự phạt hay duyệt. |

**Không chia thành bốn ứng dụng biệt lập.** Mỗi ca/đơn/bảng công có H (người), P (bước), D (bằng chứng), I (gợi ý tùy chọn). Không chấm “% HPDI” hoặc quy đổi DTI từ số chức năng: nguồn vault §2.4 chưa có công thức. AMIS là tham chiếu giao diện, không phải nguồn API/dữ liệu cho DigiX. Đây cũng **không** phải đề xuất sao chép hệ thống nhận diện khuôn mặt hay chính sách lưu trữ 6 tháng của MISA.

## 2. Điều hướng và chức năng có điều kiện

`Tenant → App đã xuất bản có quyền → Chấm công → menu theo feature + role`, như [UI/UX v2.5](DigiX%20Lab%20-%20UI%20UX%20v2.5.md). Header hiện tenant/app/phiên bản/vai trò. Chỉ bật những mục có feature, API và quyền:

| Menu đề xuất | Vai trò HPDI | Khả năng tương ứng từ AMIS |
| --- | --- | --- |
| **Hôm nay** | H/P/D/I | Ca dự kiến, ghi nhận thực tế, đơn đang chờ, lệch công có nguồn, gợi ý có điều kiện. |
| **Việc của tôi** | H/P | Đơn chờ duyệt, yêu cầu bổ sung, xác nhận bảng công; chỉ việc được giao. |
| **Ca & lịch** | H/P/D | Danh mục ca, phân ca, lịch cá nhân/đội, đăng ký/đổi ca nếu đã bật. |
| **Chấm công** | H/D/P | Bản ghi công, nguồn, đối soát, bảng chi tiết và tổng hợp. |
| **Đơn & phê duyệt** | H/P/D | Nghỉ, đi muộn/về sớm, làm thêm, từ xa, công tác, cập nhật công; mỗi loại chỉ hiện nếu chọn. |
| **Báo cáo** | D | Đi làm/vắng mặt, nghỉ, làm thêm, công tác, giờ làm; bộ lọc, nguồn và lịch gửi nếu được bật. |
| **Cấu hình** | P/D | Quy định, mẫu, thiết bị/nguồn dữ liệu, người dùng/phân quyền; chỉ quản trị được phép. |

Không mặc định tích hợp **Employees**, **Payroll**, máy chấm công, mobile, khuôn mặt, GPS, Wi‑Fi, gửi email hoặc AVA. Nếu chọn kết nối liên app Employees thì phải cấu hình phạm vi/loại bản ghi/quyền và kiểm lại trên API; chia sẻ liên app **không** tự mở nguồn cho AI. “Chuyển tính lương” cần hợp đồng tích hợp riêng, không tự hiển thị là đã gửi.

**Vai trò minh họa, chưa cấp quyền mặc định:** nhân viên xem công/đơn của mình; quản lý duyệt phần đội được giao; HR đối soát và chốt bảng được phân công; quản trị cấu hình ca/quy định/nguồn. Người tạo đơn không tự duyệt khi cấu hình cấm. Có quyền xem đội **không** mặc nhiên xem vị trí GPS/ảnh chấm công hoặc dữ liệu y tế trong lý do nghỉ.

## 3. Wireframe: “Hôm nay”

```text
Tenant / App Chấm công / Phiên bản / Vai trò
Hôm nay · Việc của tôi · Ca & lịch · Chấm công · Đơn · Báo cáo

┌ H  Ca của tôi ───────────────┬ P  Việc cần làm ──────────────────┐
│ Ca <giờ>  [Ghi nhận công]*   │ Đơn chờ tôi duyệt: <số giả>       │
│ Người phụ trách: <vai trò>   │ Công cần đối soát: <số giả>       │
│ [Xem lịch / Đơn của tôi]     │ [Mở hộp việc / Xem quy định]      │
├──────────────────────────────┼───────────────────────────────────┤
│ D  Công hôm nay              │ I  Hỗ trợ theo ngữ cảnh           │
│ Dự kiến ↔ ghi nhận          │ Gợi ý có dẫn nguồn / AI tắt      │
│ Nguồn · thời điểm đồng bộ    │ [Xem căn cứ] [Bỏ qua gợi ý]       │
│ [Xem sự kiện nguồn]          │                                   │
└──────────────────────────────┴───────────────────────────────────┘
```

`*` Chỉ hiện nếu có phương thức ghi nhận công **thực sự được cấu hình và cấp quyền**. Không dùng nút demo ghi nhận công giả; khi không có nguồn, hiển thị “Chưa cấu hình cách chấm công”, không tạo bản ghi. `<số giả>` là chỗ dành cho dữ liệu prototype, không phải số liệu khảo sát. Mobile xếp H→P→D→I, không giấu CTA xử lý P.

## 4. Wireframe: một bản ghi/đơn

```text
< Đơn xin nghỉ / Cập nhật công >  <Trạng thái>  <Phiên bản quy trình>
H  Người nộp · Người duyệt · Người thay thế · Quyền của tôi
P  Nháp → Gửi → Chờ duyệt → [Duyệt/Từ chối/Yêu cầu bổ sung]
   Điều kiện cần · lý do · hạn · bước tiếp theo
D  Ngày/ca · loại nghỉ/công · tệp (theo quyền)
   Nguồn bản ghi · lịch sử thay đổi · dữ liệu công liên quan
I  Giải thích quy định / gợi ý chỗ thiếu (nếu bật, có dẫn nguồn)
   “Không đủ bằng chứng” hoặc “Trợ lý chưa khả dụng”
```

Trong danh sách ca/đơn/bảng công, giữ tìm kiếm, trạng thái, khoảng thời gian, đơn vị theo quyền. **Bảng tổng hợp** phải cho drill-down tới từng ca → sự kiện chấm công gốc → đơn điều chỉnh/duyệt → phiên bản quy tắc tính công. Nếu bản ghi nguồn đã hết hạn lưu giữ hoặc bị thu hồi, hiện rõ “Không còn nguồn để xác minh”, không trình bày chỉ số như chắc chắn. Tách thời gian **sự kiện**, **máy đồng bộ** và **hệ thống ghi nhận**; nêu múi giờ/nguồn. Lịch sử không bị ghi đè khi sửa công.

## 5. Luồng đề xuất: thiếu giờ vào/ra và đề nghị cập nhật công

1. **D:** hệ thống nhận một sự kiện từ nguồn đã cấu hình, lưu mã nguồn/thiết bị, timestamp, múi giờ, trạng thái đồng bộ. Nếu không có kết nối, không tự sinh sự kiện.
2. **P:** so với phân ca/quy tắc **đúng phiên bản đang áp dụng**; thiếu giờ vào/ra thì đánh dấu **cần đối soát**, không tự khẳng định người lao động vắng mặt hay trừ lương. Quy tắc, ngoại lệ, tài liệu bắt buộc do tenant quyết định.
3. **H:** nhân viên được quyền xem thông báo và gửi **đề nghị cập nhật công** có lý do/tệp theo chính sách; người được giao xem bằng chứng, yêu cầu bổ sung hoặc xử lý. API chặn tự duyệt nếu cấu hình cấm, chặn xử lý lại task; retry tạo đơn không nhân đôi.
4. **D:** sau xử lý, bảng công hiển thị công gốc, điều chỉnh, người/lý do/thời điểm/phê duyệt và nguồn. Dashboard “cần đối soát” mở đúng các hồ sơ được phép, không đếm lộ người ngoài quyền.
5. **I:** nếu nguồn được duyệt, trợ lý nêu “thiếu sự kiện” và gợi ý kiểm tra ca/đơn; dẫn nguồn cụ thể hoặc nói không biết. AI không tự sửa công, duyệt đơn, áp dụng khấu trừ hay gửi dữ liệu vị trí/ảnh cho nhà cung cấp ngoài.

**Luồng nghỉ phép/đổi ca/chốt bảng công** dùng cùng cấu trúc nhưng mỗi quy trình có trạng thái, người duyệt, ràng buộc và phiên bản riêng. Đừng lấy trạng thái “Chờ duyệt” ở MISA làm quy trình mặc định của mọi tenant.

## 6. Bảng ánh xạ chức năng AMIS → HPDI

| Chức năng tham chiếu | Chuyển hóa cho DigiX | Điều kiện |
| --- | --- | --- |
| Nhân viên, phân quyền, ca cá nhân | **H:** vai trò, lịch/việc của tôi, người chịu trách nhiệm | Phạm vi theo tenant/app/bản ghi. |
| Danh mục ca, phân ca, quy định, đơn/phê duyệt | **P:** bước/điều kiện, rào chắn trước gửi/duyệt, ngoại lệ và phiên bản | Không tự bịa ngưỡng phút, phép, hệ số hoặc quy định pháp lý. |
| Bản ghi máy/ứng dụng, bảng công, báo cáo | **D:** nguồn, múi giờ, độ trễ, lineage và drill-down | Bảo vệ ảnh/GPS, thời hạn lưu giữ theo chính sách DigiX, không sao chép MISA. |
| AVA, “Thêm bằng AI”, gợi ý đơn/báo cáo | **I:** gợi ý nháp đúng nguồn/quyền; xác nhận bởi người | Có cấu hình AI được duyệt; nếu tắt vẫn dùng H/P/D. |
| Lịch gửi báo cáo, mẫu xuất, chuyển tính lương | **P/D:** tác vụ phát hành có quyền/audit và tích hợp riêng | Chỉ bật khi API/feature và kênh nhận đã được xác nhận. |

## 7. Trạng thái và kiểm tra thiết kế

- **AI-off / không có nguồn:** I nêu lý do, không hiển thị cảnh báo tưởng tượng. Tìm kiếm, phân ca, đơn, duyệt, công và báo cáo H/P/D không phụ thuộc I.
- **Quyền và riêng tư:** server lọc theo tenant/app/role/bản ghi, cả ở bảng, API, xuất tệp, báo cáo, thông báo và AI. Không đưa khuôn mặt, GPS, ảnh, lý do nghỉ nhạy cảm vào prompt/log/index mặc định. Dữ liệu sinh trắc/định vị là **ngoài phạm vi bản thiết kế cơ bản**; cần đánh giá mục đích, cơ sở pháp lý, bảo mật, lưu giữ/xóa và chấp thuận trước khi cân nhắc.
- **Lỗi và đối soát:** loading/rỗng/403/409/thiếu nguồn/mất đồng bộ biểu thị riêng; không coi chưa đồng bộ là nghỉ không phép. Gửi đơn/chốt công chỉ đổi trạng thái sau API xác nhận; hiển thị nháp chưa lưu và cảnh báo khi đổi app/tenant.
- **Báo cáo:** mỗi chỉ số có định nghĩa, khoảng thời gian, múi giờ, thời điểm cập nhật, tập nguồn có quyền; lịch gửi định kỳ phải kiểm quyền **lúc gửi**, không chỉ lúc lập lịch.
- **UI:** nhãn tiếng Việt, bàn phím/focus, WCAG 2.1 AA, responsive; dùng token của [UI-04](DigiX-UI04-thiet-ke-giao-dien.md), không dùng màu đơn độc báo trạng thái.

**Frame prototype cần bàn giao:** Hôm nay nhân viên (AI-on/off), hộp việc quản lý, danh sách ca, đơn xin nghỉ (nháp/chờ duyệt/bị từ chối), bản ghi thiếu giờ chấm, bảng công có drill-down, báo cáo giới hạn quyền, màn 403 và mobile. Mỗi frame ghi tenant/app/version/role, feature, nguồn dữ liệu giả có nhãn. Prototype **không** phải bằng chứng đạt `TC-HPDI-01..03`.

**Điều kiện trước khi triển khai:** xác nhận danh mục feature chấm công, schema sự kiện/ca/đơn, quyền theo trường/bản ghi, workflow có phiên bản, quy tắc tính công được tenant duyệt, nguồn thiết bị (nếu có), API/chính sách lưu giữ, audit, liên kết Employees/Payroll (nếu có), nguồn và phê duyệt AI (nếu có). Không thêm menu Chấm công vào runtime như chức năng đã hoạt động chỉ vì có wireframe.
