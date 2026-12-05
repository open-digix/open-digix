# Rà soát AI trên giao diện

## Trạng thái hiện tại

Luồng chính đã chạy qua API thật:

`UI → API → kiểm quyền → nguồn/index → provider → câu trả lời + citation`

Khi nguồn không có bằng chứng phù hợp, UI hiển thị `no_evidence` thay vì để AI suy diễn.

## Những phần đã hoàn thiện

### Hỏi đáp và phân quyền

- UI gọi `POST /v1/apps/:appId/ai/ask`, không dùng response mock.
- Backend kiểm tra tenant, application, version, membership, role và permission hiện hành.
- Chỉ nguồn được chọn, còn hiệu lực và đã được index mới được đưa vào prompt.
- Quyền được kiểm tra lại trước khi trả câu trả lời; revoke trong lúc inference không được trả answer/citation cũ.
- Citation hiển thị tên nguồn, loại nguồn, phiên bản và mã chunk; có thể mở chi tiết chunk khi nguồn cho phép.

### Nguồn và chunk

- Builder đồng bộ danh sách nguồn từ API, gồm nguồn cấu hình published và file đã được cấp quyền.
- UI hiển thị trạng thái: chờ xử lý, đang lập chỉ mục, đã lập chỉ mục, lỗi hoặc đã thu hồi.
- Có màn chi tiết nguồn, số đoạn đã lập chỉ mục và nội dung preview từng chunk.
- Thu hồi nguồn, grant hoặc share vẫn do backend quyết định; UI không tự suy ra quyền từ JWT.
- Việc thêm/chọn nguồn hiện thực hiện tại Builder → Trợ lý AI. Trang chat chỉ đọc danh sách nguồn đã cấu hình.

### Lịch sử hội thoại

- UI tạo, tải danh sách và mở lại cuộc trò chuyện qua API backend.
- Khi tải lại trang hoặc đổi app, lịch sử được tải lại theo `applicationId` và membership hiện tại.
- Nội dung chat được lưu theo cuộc trò chuyện; audit `ai.ask` vẫn tách riêng và không ghi prompt, answer, token hay chunk nhạy cảm.
- Có trạng thái đang tải, rỗng, lỗi và nút thử lại.

### Dữ liệu nghiệp vụ động

- Backend đã có nguồn `runtime_data`/adapter cho các intent nghiệp vụ được hỗ trợ.
- Khi adapter và quyền đọc tương ứng tồn tại, AI có thể đọc dữ liệu động theo tenant/app/version và trả citation.
- Nếu adapter chưa hỗ trợ resource hoặc người dùng không có quyền đọc, hệ thống trả `no_evidence`/từ chối an toàn; không mở quyền đọc trực tiếp database.
- Thay đổi cấu hình app, role, permission hoặc workflow phải publish/index lại theo version mới trước khi AI dùng làm nguồn.

## Giới hạn còn lại

- Nguồn nghiệp vụ động không có nghĩa là AI tự đọc mọi bảng. Mỗi resource phải có adapter, policy và test riêng.
- Chat chưa cho quản trị viên upload file trực tiếp trong trang Trợ lý; file/source lifecycle vẫn quản lý ở Builder/API.
- Citation hiện mở metadata và preview chunk được phép xem, không trả toàn bộ file gốc nếu API không cấp quyền.
- Provider thật, model, quota, egress và điều khoản dữ liệu phải được phê duyệt riêng trước khi bật cho dữ liệu tenant thật.

## Kiểm thử UI cần giữ

- Gọi ask thật và hiển thị answer/citation.
- `no_evidence` khi hỏi ngoài nguồn.
- Hiển thị danh sách nguồn và trạng thái index.
- Mở chi tiết nguồn/chunk từ danh sách hoặc citation.
- Tải lại danh sách lịch sử và mở lại một conversation.
- Hiển thị lỗi nguồn/lịch sử và cho phép thử lại.
- Không lộ permission ID kỹ thuật khi có nhãn tiếng Việt tương ứng.

## Kết luận

Các thiếu sót UI chính trong bản review trước đã được xử lý ở nguồn/chunk, trạng thái index, citation, lịch sử API, trạng thái lỗi và nhãn tiếng Việt. Phần chưa phải lỗi UI là phạm vi nguồn động: muốn hỏi tồn kho, yêu cầu mua hoặc phiếu nhập phải có adapter backend và quyền đọc tương ứng cho từng resource.
