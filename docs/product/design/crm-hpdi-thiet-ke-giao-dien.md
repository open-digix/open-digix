# CRM (Khách hàng & Cơ hội bán hàng) → H-P-D-I — Đặc tả thiết kế giao diện

**Trạng thái:** đặc tả thiết kế UI/UX chuẩn HPDI làm cơ sở triển khai & nghiệm thu (`TC-HPDI-01..03`).  
**Phạm vi feature trong catalog:** `crm.customers` (`customers`, `contacts`), `crm.opportunities` (`opportunities`).  
**Khung tham chiếu:** [SRS DigiX Lab v2.5](../requirements/SRS%20DigiX%20Lab%20-%20%C4%90%E1%BA%B7c%20t%E1%BA%A3%20y%C3%AAu%20c%E1%BA%A7u%20ph%E1%BA%A7n%20m%E1%BB%81m.md), [UI/UX v2.5](DigiX%20Lab%20-%20UI%20UX%20v2.5.md), [Employees H-P-D-I](employees-hpdi-thiet-ke-giao-dien.md).  
**Cơ sở mô hình HPDI:** `~/vault/01 - Notes/DX-OS 2 - Chương 2 - Mô hình HPDI và Phương pháp đánh giá năng lực số (DTI).md` (§2.1–2.3).

---

## 1. Định hướng chuyển hóa HPDI cho CRM

Chuyển đổi các màn hình CRM từ các bảng/form CRUD rời rạc (`account_table`, `deal_table`, nút `advance` đơn giản) sang không gian làm việc xoay quanh **4 câu hỏi H / P / D / I**:

| Không gian | Bản chất DX-OS | Câu hỏi trên giao diện CRM | Biểu hiện cụ thể trên `crm.*` |
| --- | --- | --- | --- |
| **H · Con người** | Human-in-the-loop (Hằng số `[H]`) | Tôi là ai (vai trò), được làm gì, việc nào đang chờ tôi, ai đang phụ trách khách hàng/cơ hội này? | Vai trò hiện hành (`sales`, `manager`), hộp việc của tôi (cơ hội đang mở cần chăm sóc/chuyển bước), người phụ trách (`ownerMembershipId` / người tạo). |
| **P · Quy trình** | Nhả khớp & Poka-yoke | Cơ hội đang ở giai đoạn nào, bước kế tiếp là gì, điều kiện/rào chắn trước khi chuyển giai đoạn là gì, phiên bản quy trình nào? | Pipeline chuẩn hóa (`lead → qualified → proposal → negotiation → closed_won` / `closed_lost`), điều kiện Poka-yoke từ server (ví dụ: không cho chuyển sang `proposal`/`closed_won` nếu thiếu giá trị dự kiến hoặc khách hàng chưa có liên hệ chính), lý do & lịch sử chuyển giai đoạn bất biến. |
| **D · Dữ liệu** | Sự thật dẫn dắt | Chỉ số/bảng này lấy từ nguồn nào, cập nhật lúc nào, nhấn vào có drill-down về đúng bản ghi được phép xem không? | Chỉ số có định nghĩa, nguồn (`opportunities`, `customers`), `updatedAt`, tổng số chính xác từ server, nút drill-down mở danh sách cơ hội/khách hàng đã lọc sẵn theo quyền; hồ sơ khách hàng liên kết danh sách liên hệ (`contacts`) và cơ hội liên quan. |
| **I · Trí tuệ** | Hỗ trợ theo ngữ cảnh | Có gợi ý/cảnh báo nào có căn cứ trong đúng quyền của tôi không? Nếu AI tắt/thiếu nguồn thì lý do là gì? | `ContextAssistantCard` nhúng tại Tổng quan và Chi tiết bản ghi CRM, bổ sung context provider cho `customers`, `contacts`, `opportunities` lọc theo `tenantId + appId + role`; AI tắt hoặc thiếu nguồn vẫn giữ H/P/D hoạt động 100% (`TC-HPDI-02`, `TC-HPDI-03`). |

### Nguyên tắc ràng buộc
1. **Không chia 4 app hay 4 tab rời:** mỗi màn hình/bản ghi CRM kết hợp H/P/D/I theo feature và quyền.
2. **Không tự bịa "điểm HPDI" hoặc "% HPDI"** từ số màn hình/module.
3. **Đảm bảo nghiệm thu:** `TC-HPDI-01` (H/P/D/I chạy trên app CRM), `TC-HPDI-02` (AI-off không làm gãy H/P/D), `TC-HPDI-03` (AI không trộn nguồn giữa CRM và ERP).

