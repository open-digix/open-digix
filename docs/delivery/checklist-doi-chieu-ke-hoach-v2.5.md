# Checklist đối chiếu kế hoạch triển khai v2.5

Nguồn đối chiếu: `docs/delivery/ke-hoach-trien-khai-chi-tiet-v2.5.md`  
Cập nhật lần cuối: 2026-12-04 (đối chiếu `origin/main` tại `9a9ae54`, PR #178 đã merge; CI `api`/`web` pass)

> Quy ước:
>
> - `[x]` Đã có triển khai rõ trong code (chưa đồng nghĩa đã qua cổng nghiệm thu R*)
> - `[ ]` Chưa hoàn tất / chưa có triển khai đầy đủ theo kế hoạch
> - PR đang mở hoặc code chỉ có trên nhánh riêng không được tính là đã merge; trạng thái nghiệm thu Gateway/Web E2E vẫn theo các cổng R00–R05.

## R0 — Lõi an toàn

- [x] B00 — Compose/migration/smoke lõi (mức triển khai kỹ thuật) — **Owner: Dũng** (An chứng kiến)
- [x] B01 — Audit service — **Owner: An**
- [x] B02 — File/ClamAV/quarantine — **Owner: An**
- [x] F00 — Luồng đăng nhập/tenant switch/error client — **Owner: Duy Anh**
- [ ] R00 — Biên bản nghiệm thu cổng R0 với bằng chứng đầy đủ — **Owner: An điều phối** (người chứng kiến ≠ tác giả)

## R1 — Catalog, ACL, hợp đồng

- [x] B03 — ACL theo app + cấp/thu hồi role app — **Owner: Dũng**
- [x] B03a — Quyền tệp theo app/record — **Owner: An**
- [x] B04 — Catalog features/presets API — **Owner: Dũng**
- [x] B05 — Validator v2.5 (đã merge qua PR #97; chưa nghiệm thu R01) — **Owner: An**
- [x] F01 — Adapter/types catalog-draft-app list — **Owner: Duy Anh**
- [x] F02 — UI chọn chức năng/preset — **Owner: Duy Anh**
- [ ] R01 — Nghiệm thu cổng R1 — **Owner: An điều phối** (người chứng kiến ≠ tác giả)

## R2 — Hai lát cắt nghiệp vụ

- [x] B06a — Foundation (`FeatureModule`, idempotency/version nền) — **Owner: Dũng**
- [x] B06b — Migration ERP — **Owner: Dũng**
- [x] B06c — Migration CRM — **Owner: An**
- [x] B07 — ERP flow (materials → purchase requests → workflow → receipts/stock) — **Owner: Dũng**
- [x] B08 — CRM flow (customers/contacts/opportunities/advance) — **Owner: An**
- [x] F03 — Renderer/components runtime theo schema — **Owner: Duy Anh**
- [x] F04 — Nối API nghiệp vụ cho runtime (đã có adapter + route mapping) — **Owner: Duy Anh**
- [ ] R02 — Nghiệm thu cổng R2 (Gateway/Web E2E đầy đủ) — **Owner: An điều phối** (người chứng kiến ≠ tác giả)

## R3 — Builder, preview, publish, version

- [x] B09 — API draft/list apps v2.5 — **Owner: Dũng**
- [x] B10 — Preview/publish/reconcile API — **Owner: Dũng**
- [x] F05 — Editor trang/menu/component/binding và preview (code/test đã merge qua PR #130; chưa nghiệm thu UI E2E) — **Owner: Duy Anh**
- [x] F06 — Danh sách Builder + diff/quyền publish/runtime published config (code/test đã merge qua PR #133, #138; chưa nghiệm thu publish E2E) — **Owner: Duy Anh**
- [ ] R03 — Nghiệm thu cổng R3 — **Owner: An điều phối** (người chứng kiến ≠ tác giả)

## R4 — Runtime nhiều app, chia sẻ, AI

- [x] B11 — Runtime app/version/menu theo role & feature (API/test đã merge qua PR #122, #142; chưa nghiệm thu R04) — **Owner: Dũng**
- [x] B12 — Chia sẻ liên app (`app_shares`) + guard/audit/revoke (API/test đã merge qua PR #137; chưa nghiệm thu revoke/E2E) — **Owner: Dũng**
- [x] B13a — AI index nền (FTS/pgvector/worker; adapter API bên thứ ba PR #172, synthetic Cloudflare AI-on PR #178; chưa duyệt chuyển dữ liệu tenant thật) — **Owner: An**
- [x] B13b — API hỏi đáp AI (citation/no_evidence/unavailable), đề xuất workflow và kiểm nguồn chia sẻ (PR #143, #152/#163, #178; smoke synthetic model/Gateway đã có nhưng chưa nghiệm thu độc lập; cần review quyền độc lập sau merge ngoại lệ) — **Owner: An**
- [x] B13c — `SharedSourceResolver` thật nối ACL/share, grant/revoke và liên kết nguồn với vật tư (PR #152, #163; chưa kiểm chứng liên kết nghiệp vụ và rollout/E2E) — **Owner: Dũng**
- [x] F07 — App switcher/runtime shell theo B11 (Web/API test đã merge qua PR #142/#144; chưa nghiệm thu Web E2E) — **Owner: Duy Anh**
- [x] F08 — UI cấu hình share + ghi chú nguồn chia sẻ (PR #145; chưa nghiệm thu share/revoke E2E) — **Owner: Duy Anh**
- [x] F09 — UI trợ lý AI nối B13b và gợi ý cấu hình trong Builder (PR #148; chưa nghiệm thu AI-on qua Web, chế độ mock còn tách riêng) — **Owner: Duy Anh**
- [ ] R04 — Nghiệm thu cổng R4 — **Owner: An điều phối** (người chứng kiến ≠ tác giả)

## R5 — Regression, phát hành, go/no-go

- [ ] B14a — PR #164/#169/#178 đã merge;
      DB/Gateway 9/9 read-only + 22/22 disposable, Cloudflare embedding/chat, worker, suggestion, revoke trong inference và egress API/worker đã smoke trên stack **synthetic riêng**.
      Chưa có reviewer độc lập ký D0–D4; điều khoản/license, token scope/rotation, firewall triển khai và các ca Builder publish/AI-grant HTTP E2E còn mở ở [#179](https://github.com/open-digix/open-digix/issues/179). Không bật AI cho dữ liệu tenant thật — **Owner: An**
- [ ] B14b — Backup/restore + restart/reconcile — **Owner: Dũng**
- [ ] F10 — Web regression đã có PR #166 và ma trận/ảnh/video một phần;
      ca ERP không đạt ở lần chạy 03/12, PR #168 đã sửa API nhưng chưa có kết quả chạy lại đầy đủ;
      **AI-on qua Web** chưa thử (smoke PR #178 là Gateway/service) — **Owner: Duy Anh**
- [ ] R05 — Ma trận nghiệm thu cuối + biên bản go/no-go — **Owner: An điều phối**

## Đối chiếu thay đổi ngày 02/12/2026

- Các dấu `[x]` của F05/F06/B11/B12/F07 dựa trên code và test trong các PR đã merge nêu trên; chưa suy ra các ca `TC-UI`, `TC-PUB`, `TC-APP`, `TC-SHARE` đã đạt.
- B13b đã merge code ask/suggestion owner-app qua PR #143 theo quyết định ngoại lệ tiến độ của An, **chưa có review độc lập của Dũng**; [ghi chú ngoại lệ và việc review sau merge](https://github.com/open-digix/open-digix/pull/143#issuecomment-7349392232).
- Chưa có biên bản/bằng chứng nghiệm thu để đổi trạng thái R00–R05.

## Đối chiếu thay đổi ngày 03/12/2026

- B13c PR #152 đã nối resolver với ACL/share, grant/revoke; PR #163 bổ sung liên kết vật tư–nguồn tường minh và FK theo version. B13b nay truy xuất nguồn chia sẻ qua resolver thật. Đây là **mốc code**, không phải chứng nhận nguồn liên kết đúng nghiệp vụ, revoke E2E hay `TC-AI-01..05` đạt.
- F08 PR #145 và F09 PR #148 đã merge; PR #153 bổ sung màn thành viên/vai trò cho Builder. UI đã có đường API nhưng chưa có bằng chứng Web E2E, AI model thật hoặc ca chia sẻ/thu hồi đạt.
- Tại mốc 03/12, B14a PR #164 có runner và bằng chứng DB sạch riêng (migration 0200–0202), chưa có bằng chứng Gateway smoke trên stack riêng; kết quả Gateway bổ sung sau đó ở PR #169. B14b, F10 và R00–R05 vẫn mở.

## Đối chiếu thay đổi ngày 04/12/2026

- **Cập nhật theo PR #178 đã merge** ([báo cáo D2–D4](planning/B14a-d2-live-smoke-20261204.md), [evidence D3](evidence/B14a-d3-pr178-20261204.json)): trên stack riêng chỉ có dữ liệu synthetic, Cloudflare `@cf/baai/bge-m3` trả vector 1024 chiều và chat SEA-LION trả lời có citation; Gateway 9/9 read-only + 22/22 disposable, kiểm egress từ cả API/worker chặn `example.com`, AI-on/off, worker restart, gợi ý nháp và thu hồi owner role/source/shared grant trong lúc inference đều có smoke. PR #178 cũng đã sửa cấu hình thiếu dimensions và kiểm trường bất biến của draft; CI `api`/`web` pass. **Giới hạn:** fixture app/role/version/grant chèn DB không chứng minh Builder publish hay AI-grant HTTP lifecycle; Cloudflare 429/timeout mới fault-inject tại adapter, không phải lỗi thật từ provider. Bằng chứng kỹ thuật **chưa phải** reviewer ký D0–D4 hoặc giấy phép chuyển dữ liệu tenant thật; cần đối chiếu token scope/revocation, điều khoản/model revision/license/SBOM, firewall triển khai và ma trận TC-AI tại [#179](https://github.com/open-digix/open-digix/issues/179). B14a/R04/R05 vẫn `[ ]`; giữ AI-off ngoài stack thử.
- F10 PR #166 đã merge với [ma trận Web](bang-chung/F10/ma-tran-web-tc.md): có ca Builder, CRM, app isolation và share/revoke đạt trên môi trường thử, nhưng **TC-MOD-01 (ERP) không đạt** do lỗi tạo purchase request tại thời điểm chạy; PR #168 đã sửa backend, **chưa có bằng chứng chạy lại** toàn bộ luồng trên bản mới. Một số ca UI/START chưa thử; không tính ma trận Web là nghiệm thu R00–R05 hay regression full.
- Chưa thấy bằng chứng backup/restore/reconcile B14b hoặc biên bản go/no-go R05. Không chuyển cổng R00–R05 sang `[x]` chỉ vì các PR/ca thử riêng lẻ đã đạt.
