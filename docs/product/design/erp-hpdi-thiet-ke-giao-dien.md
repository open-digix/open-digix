# ERP (Vật tư, Mua hàng & Tồn kho) → H-P-D-I — Đặc tả thiết kế giao diện

**Trạng thái:** đặc tả thiết kế UI/UX chuẩn HPDI làm cơ sở triển khai & nghiệm thu (`TC-HPDI-01..03`).  
**Phạm vi feature trong catalog:** `erp.materials` (`materials`), `erp.purchase_requests` (`requests`), `erp.inventory` (`receipts`, `stock`).  
**Khung tham chiếu:** [SRS DigiX Lab v2.5](../requirements/SRS%20DigiX%20Lab%20-%20%C4%90%E1%BA%B7c%20t%E1%BA%A3%20y%C3%AAu%20c%E1%BA%A7u%20ph%E1%BA%A7n%20m%E1%BB%81m.md), [UI/UX v2.5](DigiX%20Lab%20-%20UI%20UX%20v2.5.md), [Employees H-P-D-I](employees-hpdi-thiet-ke-giao-dien.md).  
**Cơ sở mô hình HPDI:** `~/vault/01 - Notes/DX-OS 2 - Chương 2 - Mô hình HPDI và Phương pháp đánh giá năng lực số (DTI).md` (§2.1–2.3).

---

## 1. Định hướng chuyển hóa HPDI cho ERP

Chuyển đổi các màn hình ERP từ danh sách khối CRUD rời rạc (`purchase_form`, `purchase_tasks`, `stock_table`) sang không gian làm việc xoay quanh **4 câu hỏi H / P / D / I** xuyên suốt mọi màn hình và bản ghi:

| Không gian | Bản chất DX-OS | Câu hỏi trên giao diện ERP | Biểu hiện cụ thể trên `erp.*` |
| --- | --- | --- | --- |
| **H · Con người** | Human-in-the-loop (Hằng số `[H]`) | Tôi là ai (vai trò), được làm gì, việc nào đang chờ tôi, ai đang phụ trách bản ghi này? | Vai trò hiện hành (`buyer`, `approver`, `warehouse`), hộp việc của tôi (yêu cầu chờ tôi duyệt / đơn đã duyệt chờ nhập kho), người tạo & người xử lý hiện tại. |
| **P · Quy trình** | Nhả khớp & Poka-yoke | Bản ghi đang ở bước nào, bước kế tiếp là gì, điều kiện/rào chắn trước khi gửi/duyệt/nhập kho là gì, phiên bản quy trình nào? | Tiến trình `draft → pending → approved → received` (hoặc `rejected`), stepper trực quan, rào chắn Poka-yoke (thiếu vật tư/số lượng > 0/chưa đủ điều kiện thì chặn submit; chặn tự duyệt nếu quy trình cấm; `idempotency-key` khi retry), phiên bản quy trình (`workflowVersion`). |
| **D · Dữ liệu** | Sự thật dẫn dắt | Chỉ số/bảng này lấy từ nguồn nào, cập nhật lúc nào, nhấn vào có drill-down về đúng bản ghi được phép xem không? | Chỉ số có định nghĩa, nguồn (`requests`, `stock`, `receipts`), `updatedAt`, tổng số chính xác từ server (không đếm thô `limit: 100` ở client), nút drill-down mở danh sách nguồn đã lọc sẵn theo quyền; truy vết lineage phiếu nhập ↔ yêu cầu mua ↔ vật tư. |
| **I · Trí tuệ** | Hỗ trợ theo ngữ cảnh | Có gợi ý/cảnh báo nào có căn cứ trong đúng quyền của tôi không? Nếu AI tắt/thiếu nguồn thì lý do là gì? | `ContextAssistantCard` nhúng ngay tại Tổng quan và Chi tiết bản ghi, truy vấn đúng `tenantId + appId + role` (`materials`, `inventory`, `purchase_requests`, `receipts`); hiển thị dẫn nguồn hoặc trạng thái AI-off / thiếu nguồn rõ ràng mà H/P/D vẫn chạy 100% (`TC-HPDI-02`, `TC-HPDI-03`). |

### Nguyên tắc ràng buộc
1. **Không chia 4 app hay 4 tab rời:** Tổng quan và Chi tiết bản ghi cùng xoay quanh H/P/D/I tùy theo feature và quyền được cấp.
2. **Không tự bịa "điểm HPDI" hoặc "% HPDI"** từ số màn hình/module (tài liệu vault §2.4 chưa công bố công thức quy đổi).
3. **Đảm bảo nghiệm thu:** `TC-HPDI-01` (H/P/D/I chạy trên app ERP), `TC-HPDI-02` (AI-off không làm gãy H/P/D), `TC-HPDI-03` (AI không trộn nguồn từ app CRM hoặc app khác).

---

## 2. Kiến trúc thông tin (IA) & Phân quyền theo vai trò

Điều hướng theo chuẩn: **Tenant → App ERP đã xuất bản → Trang được phép theo feature & role**.