---

## 2. Kiến trúc thông tin (IA) & Phân quyền theo vai trò

Điều hướng theo chuẩn: **Tenant → App CRM đã xuất bản → Trang được phép theo feature & role**.

| Trang (`page`) | Layout | Trọng tâm H-P-D-I | Feature yêu cầu |
| --- | --- | --- | --- |
| **Tổng quan** (`overview`, `menuOrder: 0`) | `hpdi_overview` | **H:** Việc của tôi (cơ hội đang mở cần xử lý). **P:** Pipeline theo bước & rào chắn chuyển giai đoạn. **D:** Chỉ số nguồn (cơ hội mở, khách hàng) có drill-down. **I:** Trợ lý ngữ cảnh CRM. | Hiển thị các khối tương ứng với feature có trong app & quyền của role. |
| **Cơ hội bán hàng** (`pipeline`, `menuOrder: 1`) | `two_columns` | **H/P:** Bảng/Pipeline cơ hội kèm giai đoạn hiện tại → bước kế, điều kiện chặn Poka-yoke khi `advance`, người phụ trách. **D:** Tạo mới & chi tiết cơ hội. | `crm.opportunities` |
| **Khách hàng & Liên hệ** (`customers`, `menuOrder: 2`) | `two_columns` | **D:** Danh sách & hồ sơ khách hàng, liên hệ (`contacts`), lịch sử cơ hội liên quan. **H:** Tạo khách hàng / thêm liên hệ. | `crm.customers` |

### Vai trò minh họa
- **`sales` (Nhân viên kinh doanh):** tạo & xem khách hàng (`customers.create`, `customers.read`), thêm liên hệ (`contacts.create_contact`, `contacts.read`), tạo & chuyển giai đoạn cơ hội (`opportunities.create`, `opportunities.read`, `opportunities.advance`).
- **`manager` (Quản lý kinh doanh):** xem toàn bộ pipeline được phân quyền, theo dõi cơ hội tồn đọng, kiểm tra lý do chuyển giai đoạn và chỉ số có nguồn.

---

## 3. Bộ Wireframe chuẩn CRM

### 3.1. Tổng quan CRM (AI-on & AI-off)

```text
┌ Tenant / App CRM: Khách hàng & Cơ hội / v1 / Vai trò: Sales ───────────────┐
│ Điều hướng: [Tổng quan] · Cơ hội · Khách hàng                              │
├─────────────────────────────────────┬──────────────────────────────────────┤
│ [H] VIỆC CỦA TÔI & TRÁCH NHIỆM      │ [P] PIPELINE & RÀO CHẮN POKAYOKE     │
│ Vai trò: Sales (Kinh doanh)         │ Luồng: Tiếp nhận → Thẩm định →       │
│ • 3 cơ hội mở đang phụ trách        │        Đề xuất → Thương lượng → Chốt │
│   [Mở danh sách cơ hội]             │ Rào chắn chuyển bước:                │
│ • Nhắc nhở: Bổ sung liên hệ chính   │ ✓ Phải có giá trị dự kiến > 0 trước  │
│   trước khi chuyển sang Đề xuất     │   khi chốt thắng (closed_won)        │
├─────────────────────────────────────┼──────────────────────────────────────┤
│ [D] CHỈ SỐ CÓ NGUỒN (SỰ THẬT)       │ [I] TRỢ LÝ NGỮ CẢNH CRM              │
│ • Cơ hội đang mở: 3                 │ • Trạng thái AI-on:                  │
│   Nguồn: opportunities | Cập nhật   │   "Cơ hội #OPP-09 đang ở bước Đề xuất│
│   [Xem 3 cơ hội nguồn →]            │   nhưng khách hàng chưa có liên hệ." │
│ • Khách hàng đang quản lý: 5        │ • Trạng thái AI-off / thiếu nguồn:   │
│   Nguồn: customers | Cập nhật       │   "Trợ lý tạm ngừng (AI-off). H/P/D  │
│   [Xem 5 khách hàng nguồn →]        │   vẫn hoạt động bình thường."        │
└─────────────────────────────────────┴──────────────────────────────────────┘
```

### 3.2. Danh sách theo vai trò (`sales` vs `manager`)
- **Vai trò `sales`:** thao tác nhanh tạo khách hàng, thêm liên hệ, tạo cơ hội, và nút `[Chuyển giai đoạn]` kèm kiểm tra Poka-yoke (hiển thị điều kiện còn thiếu nếu không đủ chuẩn chuyển bước).
- **Vai trò `manager`:** tập trung theo dõi pipeline theo giai đoạn, lọc theo cơ hội mở / đã chốt, xem lịch sử chuyển bước và người phụ trách.

