# B14a — Gateway smoke trên stack thử riêng (03/12/2026)

**Kết quả kỹ thuật:** read-only **9/9**, disposable **22/22**. Evidence cục bộ:
`/tmp/opencode/b14a-sol-20261203/read-only/gateway.json` và
`/tmp/opencode/b14a-sol-20261203/disposable/gateway.json`; cả hai ghi
`sourceCommit=3fa8ede9e67adbf28c7e12385e5c0160d0db643c`. Không đưa
token, password, signed URL, response body hay prompt vào evidence/PR.

- Compose project `b14a-sol-20261203`, DB/Keycloak/Flowable/SeaweedFS/ClamAV
  dùng volume riêng, Gateway loopback `127.0.0.1:39001`, Keycloak loopback
  `127.0.0.1:39080`; không dùng stack nhóm. API image build từ source sau
  PR #164; runner từ commit nêu trên. DB thực của stack có migrations
  `0200_ai_index`, `0201_ai_source_grants`, `0202_ai_material_links`.
- Fixture synthetic: hai tenant, owner/reader/other-tenant có token Keycloak
  thật; app ERP/CRM, role, permission, version `published` và business record
  được **chèn trực tiếp vào DB riêng** để thử Gateway, không phải bằng chứng
  luồng Builder publish. Password grant chỉ bật tạm trên client Keycloak
  của project thử để lấy token, rồi tắt lại (`directAccessGrantsEnabled=false`).
- Qua APISIX: health, thiếu/sai/token thật, runtime, ERP/CRM, tách tenant,
  tạo/đọc vật tư, share trước cấp/sau cấp/sau revoke, file sạch và URL/content,
  EICAR bị từ chối tải. ClamAV thực tế `1.4.7`, signature DB `28200`
  (03/12/2026). Runner thu hồi share trong `finally`.
- Hai bản đạt trước commit được giữ tại `read-only/precommit-pass.json` và
  `disposable/precommit-pass.json`. Lần disposable **FAIL** do thiếu quyền
  target được giữ tại `disposable/first-fail.json` (share vẫn được revoke).
  Lần read-only FAIL vì thiếu `X-Tenant-Id` đã bị ghi đè trước khi tách
  evidence; kết quả có trong log chạy, không coi là pass. Sau khi bổ sung
  header tenant và quyền target, chạy lại đều đạt.

**Chưa nghiệm thu:** ca `share.no_grant` dùng share ID không tồn tại, không
thay TC-SHARE-01 theo toàn bộ ma trận quyền. AI vẫn `AI_ENABLED=false` vì
Compose không có runtime/weights đã duyệt; chưa có model card/revision/hash,
license weights, benchmark tiếng Việt hoặc SBOM/notices image. Thử kết nối
`https://example.com` **từ container API trả HTTP 200**: egress chưa bị chặn.
Do đó không kết luận TC-AI-01..05, R04/R05 đạt. Không biến cờ
`AI_MODEL_APPROVED` thành chứng cứ pháp lý.

Sau khi lưu evidence, chỉ hủy **project/volumes `b14a-sol-20261203`**;
không chạy `down -v` trên Compose project khác.