| Trang (`page`) | Layout | Trọng tâm H-P-D-I | Feature yêu cầu |
| --- | --- | --- | --- |
| **Tổng quan** (`overview`, `menuOrder: 0`) | `hpdi_overview` | **H:** Hộp việc của tôi (chờ duyệt / chờ nhập kho). **P:** Tiến trình mua sắm & rào chắn. **D:** Chỉ số có nguồn & drill-down (yêu cầu chờ xử lý, tồn kho). **I:** Trợ lý ngữ cảnh ERP. | Hiển thị các khối tương ứng với feature có trong app & quyền của role. |
| **Yêu cầu mua hàng** (`purchase`, `menuOrder: 1`) | `two_columns` | **H/P:** Tạo yêu cầu, hộp việc duyệt, bảng yêu cầu kèm bước hiện tại → bước kế & rào chắn Poka-yoke. **D:** Danh mục vật tư tham chiếu & lịch sử. | `erp.purchase_requests` (+ `erp.materials` nếu bật). |
| **Vật tư & Tồn kho** (`stock`, `menuOrder: 2`) | `two_columns` | **D:** Danh mục vật tư, tồn kho hiện tại, phiếu nhập kho có truy vết nguồn (`purchaseRequestId`). **P:** Thao tác nhập kho (`receive`) gắn điều kiện yêu cầu đã duyệt. | `erp.inventory` / `erp.materials`. |

### Vai trò minh họa & ma trận thao tác (kiểm soát ở cả UI và Server)
- **`buyer` (Người đề xuất mua):** xem vật tư (`materials.read`), tạo & gửi yêu cầu mua (`requests.create`, `requests.read`, `requests.submit`); **không** thấy nút duyệt/từ chối và **không** được tự duyệt yêu cầu của chính mình nếu quy trình cấm.
- **`approver` (Người phê duyệt):** xem hộp việc yêu cầu `pending`, xem chi tiết & bằng chứng, duyệt hoặc từ chối kèm lý do (`requests.approve`, `requests.reject`).
- **`warehouse` (Thủ kho):** xem vật tư & tồn kho (`materials.read`, `stock.read`), ghi nhận phiếu nhập kho (`receipts.receive`, `receipts.read`) từ các yêu cầu đã duyệt.
- **`publisher` (Quản trị/Xuất bản):** cập nhật ghi chú vật tư (`materials.update_note`), quản lý chia sẻ (`share.manage`).

---

## 3. Bộ Wireframe chuẩn ERP

### 3.1. Tổng quan ERP (AI-on & AI-off)

```text
┌ Tenant / App ERP: Vật tư & Mua hàng / v1 / Vai trò: Approver ──────────────┐
│ Điều hướng: [Tổng quan] · Yêu cầu mua · Vật tư & Tồn kho                   │
├─────────────────────────────────────┬──────────────────────────────────────┤
│ [H] VIỆC CỦA TÔI & TRÁCH NHIỆM      │ [P] TIẾN TRÌNH & RÀO CHẮN POKAYOKE   │
│ Vai trò: Approver (Phê duyệt)       │ Luồng: Nháp → Chờ duyệt → Đã duyệt   │
│ • 2 yêu cầu mua chờ tôi duyệt       │        → Nhập kho (v1)               │
│   [Mở danh sách chờ duyệt]          │ Rào chắn đang áp dụng:               │
│ • Trách nhiệm: Duyệt/từ chối đúng   │ ✓ Bắt buộc vật tư & số lượng > 0     │
│   hạn, không tự duyệt đơn tự tạo    │ ✓ Chặn tự duyệt đơn của chính mình   │
├─────────────────────────────────────┼──────────────────────────────────────┤
│ [D] CHỈ SỐ CÓ NGUỒN (SỰ THẬT)       │ [I] TRỢ LÝ NGỮ CẢNH ERP              │
│ • Yêu cầu chờ duyệt: 2              │ • Trạng thái AI-on:                  │
│   Nguồn: requests | Cập nhật: vừa   │   "Có 2 yêu cầu chờ duyệt; vật tư    │
│   [Xem 2 bản ghi nguồn →]           │   SKU-01 tồn kho thấp." [Xem căn cứ] │
│ • Mặt hàng tồn kho: 14              │ • Trạng thái AI-off / thiếu nguồn:   │
│   Nguồn: stock | Cập nhật: vừa      │   "Trợ lý tạm ngừng (AI-off). H/P/D  │
│   [Xem tồn kho nguồn →]             │   vẫn hoạt động bình thường."        │
└─────────────────────────────────────┴──────────────────────────────────────┘
```

### 3.2. Danh sách theo vai trò (`buyer` vs `approver` vs `warehouse`)