### 3.3. Chi tiết bản ghi Cơ hội / Khách hàng (4 vùng H/P/D/I)

```text
< Quay lại  Cơ hội: Hợp đồng phần mềm Q3  [Giai đoạn: Đề xuất]  Quy trình: v1
Vai trò của tôi: Sales · Phạm vi: Quản lý & chuyển giai đoạn
├─────────────────────────────────────┬──────────────────────────────────────┤
│ [H] CON NGƯỜI & TRÁCH NHIỆM         │ [P] QUY TRÌNH & RÀO CHẮN             │
│ Người phụ trách: Trần Thị B (sales) │ (✓) Tiếp nhận → (✓) Thẩm định →      │
│ Khách hàng: Công ty ABC             │ (●) Đề xuất → ( ) Thương lượng →     │
│ Việc của tôi: Chuẩn bị chốt         │ ( ) Chốt thắng                       │
│                                     │ Điều kiện chuyển bước kế:            │
│                                     │ ✓ Giá trị dự kiến: 150.000.000 đ     │
│                                     │ ! Thiếu liên hệ chính (chặn Chốt)    │
│                                     │ [Chuyển giai đoạn] (kèm lý do)       │
├─────────────────────────────────────┼──────────────────────────────────────┤
│ [D] DỮ LIỆU & BẰNG CHỨNG            │ [I] TRỢ LÝ NGỮ CẢNH BẢN GHI          │
│ Giá trị dự kiến: 150.000.000 VND    │ Gợi ý theo đúng quyền & appId CRM:  │
│ Khách hàng & Liên hệ liên quan      │ "Cần thêm ít nhất 1 liên hệ cho      │
│ Lịch sử chuyển giai đoạn bất biến:  │ Công ty ABC trước khi chốt thắng."   │
│ • 09:00 sales: Tiếp nhận → Thẩm định│ [Xem căn cứ] [Hỏi tiếp ở Trợ lý]     │
│ • 10:30 sales: Thẩm định → Đề xuất  │ (Hoặc: "Chưa có nguồn AI được duyệt")│
└─────────────────────────────────────┴──────────────────────────────────────┘
```

### 3.4. Trạng thái lỗi & biên (`403`, `409`, `422`, rỗng, `AI-off`)
- **`403 Forbidden`:** thông báo không đủ quyền theo vai trò hiện tại; không trộn lẫn với trạng thái rỗng.
- **`409 Conflict` / `422 Unprocessable Entity`:** hiển thị chi tiết điều kiện Poka-yoke chưa đạt khi `advance` (ví dụ: thiếu giá trị dự kiến, thiếu liên hệ chính, hoặc đã ở giai đoạn cuối `closed_won` / `closed_lost`).
- **Rỗng:** hiển thị thông điệp rõ ràng kèm nút tạo mới nếu có quyền.
- **`AI-off` / lỗi nguồn AI:** khối `[I]` báo rõ lý do, không spinner treo; toàn bộ `[H]`, `[P]`, `[D]` hoạt động bình thường.

### 3.5. Responsive Mobile (`< 768px` / viewport `375px`)
- Xếp dọc 1 cột theo thứ tự **`[H]` → `[P]` → `[D]` → `[I]`**.
- Nút `[Chuyển giai đoạn]` ở `[P]` luôn hiển thị đầy đủ và dễ thao tác trên màn hình hẹp.

---

## 4. Hợp đồng dữ liệu & Kiểm thử nghiệm thu
- **Workflow metadata `[P]`:** API chi tiết và chuyển giai đoạn của `opportunities` trả về `{ currentStage, nextStages, blockedReasons, workflowVersion, history }`; trả mã `409` / `422` khi vi phạm rào chắn Poka-yoke.
- **API Chỉ số `[D]`:** Trả về `{ total, updatedAt, definition, filterQuery, items }` đã lọc theo quyền server-side.
- **AI Context `[I]`:** `RuntimeAiContextProvider` hỗ trợ `customers`, `contacts`, `opportunities` với mapping quyền `crm.customers.customers.read`, `crm.customers.contacts.read`, `crm.opportunities.opportunities.read` và keyword router tiếng Việt; cô lập hoàn toàn theo `tenant_id + application_id` (`TC-HPDI-03`).
