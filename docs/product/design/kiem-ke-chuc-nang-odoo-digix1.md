# Kiểm kê chức năng Odoo tại digix1.odoo.com

**Nguồn:** [digix1.odoo.com/odoo/employees](https://digix1.odoo.com/odoo/employees)  
**Ngày khảo sát:** 05/12/2026 · **Phương pháp:** duyệt giao diện bằng trình duyệt với tài khoản đang đăng nhập, đọc menu, màn hình danh sách và một hồ sơ nhân viên mẫu. Không tạo, sửa, xóa, gửi tin nhắn, cài module hay thực hiện giao dịch.

> Đây là **hiện trạng giao diện quan sát được**, không phải đặc tả chức năng của DigiX hay danh sách toàn bộ khả năng của mọi module Odoo. Các mục có nút **Install** trong Apps là ứng dụng có thể cài, **không** được tính là chức năng đang vận hành. Quyền truy cập, cấu hình và dữ liệu có thể làm thay đổi các menu. Những thao tác ghi dữ liệu chưa được kiểm thử đầu-cuối.

## 1. Bản đồ ứng dụng hiện có

| Ứng dụng ở menu chính | Chức năng/màn hình quan sát được |
| --- | --- |
| **Discuss** | Chat, kênh, cuộc họp, AI, lịch sử cuộc gọi và cấu hình cộng tác. |
| **Dashboards** | Xem dashboard; thanh bên hiện mục **Invoicing**. Chưa xác minh nội dung chi tiết dashboard. |
| **Invoicing** | Tổng quan hóa đơn/thanh toán, khách hàng, nhà cung cấp, báo cáo và cấu hình. |
| **Employees** | Quản lý nhân viên, danh bạ, phòng ban, học tập/chứng chỉ, thống kê kỹ năng và cấu hình nhân sự. |
| **Apps** | Danh mục module, tìm kiếm/lọc theo nhóm, xem thông tin và nút cài module chưa cài. |
| **Settings** | Cấu hình chung, người dùng/công ty và các nhóm thiết lập Invoicing, Employees. |

Thanh trên cùng còn có **AI**, thông báo **Messages**, **Activities**, **Odoo Studio** và menu tài khoản/trạng thái trực tuyến. Việc có nút Odoo Studio trên thanh công cụ không đồng nghĩa module Studio độc lập đã cài: thẻ Studio trong Apps vẫn hiển thị **Install**.

## 2. Employees — quản lý nhân sự

### 2.1. Menu

| Nhóm | Mục |
| --- | --- |
| Chính | **Management** (quản lý hồ sơ nhân viên), **Directory** (danh bạ nhân viên), **Departments** (phòng ban). |
| Learning | **Certifications**, **Training Attendances**. |
| Reporting | **Skills Inventory**. |
| Configuration | **Settings**, **Onboarding / Offboarding**, **Employee Types**, **Work Locations**, **Departure Reasons**, **Skill Types**, **Working Schedules**, **Job Positions**, **Contract Templates**. |

**Management:** tạo hồ sơ bằng **New**; xem danh sách dạng **Kanban, List, Hierarchy, Activity, Graph, Pivot**; mở thẻ nhân viên và xem hoạt động. Danh sách Kanban có phân nhóm phòng ban. Menu thao tác danh sách có **Import**, **Export** và **Spreadsheet**.

**Tìm kiếm/lọc:** tìm nhân viên; lọc hợp đồng dài hạn, có thời hạn, đang báo trước, hết hợp đồng, ngày bắt đầu/kết thúc hợp đồng, hồ sơ lưu trữ; tạo bộ lọc riêng. Nhóm theo quản lý, phòng ban, vị trí, thẻ, loại nhân viên, nơi làm việc, ngày bắt đầu hợp đồng, ngày nghỉ việc hoặc thuộc tính khác; lưu tìm kiếm yêu thích.

**Directory:** tra cứu thẻ liên hệ nhân viên, lọc theo công ty/phòng ban, đổi Kanban/List/Hierarchy. **Departments:** xem phòng ban và số nhân viên, tạo mới, đổi Kanban/List/Hierarchy, mở danh sách nhân viên của phòng ban.

### 2.2. Hồ sơ nhân viên

Hồ sơ mẫu hiển thị ảnh, tên, email/điện thoại/di động công việc, thẻ, trạng thái mời (**Invite / Not Invited**), lịch sử, điều hướng hồ sơ và luồng trao đổi. Các tab:

| Tab | Trường và chức năng nhìn thấy |
| --- | --- |
| **Payroll** | Tổng quan hợp đồng; nạp mẫu hợp đồng (**Load a Template**); loại nhân viên, hợp đồng, lương, nhóm trả lương, giờ làm. Đây là **trường trong hồ sơ**, không chứng minh module Payroll đã cài (thẻ Payroll trong Apps hiển thị Install). |
| **Work** | Phòng ban, vị trí, chức danh, quản lý, địa điểm làm việc; nơi làm việc theo từng ngày trong tuần; thông tin bổ sung; sơ đồ cấp dưới (**Full Chart**). |
| **Resume** | Kinh nghiệm làm việc, học vấn, ngôn ngữ và các nhóm kỹ năng với cấp độ/tỷ lệ; có nút **ADD** và xóa dòng. |
| **Personal** | Thông tin liên hệ riêng, tên pháp lý, ngày/nơi sinh, giới tính, quốc tịch, giấy tờ tùy thân/hộ chiếu/visa/giấy phép lao động, liên hệ khẩn cấp, địa chỉ, quãng đường đi làm, tình trạng hôn nhân/con cái, trình độ và lĩnh vực học tập. Có thể chứa dữ liệu nhạy cảm: tài liệu này không ghi giá trị của cá nhân. |
| **Settings** | Liên kết tài khoản người dùng, múi giờ, người phụ trách HR, mã PIN, mã thẻ (**Badge ID**, nút **Generate**). |

Luồng trao đổi trên hồ sơ có **Send message**, **Log note**, **Activity**, tìm tin nhắn, đính kèm tệp và theo dõi. Có liên kết tới kế hoạch onboarding trong thông báo hệ thống. Các nút/biểu mẫu được quan sát nhưng chưa thử gửi hoặc lưu.

## 3. Invoicing — hóa đơn

**Dashboard** hiển thị các chỉ số **Invoices**, **Expenses**, **Receivable**; lối tắt thiết lập mẫu hóa đơn, khai báo công ty, tạo hóa đơn/bill, tải bill lên, ngân hàng/tiền mặt và giao dịch.

| Menu | Chức năng |
| --- | --- |
| **Customers** | Invoices, Credit Notes, Payments, Products, Customers. |
| **Vendors** | Bills, Refunds, Payments, Products, Vendors. |
| **Reporting** | Partner Ledger, Customer Statement, Aged Receivable, Aged Payable, Invoice Analysis, Cashflow Analysis. |
| **Configuration** | Settings, Online Payments, Taxes, Journals, Currencies, Fiscal Positions, Invoice Reminders, Payment Terms, Product Categories. |

Các lối tắt kết nối ngân hàng và giao dịch được hiển thị, nhưng **chưa xác minh kết nối hoặc thanh toán thực tế**.

## 4. Discuss — cộng tác

- Menu: **Discuss**, **Channels**, **Call History**; **Configuration** gồm Settings, Categories, Canned Responses, Roles, Notifications, Voice & Video.
- Giao diện trao đổi có **Chats**, **Channels**, **Meetings**, **AI**, tạo **Chat**, tìm hội thoại, lọc **All / Unread / Group**.
- Trong hội thoại: nhập/gửi tin, GIF, emoji, tìm tin nhắn, tệp đính kèm, tin đã ghim, mời người tham gia, tắt thông báo và menu thao tác khác. Có lời mời bật thông báo đẩy.
- Không kiểm thử gọi thoại/video hay gửi tin.

## 5. Dashboards, Apps và Settings

### Dashboards

Menu **Dashboards** và thanh bên có mục **Invoicing**. Giao diện dashboard chi tiết chưa được khảo sát đủ để liệt kê widget hoặc hành vi.

### Apps

Màn hình **Install a Module** hỗ trợ tìm kiếm, lọc danh mục (**Sales, Website, Services, Accounting, Supply Chain, Productivity, Marketing, Human Resources, Shipping Connectors, ESG, Customizations, Administration**...), xem theo Kanban/List, xem thông tin module (**Learn More / Module Info**) và cài đặt (**Install**). Danh mục hiển thị 80 thẻ ứng dụng theo bộ lọc tại thời điểm khảo sát; phần lớn **chưa cài**. Ví dụ Sales, CRM, Website, Inventory, Accounting, Project, Recruitment, Time Off, Payroll, Expenses đều có nút **Install**. Không diễn giải chúng thành tính năng hiện có. Thẻ Invoicing, Employees, Discuss không có nút Install; Skills Management cũng hiển thị không có nút Install.

### Settings

- Menu **General Settings**, **Users & Companies → Users / Companies**.
- **General Settings:** mời/quản lý người dùng; ngôn ngữ; thông tin công ty và mẫu tài liệu; đơn vị đo; email; Discuss/hoạt động; liên hệ; quyền truy cập và API keys; tích hợp; công cụ nhà phát triển. Có **Save / Discard**.
- Có tab cài đặt riêng **Invoicing** và **Employees**. Trong **Employees** thấy giờ làm/múi giờ công ty, tùy chọn nhân sự và thời gian cảnh báo hợp đồng/giấy phép lao động sắp hết hạn. Không thay đổi thiết lập.

## 6. Giới hạn kiểm kê

1. Đây là **kiểm kê các ứng dụng và mục giao diện truy cập được**, kèm một số màn hình điển hình; chưa duyệt mọi biểu mẫu con, pop-up, quyền vai trò, tình huống dữ liệu hoặc mọi module trong cửa hàng Apps.
2. Các nút tạo, nhập/xuất, sửa, xóa, cài đặt, gửi tin, thanh toán chỉ được ghi nhận là **có trên giao diện**, không được xác nhận chạy thành công.
3. Không ghi dữ liệu cá nhân từ các hồ sơ mẫu. Tên, email và số điện thoại hiển thị trên website là dữ liệu demo, không cần thiết cho danh mục chức năng.
4. Giao diện báo **bản dùng thử còn 14 ngày** tại thời điểm khảo sát; khả năng truy cập về sau có thể thay đổi.
