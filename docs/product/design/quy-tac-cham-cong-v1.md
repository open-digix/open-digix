# Quy tắc nghiệp vụ Chấm công v1

**Trạng thái:** quyết định nghiệp vụ cho #283, làm đầu vào thiết kế và kiểm thử
cho #284, #285; chưa phải mô tả chức năng đã triển khai. **Phiên bản:** v1
(09/12/2026). Áp dụng cho dữ liệu mới kể từ khi cấu hình này được bật; kỳ đã
xác nhận giữ nguyên snapshot/rule version, thay đổi sau đó phải tạo revision có
lý do. Không mặc định đây là quy định pháp luật hay chính sách của mọi tenant.
Mọi thay đổi quy tắc sau này cần phiên bản và ngày hiệu lực mới.

## 1. Ca trong ngày và đổi ca

- Một nhân viên **được có nhiều ca cùng `localStartDate`** nếu các khoảng UTC
  `[startsAt, endsAt)` không giao nhau; ca liền kề được phép. Phải kiểm xung
  đột trên toàn bộ khoảng thời gian, kể cả ca bắt đầu hôm trước và kết thúc
  hôm sau; không cho tạo hai ca trùng hoặc chồng giờ. Preview/apply và đường
  tạo ca cũ phải dùng cùng bất biến. Trạng thái `existing` theo ngày của C0
  không còn là lý do chặn nếu không có chồng giờ.
- **Đổi giờ/thay ca** là sửa lịch của *cùng một nhân viên*, không phải tự động
  chuyển ca sang người khác. Người có quyền sửa trong đúng phạm vi phải nhập
  lý do, xem preview tác động, dùng `expectedVersion`; lưu lịch sử append-only.
  Ca có punch, đơn liên quan hoặc kỳ đã xác nhận thì không sửa trực tiếp:
  xử lý bằng đơn điều chỉnh/revision theo quyền.
- **Hoán đổi giữa hai nhân viên** là nghiệp vụ/đơn riêng, không gộp vào endpoint
  đổi giờ: cần đồng ý của cả hai nhân viên và người duyệt lịch của từng phạm vi
  (một người có thể quản lý cả hai), kiểm quyền/hiệu lực và xung đột của cả
  hai trước khi áp dụng nguyên tử; cấm tự duyệt. Chưa có đủ workflow thì chặn,
  không giả làm hai lần sửa ca độc lập.

## 2. Lịch nghỉ/lễ và phân ca

- Nguồn chuẩn là **lịch nghỉ/lễ do người có quyền cấu hình trong DigiX**, có
  phiên bản, ngày hiệu lực, múi giờ, tenant và phạm vi đơn vị. Không tự sinh
  ngày lễ theo luật hoặc suy ra lịch nghỉ từ thứ trong tuần. Ngày nghỉ của
  đơn vị ghi đè lịch tenant cho chính đơn vị đó; nếu không có lịch đơn vị thì
  kế thừa lịch tenant. Khi chưa có lịch có hiệu lực, không được tuyên bố một
  ngày là lễ/nghỉ theo mặc định.
- Ngày loại trừ thủ công trong đợt phân lịch luôn loại ngày đó. Ngày được lịch
  đánh dấu nghỉ/lễ **không tự sinh ca**; muốn phân ca phải chọn ngoại lệ làm
  ngày nghỉ/lễ một cách tường minh, có quyền và lý do, và thấy cảnh báo khi
  preview. Ca này mang provenance của lịch/ngoại lệ; không tự động được tính
  là làm thêm, hệ số lương hoặc công nghỉ lễ.
- Preview và apply phải ghim đúng phiên bản/ngày hiệu lực lịch; lịch đổi giữa
  hai bước thì `409` và yêu cầu preview lại. Lịch thay đổi không tự sửa ca hay
  snapshot kỳ đã ghi.

## 3. Ca qua đêm, qua tháng và chốt kỳ

- **Toàn bộ ca thuộc kỳ chứa `localStartDate`** theo múi giờ của ca; không
  chia một ca/bút toán công thành hai kỳ ở nửa đêm. Ví dụ ca 22:00 31/12 →
  06:00 01/01 thuộc kỳ tháng 12; query lịch tháng 01 không trả lại ca này.
