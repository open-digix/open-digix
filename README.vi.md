<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/branding/digix-logo-wordmark-a-dark.svg">
    <img src="docs/assets/branding/digix-logo-wordmark-a.svg" alt="DigiX Lab" width="300">
  </picture>

  <p><strong>Lắp ghép ứng dụng ERP/CRM vừa đủ trên một lõi DX-OS dùng chung.</strong></p>
  <p><a href="README.md">English</a> · Tiếng Việt</p>
</div>

## Mục lục

- [Giới thiệu](#giới-thiệu)
  - [Kiến trúc DX-OS Lab ba tầng](#kiến-trúc-dx-os-lab-ba-tầng)
  - [H-P-D-I trong hệ thống đang chạy](#h-p-d-i-trong-hệ-thống-đang-chạy)
  - [DTI và HPDI: những gì README này không khẳng định](#dti-và-hpdi-những-gì-readme-này-không-khẳng-định)
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
  - [Bật trợ lý AI thật (tùy chọn)](#bật-trợ-lý-ai-thật-tùy-chọn)
  - [Build từ mã nguồn và chạy ngoài thư mục mã nguồn](#build-từ-mã-nguồn-và-chạy-ngoài-thư-mục-mã-nguồn)
- [Phát triển](#phát-triển)
- [Kiểm chứng và xử lý lỗi](#kiểm-chứng-và-xử-lý-lỗi)
- [Cấu trúc repo](#cấu-trúc-repo)
- [Báo lỗi và đóng góp](#báo-lỗi-và-đóng-góp)
- [Giấy phép (License)](#giấy-phép-license)

## Giới thiệu

DigiX Lab là bản triển khai mã nguồn mở của mô hình **DX-OS Lab** trong *Hệ điều hành doanh nghiệp số (DX-OS)*. DX-OS không phải hệ điều hành máy tính; đây là kiến trúc doanh nghiệp tinh gọn, liên kết bốn không gian điều khiển **H · P · D · I**, để mỗi doanh nghiệp lắp ghép **ứng dụng ERP/CRM vừa đủ nhu cầu** trên một lõi dùng chung thay vì mua một ERP nguyên khối.

Dự án theo **kiến trúc lắp ghép** của DX-OS: một trục dữ liệu lõi ổn định và liên thông; các năng lực nghiệp vụ được cắm vào qua hợp đồng đã công bố; và một tầng giao diện mà tenant có thể cấu hình lại mà không phải fork lõi. Hướng tiến hóa là con đường **nhả khớp** của DX-OS — quyền điều khiển chuyển từ bản năng con người (H) sang quy trình (P), dữ liệu (D) và trí tuệ (I) — trong khi **H vẫn nằm trong vòng lặp**: trí tuệ chỉ đề xuất trong đúng quyền, con người giữ quyết định cuối.

**Đây là môi trường phát triển, không phải bản triển khai production hay khẳng định đã hoàn tất toàn bộ đặc tả sản phẩm.** API có các chức năng draft/publish ứng dụng, runtime, nghiệp vụ và kiểm soát truy cập theo tenant. Ứng dụng web kết nối trực tiếp tới API thật qua APISIX Gateway; muốn vận hành ứng dụng đã publish cần khởi chạy API, cấu hình tenant/ứng dụng và dữ liệu tương ứng. AI bên thứ ba là tùy chọn và mặc định tắt. Xem [mục lục tài liệu](docs/README.md) để biết tài liệu thiết kế và trạng thái triển khai ghi trong từng tài liệu.

### Kiến trúc DX-OS Lab ba tầng

| Tầng | Vai trò DX-OS | Trong kho mã này | Ranh giới |
| --- | --- | --- | --- |
| **1 — Lõi dịch vụ headless** | Dịch vụ dùng chung cho mọi tenant và ứng dụng | Định danh Keycloak/OIDC, APISIX Gateway, API NestJS có cách ly tenant, migration PostgreSQL có phiên bản, workflow Flowable, tệp SeaweedFS, quét ClamAV, audit | Không chứa giao diện nghiệp vụ cho người dùng cuối; Gateway không thay thế kiểm tra quyền trong API |
| **2 — Không gian thiết kế và làm việc H-P-D-I** | Nơi tenant lắp ghép giao diện và vận hành ứng dụng đã publish | Ứng dụng Next.js, builder trang/bố cục/thành phần, runtime theo quyền, không gian làm việc H-P-D-I | Chỉ truy cập dữ liệu qua Gateway và API có kiểm tra lại quyền |
| **3 — Danh mục chức năng và đầu nối** | Năng lực ERP/CRM có thể chọn | Các mô-đun như nhân sự, chấm công, tiền lương, CRM, tồn kho, vật tư và đề nghị mua hàng | Không dựng lại SSO/Gateway; không mô-đun nào đọc dữ liệu của tenant khác |

```text
Tầng 2  Trình duyệt → Next.js / Auth.js ─┐
                                         ▼
Tầng 1  APISIX Gateway → NestJS API → PostgreSQL
              ↘ Keycloak (OIDC)  ↘ Flowable (workflow)
                                 ↘ SeaweedFS (tệp S3-compatible)
                                 ↘ ClamAV (quét tệp)
Tầng 3  Mô-đun chức năng và đầu nối ── chỉ qua API của Tầng 1
```

### H-P-D-I trong hệ thống đang chạy

| Không gian điều khiển | Câu hỏi trên sản phẩm | Cách DigiX thể hiện |
| --- | --- | --- |
| **H · Con người** | Ai chịu trách nhiệm, tôi được làm gì, việc nào đang chờ tôi? | Membership và vai trò theo tenant, phân công, bước duyệt, và người thực hiện được audit trên mọi thay đổi |
| **P · Quy trình** | Hồ sơ đang ở bước nào, điều kiện và đầu ra của bước là gì? | Cấu hình ứng dụng có phiên bản, định nghĩa Flowable, vòng đời nháp → xuất bản và chuyển trạng thái idempotent |
| **D · Dữ liệu** | Bằng chứng này lấy từ đâu, cập nhật lúc nào? | Bản ghi PostgreSQL theo tenant, migration có phiên bản, kho tệp S3-compatible, nguồn gốc và audit |
| **I · Trí tuệ** | Có gợi ý nào kèm nguồn, trong đúng quyền của tôi? | Trợ lý tùy chọn trên các nguồn được phép; mặc định tắt; không tự duyệt, không tự cấp quyền, không gửi dữ liệu ra ngoài |

### DTI và HPDI: những gì README này không khẳng định

**DTI** đo tài sản số doanh nghiệp đã có; **HPDI** đo quyền điều khiển thực sự đang nằm ở đâu. Đây không phải cùng một thang, và DTI cao không chứng minh sức thủ công đã được giải phóng. DigiX không suy ra tỉ lệ HPDI hay điểm DTI từ số mô-đun, số màn hình hay số ứng dụng đã publish: công thức ánh xạ trong tài liệu nguồn chưa được công bố, và đặc tả sản phẩm không yêu cầu dashboard chấm điểm HPDI. Trạng thái triển khai được ghi riêng trong từng tài liệu ở [mục lục tài liệu](docs/README.md).

## Bắt đầu nhanh

**Yêu cầu:** Docker Engine và Docker Compose v2, kết nối tới registry/npm khi build lần đầu và đủ dung lượng cho image/volume. Các cổng host mặc định là `3000`, `3001`, `8080`, `8082`, `8333`, `12535`; nếu bị chiếm, đổi các biến `*_PORT` tương ứng trong `.env`.

Tại thư mục gốc của repo:

```sh
cp .env.example .env
# Thay mật khẩu và secret mẫu trong .env bằng giá trị riêng cho máy local.
docker compose up --build --wait
```

### Bật trợ lý AI thật (tùy chọn)

Stack mặc định giữ AI ở chế độ tắt. Nếu `.env` đã có `AI_ENABLED=true`, chạy `make ai-up`; lệnh này dùng thêm cấu hình AI dev để API mount source và tự hot reload. Nếu chỉ chạy `compose.yaml`, API sẽ bỏ qua các biến AI và giao diện sẽ báo “Trợ lý chưa bật” dù người dùng có `ai.ask`.

Đặt `AI_API_KEY_FILE_HOST` trỏ tới file secret Cloudflare ở ngoài repo, sau đó chạy:

```sh
make ai-up
```

Lệnh `ai-up` tự chạy migration AI và khởi động API, Gateway cùng `ai-index-worker`. API đọc mã nguồn trực tiếp từ `apps/api`, nên thay đổi API được hot reload; web hiện tại không bị build lại. Khi nguồn hiện “Chờ lập chỉ mục”, chờ worker hoàn tất rồi tải lại danh sách nguồn; quyền `ai.ask` vẫn phải được cấp cho role của ứng dụng.

| Dịch vụ | Địa chỉ local | Mục đích |
| --- | --- | --- |
| Web | <http://localhost:3000> | Giao diện và đăng nhập |
| Gateway health | <http://localhost:3001/health> | Kiểm tra API và database |
| Keycloak | <http://localhost:8080> | Realm OIDC development `digix` |
| Flowable REST | <http://localhost:8082/flowable-rest> | Tích hợp workflow local |
| SeaweedFS S3 | <http://localhost:8333> | Kho tệp; truy cập root không có credential có thể trả `AccessDenied` |

API và PostgreSQL **không** mở cổng ra host. Migration DB chạy trước khi API khởi động. Kiểm tra bằng `curl --fail http://localhost:3001/health` (API và cơ sở dữ liệu qua Gateway; kết quả dự kiến `{"status":"ok","database":"ok"}`) và mở web tại <http://localhost:3000/>. Trang kiểm tra `/status` chỉ có ở chế độ phát triển (`compose.dev.yaml`); image production trả 404 cho trang này.

### Build từ mã nguồn và chạy ngoài thư mục mã nguồn

Thực hiện **trước khi build**: tạo `.env` từ `.env.example`, thay các password/secret mẫu và chỉnh các biến cấu hình cần thiết. Không cần sửa header hay tệp mã nguồn. `compose.yaml` dùng Dockerfile trong `apps/api` và `apps/web`: Docker chạy `npm ci` và `npm run build` để tạo image API/web từ mã nguồn bằng công cụ chuẩn; các dịch vụ phụ trợ dùng image của bên thứ ba từ registry. Cần Docker Engine, Compose v2 và kết nối mạng để tải image/package lần đầu.

Có thể kiểm chứng image đã build chạy **không cần thư mục `apps/`** bằng một thư mục chạy riêng (lệnh POSIX shell, chạy ban đầu tại gốc repo):

```sh
docker compose -p digix-portable build api web web-app
run_dir=$(mktemp -d "${TMPDIR:-/tmp}/digix-run.XXXXXX")
cp compose.yaml "$run_dir/"
mkdir -p "$run_dir/infra"
cp -R infra/keycloak infra/apisix "$run_dir/infra/"
cp .env "$run_dir/.env"
chmod 600 "$run_dir/.env"
cd "$run_dir"
docker compose -p digix-portable up --no-build --wait
curl --fail http://localhost:3001/health
curl --fail -o /dev/null http://localhost:3000/
```

Thư mục chạy chỉ chứa `compose.yaml`, `.env` và cấu hình Keycloak/APISIX cần mount; **không** chứa mã nguồn `apps/`. Giữ nguyên tên project `digix-portable` để Compose dùng lại image đã build. Các cổng mặc định phải trống; nếu stack gốc đang chạy, dừng bằng `docker compose down` ở thư mục gốc trước khi thử. Dừng bản chạy riêng bằng `docker compose -p digix-portable down` trong `run_dir` (giữ volume). `run_dir/.env` chứa secret: bảo vệ tệp và xóa thư mục thử nghiệm khi không còn cần. Đây là cách kiểm chứng chạy độc lập với mã nguồn trên **cùng máy Docker**, không phải gói cài đặt production.

Dừng stack mà vẫn giữ dữ liệu:

```sh
docker compose down
```

**Không dùng `docker compose down -v` trừ khi muốn xóa các volume database và kho tệp local của dự án.** Cổng host chỉ bind vào `127.0.0.1` và dùng HTTP local; không công khai stack ra Internet nếu chưa có cấu hình triển khai và bảo mật riêng. Không commit `.env`, mật khẩu hoặc access token.

## Phát triển

Để hot reload, dùng file Compose gốc **và** override dev đúng thứ tự:

```sh
docker compose -f compose.yaml -f compose.dev.yaml up --build --wait
```

Chạy riêng override sẽ thiếu cấu hình và dịch vụ phụ thuộc. Next.js và NestJS theo dõi thay đổi mã nguồn local; lệnh `docker compose up` mặc định phía trên build image kiểu production nhưng **chỉ dùng trên máy local**. `Makefile` mặc định sử dụng cấu hình hot reload:

```sh
make help
make up             # khởi động stack dev và chờ healthcheck
make ps
make logs SVC=api
make test           # test API và web trong các container dev đang chạy
make lint
make typecheck
make down           # giữ volumes
```

`make setup` chỉ tạo `.env` nếu file chưa tồn tại. Đặt `ENV=prod` để Make chỉ dùng `compose.yaml`; đây **không** phải profile triển khai production. Để có tài khoản demo, đặt `DEMO_USER_PASSWORD` riêng trong `.env` rồi chạy `docker compose --profile demo run --rm auth-demo-seed` (hoặc `make seed`).

## Kiểm chứng và xử lý lỗi

Khi stack Compose mặc định đang chạy:

```sh
sh infra/apisix/smoke-test.sh
docker compose exec -T api npm run smoke:m1:core
docker compose ps
docker compose logs --tail=100 gateway api web db
```

Gateway smoke test kiểm tra health và ranh giới xác thực; có thể cung cấp `ACCESS_TOKEN` để kiểm tra thêm `/v1/me` với tài khoản hợp lệ. Core smoke test kiểm tra PostgreSQL, kho tệp và tích hợp workflow. Các bài kiểm tra này không thay thế nghiệm thu sản phẩm đầu-cuối.

Nếu khởi động lỗi, kiểm tra Docker Engine, secret trong `.env`, health của container và log dịch vụ. Nếu web không gọi được API, thử <http://localhost:3001/health> trước. Đổi credential database sau khi volume đã tồn tại sẽ không tự khởi tạo lại tài khoản cũ.

## Cấu trúc repo

| Đường dẫn | Nội dung |
| --- | --- |
| [`apps/web/`](apps/web/README.md) | Ứng dụng web và hướng dẫn frontend |
| [`apps/api/`](apps/api/README.md) | API, xác thực, database và tích hợp |
| [`infra/`](infra/) | Gateway, định danh, tích hợp AI và công cụ smoke test |
| [`docs/`](docs/README.md) | Tài liệu sản phẩm, kỹ thuật và kế hoạch |
| [`docs/assets/branding/`](docs/assets/branding/README.md) | Các concept logo và hướng dẫn sử dụng |
| [`compose.yaml`](compose.yaml), [`compose.dev.yaml`](compose.dev.yaml), [`Makefile`](Makefile) | Stack local và lệnh phát triển |

Wordmark ở đầu trang dùng concept A, hiện là **đề xuất** chứ chưa phải nhận diện đã được duyệt chính thức.

## Báo lỗi và đóng góp

- **Theo dõi lỗi (Bug tracker):** Báo lỗi hoặc đề xuất tính năng tại [GitHub Issues](https://github.com/open-digix/open-digix/issues).
- **Đóng góp:** Xem hướng dẫn tại [CONTRIBUTING.md](CONTRIBUTING.md) và quy trình báo lỗ hổng bảo mật tại [SECURITY.md](SECURITY.md).
- **Nhật ký thay đổi:** Xem [CHANGELOG.md](CHANGELOG.md).

## Giấy phép (License)

Dự án được phát hành theo giấy phép **GNU Affero General Public License phiên bản 3.0 hoặc mới hơn (AGPL-3.0-or-later)** (toàn văn tại [LICENSE](LICENSE)).

Bạn có thể sử dụng, nghiên cứu, sửa đổi và phân phối phần mềm, kể cả cho mục đích thương mại, theo các điều khoản AGPL. Khi phân phối bản sửa đổi, bạn phải cung cấp mã nguồn tương ứng theo cùng giấy phép; bản sửa đổi phục vụ người dùng qua mạng cũng phải cho họ truy cập mã nguồn tương ứng. Thư viện và tài nguyên bên thứ ba (như font `Be Vietnam Pro` theo SIL OFL 1.1) giữ nguyên giấy phép riêng. Các phiên bản đã phân phối theo Apache-2.0 vẫn có thể được sử dụng theo giấy phép đó.
