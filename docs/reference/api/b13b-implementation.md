# B13b — triển khai owner-app (chưa nghiệm thu chia sẻ)

`POST /v1/apps/{appId}/ai/ask` dùng tenant và membership từ context xác thực,
không nhận scope từ body. Kiểm `ai.ask` bằng quyền hiện hành trước khi tra index;
AI tắt trả `unavailable/disabled`. Chỉ tìm chunk của phiên bản published mới
nhất theo tenant/app/version; hợp nhất FTS và vector, sau đó kiểm lại snapshot
source/role và quyền đọc từng file (requester-only qua `StoredFileRepository`)
hoặc published config (`app.draft.read`) trước prompt. Không còn chứng cứ thì
trả `no_evidence`, không gọi inference. Prompt gắn nhãn evidence là dữ liệu
không tin cậy; đầu ra chỉ nhận JSON segments với citation index hợp lệ. Trước
response, kiểm lại `ai.ask`, mọi chunk đã đưa vào model, quyền đọc và title.
Nếu **bất kỳ** nguồn nào bị thu hồi, bỏ toàn bộ câu trả lời để tránh lộ nội dung
đã sinh từ nguồn đó. Lỗi model/DB trả `unavailable/temporarily_unavailable`.

`POST /v1/apps/{appId}/drafts/{version}/ai-suggestions` kiểm cả `ai.ask` và
`app.draft.write`, đọc draft v2.5 qua B10, lấy chứng cứ owner-app theo policy
tương tự, kiểm bản đề xuất qua `AppV2Validator` B05, kiểm lại draft checksum /
lockVersion và quyền trước khi trả. Không ghi draft, không xuất bản hay thực
hiện action. UI phải dùng API draft bình thường sau xác nhận của người dùng.
Audit ghi trạng thái, số citation, thời gian, tenant/app/membership; không ghi
question, prompt, chunk, draft hay nội dung model.

`ai.ask` đã nằm trong danh mục system permissions của validator nhưng **không
được tự động cấp cho role**. Hiện chưa có API cấp permission này trong B03:
cần Dũng duyệt policy cấp quyền/migration cho role trước khi bật production.
Cấu hình AI vẫn mặc định tắt; chỉ bật với model nội bộ, revision/weights và license đã
được phê duyệt theo B13a. Chưa có bằng chứng chất lượng tiếng Việt, license
hoặc runtime cho model thật.

Resolver hiện là `DenySharedSourceResolver`. Endpoint hỏi đáp **không** có
requested shared source IDs trong contract v1; gọi `resolve(scope, [])` và
không đưa dữ liệu cross-app vào prompt. Sau B13c cần thiết kế riêng luồng
discovery/selection nguồn chia sẻ, gọi `resolve` với IDs đã được chọn và
`recheck` sát response. Không đổi truy vấn owner-app thành “cùng tenant”.

| Ca       | Bằng chứng hiện tại                                                                                                            | Trạng thái                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| TC-AI-01 | Unit test owner-app policy, query tenant/app/version và no-evidence; integration PostgreSQL/pgvector chỉ chạy khi `AI_TEST_DB` | Chưa nghiệm thu E2E/model thật |
| TC-AI-02 | Unit test role/source thu hồi khi inference và test index revoke; chưa có grant/share B13c                                     | Chưa nghiệm thu                |
| TC-AI-03 | Unit test đề xuất, validator và không ghi draft; chưa có UI xác nhận                                                           | Chưa nghiệm thu                |
| TC-AI-04 | Resolver deny; không có nguồn chia sẻ thật                                                                                     | Bị chặn bởi B13c               |
| TC-AI-05 | Test disabled và adapter failure; chưa có runtime/model thật                                                                   | Chưa nghiệm thu                |

Review quyền bởi Dũng và bàn giao F09 cho Duy Anh vẫn cần thực hiện qua PR.
Không ký duyệt thay reviewer hoặc ghi các TC trên là đạt.
