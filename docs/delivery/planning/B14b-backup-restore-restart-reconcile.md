# B14b — Kiểm chứng backup, restore, restart và reconciliation

## Mục tiêu

Kiểm chứng DigiX có thể sao lưu và khôi phục dữ liệu, tiếp tục hoạt động sau khi restart, giữ nguyên trạng thái workflow và xử lý an toàn trường hợp database và Flowable cập nhật lệch nhau.

Phạm vi kiểm thử trên Docker Compose local, không dùng dữ liệu production.

## Thông tin phiên kiểm thử

| Trường | Giá trị |
|---|---|
| Commit/image | `TODO` |
| Thời gian bắt đầu | `TODO` |
| PostgreSQL | `TODO` |
| Người thực hiện | `Dũng` |
| Issue | `#161` |

## Checkpoint

### CP1 — Backup PostgreSQL

Kiểm chứng backup chứa đầy đủ tenant, application, version, audit, dữ liệu nghiệp vụ, share và dữ liệu AI nếu AI migration được bật.

Bằng chứng cần lưu:

- Lệnh backup.
- Đường dẫn và kích thước file.
- Thời điểm tạo backup.

### CP2 — Restore vào database sạch

Kiểm chứng file backup có thể restore vào PostgreSQL mới mà không lỗi SQL, mất bảng hoặc mất quan hệ dữ liệu.

Cần đối chiếu số lượng tenant, application, application version, audit log và dữ liệu nghiệp vụ trước/sau restore.

### CP3 — Migration và schema verification

Kiểm chứng migration chạy lại theo nguyên tắc append-only, giữ nguyên checksum cũ và không tạo migration trùng.

Chạy và lưu kết quả:

```powershell
docker compose exec -T api npm run db:migrate:prod
docker compose exec -T api npm run db:verify:prod
```

### CP4 — Restart toàn bộ service

Kiểm chứng API, Gateway, Web, PostgreSQL, Keycloak, Flowable và object storage đều healthy sau restart/rebuild.

Kiểm tra thêm Gateway `/health`, database health và request không có Bearer token.

### CP5 — Published application sau restart

Kiểm chứng application đã publish vẫn mở được sau restart và runtime vẫn đọc đúng published configuration:

- Tên application và version.
- Trang/menu.
- Component.
- API nghiệp vụ.
- Không có màn hình trắng hoặc lỗi runtime.

### CP6 — Workflow giữ trạng thái và không tạo trùng

Kiểm chứng luồng nghiệp vụ:

1. Người mua tạo và gửi yêu cầu.
2. Người duyệt phê duyệt.
3. Kho tiếp nhận và cập nhật tồn kho.
4. Restart API hoặc Flowable giữa luồng.
5. Tiếp tục xử lý workflow.
6. Retry cùng request/idempotency key.

Xác nhận không tạo workflow instance, task hoặc audit event trùng.

### CP7 — Publish reconciliation

Kiểm chứng chuỗi xử lý khi Flowable deploy thành công nhưng database publish thất bại:

1. Flowable deploy definition.
2. Database publish thất bại.
3. Version chuyển sang `reconciliation_required`.
4. Reconciliation tìm lại deployment cũ.
5. Verify process definition.
6. Hoàn tất publish trong database.
7. Retry không tạo deployment mới.

### CP8 — AI index worker retry và reconcile

Khi AI migration được bật, kiểm chứng:

- Job failed có thể retry.
- Worker restart không tạo job trùng.
- Lease timeout được xử lý.
- Source/grant bị revoke không được index lại.
- Restore không làm sống lại source/grant đã revoke.

### CP9 — Quyền bị thu hồi sau restore/restart

Kiểm chứng request từng được cho phép sẽ bị chặn sau khi revoke share/role, kể cả khi dùng JWT cũ và sau restart/restore.

Không được lộ metadata của resource đã bị thu hồi.

### CP10 — Log và dữ liệu nhạy cảm

Quét log API, Gateway, Web, Flowable và AI worker để bảo đảm không ghi:

- Access token hoặc refresh token.
- Password và secret.
- Prompt, chunk hoặc nội dung file nhạy cảm.
- Dữ liệu tenant không cần thiết.

### CP11 — Bảng theo dõi kiểm thử