- Đối soát phải lấy đủ sự kiện/đơn liên quan tới hết `endsAt` (khoảng ca
  `[startsAt, endsAt)`) ngay cả khi vượt ranh giới tháng; không gán nhầm sự
  kiện kỳ sau chỉ vì nó nằm trong cửa sổ truy vấn mở rộng. Review và confirm
  dùng cùng tập ca/nguồn, cùng rule version và cùng điều kiện kiểm đủ nguồn.
- Chỉ cho xác nhận khi ca đã kết thúc, đã qua thời hạn nhận nguồn/cutoff cấu
  hình, các ngoại lệ bắt buộc đã được xử lý và snapshot có đủ nguồn. Nếu
  cutoff hoặc nguồn chưa đủ thì chặn với lý do rõ ràng; nguồn đến muộn sau
  xác nhận phải tạo revision/reconciliation, không sửa snapshot cũ. Sửa chặn
  `ASSIGNMENT_CROSSES_PERIOD` chỉ cho ca hợp lệ theo quy tắc trên, không bỏ
  các kiểm tra ca >24 giờ, thiếu nguồn hoặc ca lịch sử không định danh được.

## 4. Nghỉ giữa ca, đi muộn và làm thêm

- Nghỉ giữa ca là **khoảng cố định theo snapshot ca**, không yêu cầu punch
  ra/vào nghỉ ở v1. Với ca có snapshot nghỉ hợp lệ và chính sách nghỉ được
  bật, chỉ trừ phần nghỉ nằm trong phần công được công nhận; không xóa/sửa
  punch và không trừ ngầm vào **phút quan sát**. Ca không có snapshot nghỉ
  thì không được suy diễn phút nghỉ. Nghỉ ở ca qua đêm chưa được C0 hỗ trợ:
  không tự suy diễn hoặc trừ phút cho đến khi contract hỗ trợ.
- Ân hạn đi muộn mặc định **0 phút**; tenant có thể cấu hình số phút không âm
  bằng rule version/ngày hiệu lực. Trong ân hạn thì không gắn cờ đi muộn,
  nhưng không tự cộng bù phút không làm việc. Thiếu punch hoặc nguồn chưa
  đồng bộ là ngoại lệ cần xử lý, không tự kết luận vắng/0 công.
- Không tự tính/công nhận giờ làm thêm chỉ từ punch ngoài giờ hoặc ca ngày
  nghỉ. Phải có đơn làm thêm đã duyệt và chứng cứ thực tế phù hợp; công được
  nhận không vượt phần giao giữa thời gian được duyệt và thời gian chứng minh
  được, không tính trùng ca thường/nghỉ. Hệ số trả lương và chính sách trả
  công ngày lễ là đầu vào Payroll riêng, không suy diễn ở Chấm công.

## 5. Bút toán cho đơn điều chỉnh đã duyệt

- Ghi **append-only** theo `employeeRef`, `dailyShiftId`/ngày nghiệp vụ,
  `requestId`, loại, giá trị trước/sau hoặc delta, lý do, người duyệt,
  `ruleVersion`, thời điểm và liên kết sự kiện gốc. Giữ punch gốc bất biến,
  không tạo punch giả; xử lý lại cùng một đơn không sinh đôi bút toán.
- Các loại v1: `check_in_override` (giờ vào dùng để đối soát),
  `check_out_override` (giờ ra dùng để đối soát), và
  `credited_minutes_delta` (cộng/trừ phút công được công nhận có giải trình).
  Override thay giá trị **hiệu dụng**, không sửa sự kiện gốc; delta chỉ áp
  dụng một lần sau khi tính theo giờ hiệu dụng, không được dùng để nhân đôi
  cùng một điều chỉnh. Đơn không nêu được ca/ngày hoặc chưa đủ chứng cứ thì
  giữ ngoại lệ, không tự kết chuyển.
- Nghỉ phép và làm thêm là bút toán/nguồn theo **loại đơn riêng**, không được
  biến thành `credited_minutes_delta` của đơn correction để lách phê duyệt.
  Đơn bị từ chối không sinh bút toán; hủy/đảo quyết định đã ghi phải có bút
  toán đảo tham chiếu bản gốc và revision kỳ nếu đã xác nhận.

**Ranh giới triển khai:** quyết định này không tự mở các endpoint chưa có.
Hành vi C0 tiếp tục chặn những luồng chưa triển khai; #284 kiểm chứng DB và
quy tắc kỳ, #285 triển khai lịch nghỉ/lễ và sửa/phân theo phạm vi; nghiệp vụ
hoán đổi, chính sách tính công và bút toán correction cần test và contract
riêng trước khi bật cho người dùng.
