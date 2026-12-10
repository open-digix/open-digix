# Tạo ứng dụng mới — hướng dẫn cho nhà phát triển

Hướng dẫn này dựa trên **mã nguồn hiện tại**, dành cho người tạo một ứng dụng mới từ các chức năng đã có hoặc tích hợp thêm chức năng nghiệp vụ vào DigiX. Nếu chỉ cần thao tác trên giao diện, xem [hướng dẫn tạo ứng dụng bằng Builder](tao-ung-dung.md). Các tài liệu v2.5 trong `docs/engineering/builder/` mô tả hợp đồng thiết kế tại thời điểm viết, có thể chưa phản ánh toàn bộ phần đã triển khai; khi có khác biệt, đối chiếu controller, validator và test hiện tại.

## 1. Chạy môi trường phát triển

Từ gốc repo, tạo `.env` theo [README](../../README.vi.md), thay các secret mẫu rồi chạy:

```sh
docker compose -f compose.yaml -f compose.dev.yaml up --build --wait
```

Web Builder ở `http://localhost:3000/builder`, Gateway ở `http://localhost:3001`. Đăng nhập trong đúng doanh nghiệp với vai trò `designer` hoặc `tenant_admin` để tạo ứng dụng. Quyền sửa nháp (`app.draft.write`), kiểm tra (`app.draft.validate`) và xuất bản (`app.publish`) được kiểm tra **riêng theo ứng dụng**; quyền tạo không đồng nghĩa với quyền xuất bản.

## 2. Tạo ứng dụng từ chức năng đã có

1. Kiểm tra danh mục hiện hành tại `GET /v1/catalog/features` và preset tại `GET /v1/catalog/presets` qua Gateway với token OIDC và tenant context.
   Chỉ chọn chức năng có `status: "supported"`; bổ sung các `dependencies` cần thiết.
2. Trong Builder, chọn **Tạo ứng dụng mới** → ERP, CRM hoặc từ trống → chọn chức năng → nhập tên/mã → **Lưu bản nháp**.
   Lối vào chỉ là gợi ý; danh sách `features` lưu trong nháp mới quyết định ứng dụng có gì.
3. Trong `/builder/<appId>`, cấu hình **Vai trò**, **Trang & menu** và các thành phần gắn với `featureId`/`resource`/`action` được danh mục công bố.
   Lưu, kiểm tra **Xem trước**, sửa các mục **Thiếu** ở thẻ **Xuất bản**, rồi xuất bản bằng tài khoản có quyền.
   Gán vai trò ở thẻ **Thành viên** để người dùng mở được ứng dụng đã publish.

Không cần tạo một Next.js route hoặc NestJS controller riêng cho **mỗi ứng dụng cấu hình**: Builder lưu cấu hình có phiên bản; runtime chung hiển thị trang theo app và quyền. Mẫu cấu hình để tham khảo nằm ở `docs/examples/`, nhưng đó là fixture thiết kế, **không phải** dữ liệu tự động được nạp vào database.

### Nếu tự động hóa qua API

Đường đi của UI là ví dụ triển khai ở `apps/web/lib/app-config/actions.ts` và `client.ts`;
phía server là `apps/api/src/builder/builder-application.controller.ts` và `builder-draft.controller.ts`. Các bước chính:

| Bước               | API hiện có                                    | Lưu ý                                                                                                                                                       |
| ------------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tạo                | `POST /v1/apps`                                | Gửi `schemaVersion: "2.5"`, `name`, `appKey`, `startingPoint` tùy chọn; lưu `appId`, `version`, `lockVersion` trả về.                                       |
| Đọc/sửa nháp       | `GET`, `PATCH /v1/apps/:appId/drafts/:version` | `PATCH` gửi **toàn bộ** `definition` và `lockVersion` mới nhất; bản v2.5 yêu cầu header `Idempotency-Key`. Đọc lại nháp nếu gặp xung đột phiên bản.         |
| Kiểm tra/xem trước | `POST .../validate`, `POST .../preview`        | Kiểm vấn đề `issues` và xem trước theo role; preview không cấp quyền thật hay xuất bản.                                                                     |
| Xuất bản           | `POST .../publish`                             | Gửi `expectedChecksum`, `lockVersion` của snapshot đã lưu và `Idempotency-Key`; server kiểm lại quyền và cấu hình. Không dùng checksum cũ sau khi sửa nháp. |
| Chạy               | `GET /v1/apps/:appId/runtime`                  | Chỉ trả cấu hình published phù hợp quyền; mở ứng dụng từ `/apps`.                                                                                           |

Gọi API qua Gateway với `Authorization: Bearer <token>` và `X-Tenant-Id` của **membership hiện hành**, không dùng header để tự cấp quyền. Định dạng chi tiết của `definition` xem [schema draft](../reference/schema/digix-app-draft-v2.5.schema.json) và [schema published](../reference/schema/digix-app-v2.5.schema.json). Không chèn thẳng bản ghi vào DB để bỏ qua validate/publish/audit; không đưa JavaScript, SQL hoặc URL API tùy ý vào cấu hình.

## 3. Khi ứng dụng cần chức năng nghiệp vụ mới

Tạo ứng dụng **khác** với thêm một chức năng vào nền tảng. Nếu danh mục chưa có chức năng mong muốn:

1. Định nghĩa ID, version, domain, `resources`, `actions`, permission, phụ thuộc và các loại component hỗ trợ trong `apps/api/src/catalog/catalog.registry.ts`. Catalog server là nguồn chuẩn; không chỉ thêm nhãn/chức năng ở Web. Nếu dùng preset, cân nhắc cập nhật gợi ý tương ứng.
2. Triển khai API nghiệp vụ theo mô-đun NestJS tương ứng dưới `apps/api/src/`, migration có phiên bản ở `apps/api/src/database/` nếu cần dữ liệu mới, và tích hợp với module gốc. Mọi đọc/ghi phải kiểm **tenant, app, chức năng đã bật, role/action và phạm vi bản ghi** ở server; giao diện ẩn nút không thay thế được kiểm quyền API.
3. Nối dữ liệu/hành động vào runtime chung (`apps/web/lib/app-runtime/`), registry thành phần (`apps/web/components/app-runtime/`) và Builder (`apps/web/components/app-builder/`) khi chức năng đòi hỏi cách hiển thị mới. Ưu tiên dùng component/bố cục sẵn có; không viết trang riêng cho từng app nếu có thể cấu hình bằng Builder.
4. Viết test cho catalog/validator, hành động nghiệp vụ, quyền giữa hai role và hai tenant/app; kiểm cả gọi API trực tiếp khi feature tắt hoặc thiếu quyền, cùng trường hợp sửa nháp/xuất bản. Nếu cần chia sẻ dữ liệu giữa hai app, dùng cơ chế cấp liên kết rõ ràng, không đọc chéo app mặc định.

## 4. Kiểm chứng trước khi bàn giao

Từ `apps/api` chạy `npm test` và `npm run build`; từ `apps/web` chạy `npm test`, `npm run type-check` và `npm run build`. Sau đó thử thực tế qua Gateway/Web: tạo nháp → cấu hình → xem trước → xuất bản → gán quyền → mở runtime; xác nhận người không có quyền và app/tenant khác không thấy dữ liệu. Chỉ coi kiểm thử đơn vị hoặc fixture là bằng chứng ở mức tương ứng, không thay thế kiểm thử runtime.

Xem thêm [mục lục tài liệu](../README.md) và [README API](../../apps/api/README.md) để tra phần xác thực, tenant context và triển khai.