| Checkpoint | Nội dung |
|---|---|
| CP1 | Backup PostgreSQL |
| CP2 | Restore database sạch |
| CP3 | Migration và schema verification |
| CP4 | Restart toàn bộ service |
| CP5 | Published runtime sau restart |
| CP6 | Workflow và retry/idempotency |
| CP7 | Publish reconciliation |
| CP8 | AI worker retry/reconcile |
| CP9 | Revoke permission sau restore/restart |
| CP10 | Log scan secret/dữ liệu nhạy cảm |

### CP12 — Bằng chứng

Đính kèm vào issue hoặc PR:

- Commit và phiên bản Docker image.
- Kết quả backup/restore.
- Kết quả migration và schema verification.
- Kết quả `docker compose ps`.
- Log restart service.
- Request/response publish và reconciliation.
- Kết quả workflow retry.
- Kết quả AI worker nếu được bật.
- Ảnh runtime application sau restart.

Token, password, secret và dữ liệu nhạy cảm phải được che trước khi đính kèm.

## Liên kết bằng chứng

- Issue: `#161`
- PR: `TODO`
- 
## Kết quả kiểm thử thực tế

### Trạng thái tổng quan

| Trạng thái | Ý nghĩa |
|---|---|
| `PASS` | Đã chạy kiểm thử và có kết quả/bằng chứng phù hợp. |
| `PARTIAL` | Đã kiểm tra một phần; còn thiếu kiểm thử live hoặc fixture. |
| `NOT_TESTED` | Chưa có điều kiện hoặc chưa chạy ca kiểm thử. |

**Trạng thái B14b hiện tại: `PARTIAL`.** Không nên ghi là hoàn tất 100% vì CP7–CP10 còn giới hạn được nêu bên dưới.

### CP1 — Backup PostgreSQL — `PASS`

- File backup: `D:\b14b-app-db.sql`.
- Kích thước: `147,965 bytes`.
- File đã được dùng làm đầu vào cho CP2.
- Kết quả chứng minh backup được tạo thành công và có thể đọc để restore.

### CP2 — Restore database sạch — `PASS`

Đã restore vào database tạm `digix_restore`, không có lỗi SQL:

| Bảng | Số bản ghi sau restore |
|---|---:|
| `tenants` | 8 |
| `applications` | 5 |
| `application_versions` | 5 |
| `audit_logs` | 12 |
| `app_shares` | 0 |

`app_shares = 0` không phải lỗi restore; nó chỉ có nghĩa backup hiện tại không có fixture share để kiểm tra revoke ở CP9.

### CP3 — Migration và schema verification — `PASS`

- Migration mới áp dụng: `0`.
- Migration cũ được skip do đã có checksum: `14`.
- Schema verification: 32 bảng bắt buộc.
- Cross-tenant/app/version negatives: 27.
- Business-integrity negatives: 15.
- Rollback cleanup: `true`.

Kết quả chứng minh migration chạy lại không tạo thay đổi trùng và schema vẫn hợp lệ sau restore.

### CP4 — Restart toàn bộ service — `PASS`

- API, Gateway, Web, PostgreSQL, Keycloak, Flowable và object storage healthy sau restart/rebuild.
- Gateway `/health`: `200`.
- Database health: `ok`.
- Request thiếu Bearer token: `401`.

### CP5 — Published application sau restart — `PASS`

Đã kiểm tra E2E trên giao diện sau restart:

- Mở được application đã publish.
- Tên application và version hiển thị đúng.
- Trang/menu và component được render.
- API nghiệp vụ trong application vẫn gọi được.
- Không có màn hình trắng hoặc lỗi runtime.

Ghi chú: dữ liệu trên giao diện là demo/fixture, nhưng runtime configuration và khả năng mở application sau restart đã được kiểm tra.

### CP6 — Workflow giữ trạng thái, retry không tạo trùng — `PASS`

- `smoke:m1:core` đạt database, object storage, deploy/start/read/complete workflow và cleanup.
- Luồng ERP với `buyer.a` → `approver.a` → `warehouse.a` đã chạy.
- Restart giữa workflow không làm mất trạng thái hoặc task.
- Retry cùng request/idempotency key trả lại kết quả cũ.
- Không phát hiện workflow instance, open task hoặc audit event bị tạo trùng.
- `assign-cli` và `verify-cli` đạt; tài khoản nghiệp vụ thấy đúng application được cấp quyền.

