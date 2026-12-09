# Người 1 — API lịch ca theo ngày

**Bắt đầu từ:** `andev/attendance-daily-api` (`d1321ed5`). **Không làm lại trang Mẫu ca** và không sửa UI của Người 2. Xem [kế hoạch tổng](ke-hoach-remake-cham-cong.md) và [hợp đồng UI lịch ca](ke-hoach-cham-cong-02-ui-lich-ca.md). Người 3 dùng `DailyShift` do gói này cung cấp để đối soát.

## Đã có — giữ, không làm lại

- Bảng mẫu ca với tên, giờ vào/ra, giờ nghỉ tùy chọn **chỉ cho ca trong ngày**, múi giờ Việt Nam; endpoint tạo/đọc mẫu.
- `scheduleOccurrences()` sinh từng ca từ một mẫu, một nhân viên, các thứ và ngày loại trừ thủ công (tối đa 62 ngày), ca qua đêm thuộc ngày bắt đầu.
- `POST /templates/:templateId/schedule` tạo shift + assignment trong giao dịch; kiểm xung đột, hiệu lực nguồn Employee; chặn ca >24 giờ khi tạo/gán/review. Unit/service tests đã chạy 18/18; **chưa có E2E phân lịch với DB/Gateway thật**.

## Chốt contract C0 trước khi code tiếp

Chốt với Người 2/3 và người sở hữu Mẫu ca:

```text
DailyShift = {
  id, employeeRef, localStartDate, startsAt, endsAt, timeZone,
  templateId?, templateVersion?, batchId?, breakSnapshot?,
  status, lockVersion, ruleVersion?
}
```

`localStartDate` theo timezone của ca; instant lưu UTC; ca qua nửa đêm chỉ có **một** ID/assignment. Query tháng theo ngày bắt đầu phải vẫn lấy đủ sự kiện giờ ra sau ranh giới để Người 3 đối soát. Chính sách nhiều ca/ngày, nghỉ/lễ, ca đã có sự kiện/đơn/snapshot và ca qua kỳ **cần quyết định nghiệp vụ**; khi chưa có quyết định, không tự cho ghi đè ca có nguồn hoặc kỳ chốt. `breakSnapshot` là giờ nghỉ tham chiếu, **chưa** khấu trừ khỏi phút công.

## Phần còn làm — theo thứ tự

1. **Dữ liệu/provenance:** migration bổ sung `schedule_batch` (mẫu/phiên bản, đối tượng, ngày/thứ/ngoại lệ, lịch nghỉ nếu có, actor, idempotency, createdAt), `batchId` và snapshot thông số trên ca theo ngày; `localStartDate`, `lockVersion`, history thay/hủy. Không sửa migration đã chạy hoặc coi tên/giờ mẫu hiện tại có version khi chưa có.
2. **Preview từ server, không ghi:** đề xuất `POST /schedules/preview` trả ngày được chọn, ngày loại, số/danh sách ca sẽ tạo, ca đã có, trùng giờ, hồ sơ chưa hiệu lực hoặc ngoài quyền, lý do; pin phiên bản nguồn/mẫu/lịch. Preview tính trên client ở nhánh UI **không đủ** vì không biết những điều này.
3. **Apply có bảo đảm:** đề xuất `POST /schedules` nhận token/phiên bản preview và idempotency key; kiểm lại trong giao dịch, trả 409 khi stale, không tạo nửa đợt khi có xung đột; retry cùng payload không sinh đôi. Mở rộng nhiều nhân viên/nhóm theo hiệu lực/ngày, không dùng danh sách HR trên client làm bằng chứng quyền. Giữ endpoint một người hiện tại cho tương thích hoặc công bố kế hoạch chuyển đổi.
4. **Đọc lịch:** `GET /schedule?fromDate&toDate&teamId&cursor`, `GET /schedule/me`, `GET /schedule/:dailyShiftId` (tên route cuối chốt ở C0), trả phân trang và lọc bản ghi trên server; đủ trạng thái ngày trống/xung đột khi hợp đồng xác định; không cắt 1.000 ca rồi coi là đầy đủ.
5. **Sửa/hủy một ngày:** kiểm `expectedVersion`/reason/quyền và chồng ca; history append-only, không đổi mẫu hay ca khác trong đợt; khi đã có nguồn hoặc snapshot đi theo quy trình điều chỉnh đã chốt, không sửa/xóa âm thầm.

## Ranh giới và bàn giao

- Sở hữu module scheduling, migration mới, API contract, unit/integration tests. `attendance.controller.ts`, `attendance.service.ts`, `attendance.repository.ts`, migration registry và catalog là **điểm nối dùng chung**: thống nhất phạm vi patch trước khi ghép, không ghi đè thay đổi Người 3 hoặc trang Mẫu ca.
- Bàn giao contract JSON/fixture cho Người 2 (preview/list/detail/change, lỗi 403/409/422) và Người 3 (ca theo ID, theo kỳ, lịch sử/status, nguồn đầy đủ). Hành vi đổi ca sau duyệt thuộc luồng đơn của Người 3, chỉ gọi API lịch có kiểm quyền.
- Không implement lưới UI, punch, đơn, bảng công hay báo cáo.

## Nghiệm thu

Unit: lịch thứ/ngày loại, 29/02, ca qua đêm/cuối tháng, trùng/giáp ca, giờ nghỉ tham chiếu. API + PostgreSQL: preview không ghi, apply atomic/idempotent, nhân viên đổi hiệu lực, thu hồi quyền, stale 409, tenant/app khác, giới hạn/phân trang, sửa ngày có history, kỳ chốt. UI Người 2 phải dùng kết quả preview server trước khi gọi apply; test end-to-end chung ở bước I của kế hoạch tổng.
