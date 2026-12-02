# B13b/B13c - SharedSourceResolver

`StubSharedSourceResolver` chỉ dùng cho test fixture. Mặc định resolver này
trả về danh sách rỗng và không đại diện cho quyền chia sẻ thật. Fixture test
vẫn kiểm tra tenant, app, version, membership và policy stamp.

Môi trường demo không được dùng stub để giả lập quyền chia sẻ. Không log nội
dung nguồn và không mở public endpoint để nạp nguồn giả.

Trong runtime API, `AiModule` dùng `SharedSourceResolverService` kết nối với
B03, B12 và bảng nguồn AI của B13a. Stub chỉ còn là provider/test double cho
các test cần cô lập AI.

Resolver thật chỉ xử lý source ID do caller đã yêu cầu, không enumerate nguồn;
kiểm tra tenant, app, application version, membership, role, permission,
source status/auth revision, file sạch và record scope; đồng thời kiểm tra
share/grant/revision hiện hành cho nguồn được chia sẻ.

Resolver trả danh sách rỗng khi nguồn không đủ quyền, không ném lỗi HTTP và
không làm lộ metadata nguồn bị từ chối. `recheck` được gọi trước khi trả câu
trả lời để loại citation đã bị revoke hoặc policy stamp đã cũ.

B13c dùng
[`shared-source-resolver.contract.ts`](../../../apps/api/test/contracts/shared-source-resolver.contract.ts):
cung cấp hàm `setup()` tạo `resolver`, `scope`, `allowed` và `revoke/cleanup`
trên DB grant/share thật, rồi chạy `sharedSourceResolverContract(name, setup)`.
Các ca kiểm tra yêu cầu đúng scope, không trả nguồn không được yêu cầu, loại
policy stamp cũ và chặn ngay sau thu hồi. Integration test PostgreSQL/pgvector
là opt-in và phải chạy trên database disposable; không chạy migration AI trực
tiếp trên DB chung khi chưa có backup/restore verification.