### CP7 — Publish reconciliation — `PARTIAL`

Đã có kiểm thử tự động:

- Bộ reconciliation trước đó: `71/71` đạt.
- Targeted builder service/repository/HTTP: 3 suites, `61 tests passed`.
- Đã kiểm tra phục hồi definition ID, verify process definition và giữ trạng thái khi Flowable verify lỗi.

Chưa có fault-injection live đầy đủ theo chuỗi Flowable deploy thành công → DB publish thất bại → version `reconciliation_required` → gọi reconciliation → không tạo deployment trùng. Lý do: chưa mô phỏng trực tiếp lỗi giữa Flowable và PostgreSQL trên stack Compose.

### CP8 — AI index worker retry/reconcile — `PARTIAL`

- AI test: 19 suites passed, 90 tests passed.
- 1 suite và 20 tests bị skip.
- Chưa áp dụng migration AI `0200–0202` trên database backup/restore hiện tại.
- Chưa có bằng chứng live cho retry job failed, worker restart/lease timeout, revoke source/grant hoặc restore source/grant đã revoke.

Lý do: database hiện tại chưa có schema/fixture AI tương ứng; unit test không thay thế cho kiểm thử worker live.

### CP9 — Quyền bị thu hồi sau restore/restart — `NOT_TESTED`

Backup restore có `app_shares = 0`, nên chưa thể chạy ca active share/role:

1. Đọc dữ liệu trước revoke.
2. Revoke share/role.
3. Dùng JWT cũ gọi lại.
4. Restart hoặc restore.
5. Xác nhận request sau revoke trả `403` hoặc `404`, không lộ metadata.

Lý do `NOT_TESTED`: thiếu fixture active share/role trong backup, không phải do phát hiện quyền bị cấp sai.

### CP10 — Log không chứa secret/dữ liệu nhạy cảm — `PARTIAL`

- Đã quét 634 dòng log API, Gateway, Flowable và Web.
- Không phát hiện Bearer/access token, refresh token, demo password hoặc Keycloak admin password.
- Chưa có scan chuyên biệt cho prompt, chunk, nội dung file hoặc dữ liệu tenant không cần thiết.

Lý do chưa đạt `PASS`: mới hoàn tất kiểm tra secret/token, chưa có fixture AI/file và pattern scan riêng cho nội dung nghiệp vụ nhạy cảm.

### CP11 — Bảng kết quả tổng hợp

| Checkpoint | Nội dung | Trạng thái |
|---|---|---|
| CP1 | Backup PostgreSQL | `PASS` |
| CP2 | Restore database sạch | `PASS` |
| CP3 | Migration/schema verification | `PASS` |
| CP4 | Restart toàn bộ service | `PASS` |
| CP5 | Published runtime sau restart | `PASS` |
| CP6 | Workflow/retry/idempotency | `PASS` |
| CP7 | Publish reconciliation live | `PARTIAL` |
| CP8 | AI worker retry/reconcile live | `PARTIAL` |
| CP9 | Revoke permission sau restore/restart | `NOT_TESTED` |
| CP10 | Log scan secret/dữ liệu nhạy cảm | `PARTIAL` |
| CP11 | Bảng kết quả | `PASS` |
| CP12 | Ảnh/log/request-response | `PASS` |

### CP12 — Ảnh, log và request/response — `PASS`

Đã có bằng chứng cho backup/restore, migration/schema verification, `docker compose ps`, health sau restart, `smoke:m1:core`, Gateway `200/401`, runtime application, API/unit/integration test và log scan cơ bản. Token, password và secret phải được che trước khi đính kèm.

## Kết luận nghiệm thu

B14b hiện **`PARTIAL`**. Các phần đã đủ cơ sở là backup/restore dữ liệu lõi, migration/schema, restart hạ tầng, published runtime, workflow smoke/retry và log scan token/secret cơ bản.

Để nâng lên `PASS` đầy đủ cần bổ sung:

- CP7: fault-injection reconciliation live.
- CP8: AI migration và worker retry/restart/lease live.
- CP9: active share/role fixture và revoke bằng JWT cũ sau restore/restart.
- CP10: scan chuyên biệt prompt/chunk/file content.
- Thư mục ảnh/log ngoài repository: `TODO`
