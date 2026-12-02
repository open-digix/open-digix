# B13b bước 2 — resolver tạm, **STUB – chờ B13c**

`AiModule` vẫn dùng `DenySharedSourceResolver` của B13a: `resolve` và
`recheck` luôn trả `[]`. Không có đường HTTP hoặc cấu hình runtime để nạp nguồn
chia sẻ giả. `StubSharedSourceResolver` chỉ hỗ trợ `loadTestSources` và
`revokeTestSource` khi `NODE_ENV=test`; mặc định cũng trả `[]`. Fixture gắn
chính xác tenant, app, version và membership; `recheck` chỉ trả phần tử thuộc
references đầu vào với cùng source/version/authRevision/policyStamp.
Tên class và log đều ghi rõ `STUB – chờ B13c`; log không chứa nội dung nguồn.

`AiModule` từ chối khởi động nếu `APP_ENV=demo` hoặc `NODE_ENV=demo` còn dùng
resolver tạm. Compose chuyển `APP_ENV` từ `.env` vào API; môi trường demo
**phải** khai báo `APP_ENV=demo`. Không đổi tên môi trường hay tắt gate để
chạy demo. Khi B13c có resolver thật, thay provider
`SHARED_SOURCE_RESOLVER` và chạy lại test hợp đồng.

B13c dùng
[`shared-source-resolver.contract.ts`](../../../apps/api/test/contracts/shared-source-resolver.contract.ts):
cung cấp hàm `setup()` tạo `resolver`, `scope`, `allowed` và `revoke/cleanup`
trên DB grant/share thật, rồi chạy `sharedSourceResolverContract(name, setup)`.
Các ca kiểm tra yêu cầu đúng scope, không trả nguồn không được yêu cầu, loại
policy stamp cũ, và chặn ngay sau thu hồi. Kết quả test với stub **không**
chứng minh chia sẻ thật hay `TC-AI-01..05` đã đạt.
