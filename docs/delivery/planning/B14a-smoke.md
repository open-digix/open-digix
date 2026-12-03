# B14a — chạy DB thử và smoke qua Gateway

## 1. DB sạch, không đụng môi trường nhóm

Từ repo root, sau `cd apps/api && npm ci`, chạy:

```sh
SOURCE_COMMIT=<sha-của-build-đang-kiểm> \
  EVIDENCE_DIR=/tmp/opencode/b14a-db-<run-id> \
  sh infra/smoke/b14a-prepare-db.sh
```

Script tạo **container pgvector riêng**, không mount volume, bind loopback một port ngẫu nhiên; chạy core migrate → `db:verify` → AI migrate → chạy lặp để kiểm checksum/idempotency, sau đó hủy container chính nó. Evidence gồm `manifest.txt`, `versions.txt`, `migrations.txt` và log migration/schema. Không đưa secret vào log. `0202_ai_material_links` thuộc nhánh B13c follow-up; nếu build chưa có migration này, script **fail**, không báo đạt.

Đây mới là kiểm schema trên DB sạch; **không chứng minh Gateway trỏ tới DB đó**. Để kiểm Gateway E2E phải dựng stack Compose riêng bằng project name/ports/volumes riêng và token thật. **Không** chạy `docker compose down -v` trên stack đang dùng chung.

## 2. Gateway smoke

Runner `node infra/smoke/b14a-gateway.mjs`, Node >=20, có hai chế độ:

- **read-only** (mặc định): health, auth APISIX (thiếu/sai/token thật), runtime app/published config, materials list; tùy chọn token tenant khác. Không ghi fixture.
- **disposable**: chỉ chạy khi `SMOKE_DISPOSABLE=yes`, `SMOKE_PROJECT=b14a-<project>` và Gateway ở loopback **khác port mặc định 3001**, trên **stack riêng**. Tạo vật tư test, xác minh share chưa tồn tại bị chặn, share một material giữa hai app, kiểm sau cấp/sau revoke và token tenant khác; upload file sạch + EICAR qua Gateway với record requester có sẵn, kiểm ClamAV và truy xuất/quarantine. Share được revoke trong `finally`; vật tư, file và audit history **không có API xóa**, nên phải hủy stack/volume **chỉ của project thử** sau khi lấy evidence. Không chạy trên stack nhóm. Ca trước cấp chỉ dùng share ID không tồn tại, **không thay thế** bài E2E phân quyền TC-SHARE-01.

Ví dụ (token/ID lấy từ fixture của stack riêng; **không** lưu vào file hoặc lịch sử shell):

```sh
GATEWAY_URL=http://127.0.0.1:<test-port> TENANT_ID="$SOURCE_TENANT" \
ACCESS_TOKEN="$OWNER_TOKEN" SOURCE_APP_ID="$ERP_APP" \
OTHER_TENANT_TOKEN="$OTHER_TOKEN" OTHER_TENANT_ID="$OTHER_TENANT" \
CRM_APP_ID="$CRM_APP" CRM_TOKEN="$READER_TOKEN" \
SOURCE_COMMIT=<sha-của-build> \
node infra/smoke/b14a-gateway.mjs

GATEWAY_URL=http://127.0.0.1:<test-port> TENANT_ID="$SOURCE_TENANT" \
ACCESS_TOKEN="$OWNER_TOKEN" SOURCE_APP_ID="$ERP_APP" \
TARGET_TOKEN="$READER_TOKEN" TARGET_APP_ID="$CRM_APP" \
OTHER_TENANT_TOKEN="$OTHER_TOKEN" OTHER_TENANT_ID="$OTHER_TENANT" \
CRM_APP_ID="$CRM_APP" CRM_TOKEN="$READER_TOKEN" \
TARGET_ROLE_CODE=<role-trong-share> FILE_RECORD_ID="$OWNED_RECORD" \
SMOKE_MODE=disposable SMOKE_DISPOSABLE=yes SMOKE_PROJECT=b14a-<project> \
node infra/smoke/b14a-gateway.mjs
```

Precondition disposable: app ERP có published version + feature materials, owner có quyền create/read/share.manage, reader có role trong CRM, `FILE_RECORD_ID` là `business_records.id` của owner. Stack thử phải cấu hình `STORAGE_UPLOAD_ALLOWED_CONTENT_TYPES` gồm `text/plain` (chỉ cho fixture thử) và ClamAV có signature DB; runner gửi EICAR test string, không gửi malware thật. Kết quả vào `/tmp/opencode/b14a-gateway-<run-id>/gateway.json` (hoặc `EVIDENCE_DIR`). Mọi bước fail trả exit code khác 0; **không lưu token, signed URL, prompt hay body**.

Nếu chưa có token/fixture hoặc stack riêng, chỉ đánh dấu **Chưa thử**; không giả định read-only trên stack cũ là DB sạch. AI-on, version `0202` runtime, license/egress, TC-AI và R05 cần review/kiểm riêng.