- **Vai trò `buyer`:** hiện form tạo yêu cầu mua (kiểm tra Poka-yoke trước khi submit: phải chọn vật tư hợp lệ, `quantity > 0`), bảng yêu cầu của tôi kèm cột **Bước hiện tại → Bước kế** và **Người phụ trách**, nút `[Gửi duyệt]` chỉ bật khi ở trạng thái `draft`.
- **Vai trò `approver`:** ưu tiên hộp việc "Chờ tôi duyệt" ở đầu trang, nút `[Duyệt]` / `[Từ chối]` kèm kiểm tra quyền & chống tự duyệt (`409` nếu vi phạm).
- **Vai trò `warehouse`:** hiện bảng tồn kho (`stock`), phiếu nhập (`receipts`) có mã yêu cầu mua gốc (`purchaseRequestId`), và tác vụ `[Nhập kho]` kèm kiểm tra số lượng hợp lệ.

### 3.3. Chi tiết bản ghi Yêu cầu mua / Vật tư / Phiếu nhập (4 vùng H/P/D/I)

```text
< Quay lại  Yêu cầu mua #PR-1024  [Trạng thái: Chờ duyệt]  Quy trình: v1
Vai trò của tôi: Approver · Phạm vi: Phê duyệt yêu cầu mua
├─────────────────────────────────────┬──────────────────────────────────────┤
│ [H] CON NGƯỜI & TRÁCH NHIỆM         │ [P] QUY TRÌNH & RÀO CHẮN             │
│ Người tạo: Nguyễn Văn A (buyer)     │ (✓) Nháp → (●) Chờ duyệt → ( ) Đã    │
│ Người phụ trách: Approver           │ duyệt → ( ) Nhập kho                 │
│ Việc của tôi: Cần quyết định duyệt  │ Điều kiện bước kế:                   │
│                                     │ ✓ Đủ vật tư & số lượng (10 Cái)      │
│                                     │ ✓ Người duyệt khác người tạo         │
│                                     │ [Phê duyệt] [Từ chối]                │
├─────────────────────────────────────┼──────────────────────────────────────┤
│ [D] DỮ LIỆU & BẰNG CHỨNG            │ [I] TRỢ LÝ NGỮ CẢNH BẢN GHI          │
│ Vật tư: SKU-01 · Bơm nước công nghiệp│ Gợi ý theo đúng quyền & appId ERP:  │
│ Số lượng: 10 · Ghi chú: ...         │ "Đơn #PR-1024 hợp lệ về tồn kho..."  │
│ Liên kết nguồn: Phiếu nhập liên quan│ [Hỏi tiếp ở Trợ lý]                  │
│ Lịch sử bất biến (Audit):           │ (Hoặc: "Chưa có nguồn AI được duyệt")│
│ • 08:10 buyer: Tạo nháp             │                                      │
│ • 08:15 buyer: Gửi duyệt            │                                      │
└─────────────────────────────────────┴──────────────────────────────────────┘
```

### 3.4. Trạng thái lỗi & biên (`403`, `409`, `422`, rỗng, `AI-off`)
- **`403 Forbidden`:** Hiển thị rõ "Bạn không có quyền thực hiện thao tác/xem dữ liệu này theo vai trò hiện tại", không hiển thị nhầm thành "Không có dữ liệu".
- **`409 Conflict` / `422 Unprocessable Entity`:** Hiển thị lý do rào chắn Poka-yoke từ server (ví dụ: không thể tự duyệt, trạng thái hiện tại không cho phép chuyển bước, thiếu trường bắt buộc).
- **Rỗng:** Hiển thị trạng thái rỗng kèm hướng dẫn thao tác tiếp theo nếu có quyền tạo.
- **`AI-off` / lỗi nguồn AI:** Khối `[I]` báo rõ lý do ("Trợ lý tạm ngừng" / "Chưa có nguồn AI được duyệt"), không spinner vô hạn; toàn bộ thao tác `[H]`, `[P]`, `[D]` hoạt động bình thường.

### 3.5. Responsive Mobile (`< 768px` / viewport `375px`)
- Xếp dọc 1 cột theo thứ tự: **`[H]` → `[P]` → `[D]` → `[I]`**.
- Các nút hành động `[P]` (`Gửi duyệt`, `Duyệt`, `Từ chối`, `Nhập kho`) luôn hiển thị đầy đủ, không bị ẩn trong menu tràn hoặc cắt ngang.

---

## 4. Hợp đồng dữ liệu & Kiểm thử nghiệm thu
- **API Chỉ số `[D]`:** Endpoint/metadata tổng hợp trả về `{ total, updatedAt, definition, filterQuery, items }` đã lọc theo quyền server-side; nút drill-down điều hướng tới bảng nguồn kèm `filterQuery`.
- **AI Context `[I]`:** `RuntimeAiContextProvider` lọc theo `tenant_id`, `application_id`, và `permissions` (`erp.materials.materials.read`, `erp.inventory.stock.read`, `erp.purchase_requests.requests.read`, `erp.inventory.receipts.read`).
- **Nghiệm thu:** Đạt `TC-HPDI-01`, `TC-HPDI-02`, `TC-HPDI-03` trên cả desktop `1280px` và mobile `375px`.
