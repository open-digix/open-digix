# Checklist đối chiếu kế hoạch triển khai v2.5

Nguồn đối chiếu: `docs/delivery/ke-hoach-trien-khai-chi-tiet-v2.5.md`  
Cập nhật lần cuối: 2026-11-30 21:37 (+07)

> Quy ước:  
> - `[x]` Đã có triển khai rõ trong code (chưa đồng nghĩa đã qua cổng nghiệm thu R*)  
> - `[ ]` Chưa hoàn tất / chưa có triển khai đầy đủ theo kế hoạch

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
- [x] B05 — Validator v2.5 (đã có module; trạng thái merge/nghiệm thu còn phụ thuộc PR) — **Owner: An**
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
- [ ] F05 — Editor trang/menu/component/binding (mới một phần, còn mục đang khóa/chờ) — **Owner: Duy Anh**
- [ ] F06 — Danh sách Builder + diff/quyền publish/runtime published config (mới một phần) — **Owner: Duy Anh**
- [ ] R03 — Nghiệm thu cổng R3 — **Owner: An điều phối** (người chứng kiến ≠ tác giả)

## R4 — Runtime nhiều app, chia sẻ, AI

- [ ] B11 — Runtime app/version/menu theo role & feature (đầy đủ theo kế hoạch) — **Owner: Dũng**
- [ ] B12 — Chia sẻ liên app (`app_shares`) + guard/audit/revoke — **Owner: Dũng**
- [x] B13a — AI index nền (FTS/pgvector/worker nội bộ) — **Owner: An**
- [ ] B13b — API hỏi đáp AI (citation/no_evidence/unavailable) hoàn chỉnh — **Owner: An**
- [ ] B13c — `SharedSourceResolver` thật nối ACL/share — **Owner: Dũng**
- [ ] F07 — App switcher/runtime shell theo B11 — **Owner: Duy Anh**
- [ ] F08 — UI cấu hình share + ghi chú nguồn chia sẻ — **Owner: Duy Anh**
- [ ] F09 — UI trợ lý AI theo quyền/nguồn thật — **Owner: Duy Anh**
- [ ] R04 — Nghiệm thu cổng R4 — **Owner: An điều phối** (người chứng kiến ≠ tác giả)

## R5 — Regression, phát hành, go/no-go

- [ ] B14a — Automation smoke API + kiểm tra license/model — **Owner: An**
- [ ] B14b — Backup/restore + restart/reconcile — **Owner: Dũng**
- [ ] F10 — Web regression full (không còn mock/toast ở đường demo) — **Owner: Duy Anh**
- [ ] R05 — Ma trận nghiệm thu cuối + biên bản go/no-go — **Owner: An điều phối**
