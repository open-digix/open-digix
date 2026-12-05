# Rà soát AI trên giao diện

## Trạng thái hiện tại

Luồng chính đã chạy qua API thật:

`UI → API → kiểm quyền → nguồn/index → provider → câu trả lời + citation`

Khi nguồn không có bằng chứng phù hợp, UI hiển thị `no_evidence` thay vì để AI suy diễn.

## Những phần đã hoàn thiện

### Hỏi đáp và phân quyền

- UI gọi `POST /v1/apps/:appId/ai/ask`, không dùng response mock.
- Backend kiểm tra tenant, application, version, membership, role và permission hiện hành.
- Với nguồn tài liệu/file, chỉ nguồn được chọn, còn hiệu lực và đã được index mới được đưa vào prompt. Dữ liệu nghiệp vụ động là luồng riêng, không phải chunk index.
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
- Khi feature đã được bật trong published config và quyền đọc tương ứng tồn tại, AI có thể đọc dữ liệu động theo tenant/app/version và trả citation. Luồng này là snapshot giới hạn qua adapter, không tự khám phá bảng và không yêu cầu index tĩnh.
- Nếu adapter chưa hỗ trợ resource hoặc người dùng không có quyền đọc, hệ thống trả `no_evidence`/từ chối an toàn; không mở quyền đọc trực tiếp database.
- Thay đổi cấu hình app, role, permission hoặc workflow phải publish/index lại theo version mới trước khi AI dùng làm nguồn.

## Giới hạn còn lại

- Nguồn nghiệp vụ động không có nghĩa là AI tự đọc mọi bảng. Mỗi resource phải có adapter, policy và test riêng.
- Chat chưa cho quản trị viên upload file trực tiếp trong trang Trợ lý; file/source lifecycle vẫn quản lý ở Builder/API.
- Citation hiện mở metadata và preview chunk được phép xem, không trả toàn bộ file gốc nếu API không cấp quyền.
- Provider thật, model, quota, egress và điều khoản dữ liệu phải được phê duyệt riêng trước khi bật cho dữ liệu tenant thật.
- Câu hỏi và evidence gửi tới provider bên thứ ba phải nằm trong chính sách egress/retention đã phê duyệt; không đưa secret, token hoặc prompt audit nhạy cảm vào evidence.
- Dữ liệu vật tư, tồn kho, yêu cầu mua hàng và phiếu nhập hiện còn gắn với `application_version_id`. Tạo version mới chỉ sao chép cấu hình Builder, chưa kế thừa dữ liệu nghiệp vụ; AI runtime vì vậy chỉ đọc bản ghi của version đang publish. Đây là giới hạn dữ liệu cần xử lý riêng, không phải lỗi permission của UI.

## Cấu hình chạy AI bằng Docker

AI thật hiện là cấu hình tùy chọn. File `compose.yaml` mặc định không truyền các biến `AI_*` vào API, vì vậy lệnh chạy cơ bản có thể khởi động hệ thống với AI ở trạng thái tắt. Muốn bật Cloudflare AI phải dùng thêm `compose.ai.yaml`.

Khuyến nghị lưu API key trong một file secret local nằm ngoài repository. Trong `.env` chỉ cấu hình đường dẫn tới file:

```env
AI_ENABLED=true
AI_PROVIDER=cloudflare
AI_PROVIDER_APPROVED=true
AI_CLOUDFLARE_ACCOUNT_ID=<cloudflare-account-id>
AI_EMBEDDING_MODEL=@cf/baai/bge-m3
AI_INFERENCE_MODEL=@cf/aisingapore/gemma-sea-lion-v4-27b-it
AI_EMBEDDING_DIMENSIONS=1024
AI_API_KEY_FILE_HOST=D:/duong-dan-local/cloudflare-ai.key
```

Chạy đầy đủ stack bằng một dòng PowerShell:

```powershell
docker compose -f compose.yaml -f compose.ai.yaml -f compose.ai-secret.yaml --profile ai-worker up -d --build --wait
```

`compose.ai-secret.yaml` ánh xạ `AI_API_KEY_FILE_HOST` vào `/run/secrets/ai_api_key` cho API và `ai-index-worker`. Không đặt đồng thời `AI_API_KEY` và `AI_API_KEY_FILE`; không commit API key hoặc đường dẫn secret cá nhân vào Git.

Web server gửi request tới APISIX Gateway (`gateway:9080` trong Compose hoặc `localhost:3001` khi chạy host). Cấu hình trỏ `API_INTERNAL_URL` vào API trực tiếp (ví dụ `api:3000`) bị từ chối để giữ ranh giới Gateway của Tầng 1.

Nếu thiếu key hoặc thiếu một trường bắt buộc, API sẽ dừng ngay với lỗi `AI requires approved provider, credentials, models and dimensions`. Web phụ thuộc điều kiện `api` healthy nên sẽ báo lỗi dependency theo, dù bản thân image web build thành công. Kiểm tra bằng:

```powershell
docker compose ps
docker compose logs --tail=100 api web
```

Khi không có credential Cloudflare, dùng `.env.example` với `AI_ENABLED=false` để chạy phần còn lại của hệ thống; lúc đó không kỳ vọng hỏi đáp AI thật. Môi trường team muốn mọi người dùng AI cần cấp credential dev qua secret manager hoặc file local riêng cho từng máy.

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
