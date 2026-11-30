# Checklist đối chiếu kế hoạch triển khai v2.5

Nguồn đối chiếu: `docs/delivery/ke-hoach-trien-khai-chi-tiet-v2.5.md`  
Cập nhật lần cuối: 2026-11-30 21:37 (+07)

> Quy ước:  
> - `[x]` Đã có triển khai rõ trong code (chưa đồng nghĩa đã qua cổng nghiệm thu R*)  
> - `[ ]` Chưa hoàn tất / chưa có triển khai đầy đủ theo kế hoạch

## R0 — Lõi an toàn

- [x] B00 — Compose/migration/smoke lõi (mức triển khai kỹ thuật)
- [x] B01 — Audit service
- [x] B02 — File/ClamAV/quarantine
- [x] F00 — Luồng đăng nhập/tenant switch/error client
- [ ] R00 — Biên bản nghiệm thu cổng R0 với bằng chứng đầy đủ

## R1 — Catalog, ACL, hợp đồng

- [x] B03 — ACL theo app + cấp/thu hồi role app
- [x] B03a — Quyền tệp theo app/record
- [x] B04 — Catalog features/presets API
- [x] B05 — Validator v2.5 (đã có module; trạng thái merge/nghiệm thu còn phụ thuộc PR)
- [x] F01 — Adapter/types catalog-draft-app list
- [x] F02 — UI chọn chức năng/preset
- [ ] R01 — Nghiệm thu cổng R1

## R2 — Hai lát cắt nghiệp vụ

- [x] B06a — Foundation (`FeatureModule`, idempotency/version nền)
- [x] B06b — Migration ERP
- [x] B06c — Migration CRM
- [x] B07 — ERP flow (materials → purchase requests → workflow → receipts/stock)
- [x] B08 — CRM flow (customers/contacts/opportunities/advance)
- [x] F03 — Renderer/components runtime theo schema
- [x] F04 — Nối API nghiệp vụ cho runtime (đã có adapter + route mapping)
- [ ] R02 — Nghiệm thu cổng R2 (Gateway/Web E2E đầy đủ)

## R3 — Builder, preview, publish, version

- [x] B09 — API draft/list apps v2.5
- [x] B10 — Preview/publish/reconcile API
- [ ] F05 — Editor trang/menu/component/binding (mới một phần, còn mục đang khóa/chờ)
- [ ] F06 — Danh sách Builder + diff/quyền publish/runtime published config (mới một phần)
- [ ] R03 — Nghiệm thu cổng R3

## R4 — Runtime nhiều app, chia sẻ, AI

- [ ] B11 — Runtime app/version/menu theo role & feature (đầy đủ theo kế hoạch)
- [ ] B12 — Chia sẻ liên app (`app_shares`) + guard/audit/revoke
- [x] B13a — AI index nền (FTS/pgvector/worker nội bộ)
- [ ] B13b — API hỏi đáp AI (citation/no_evidence/unavailable) hoàn chỉnh
- [ ] B13c — `SharedSourceResolver` thật nối ACL/share
- [ ] F07 — App switcher/runtime shell theo B11
- [ ] F08 — UI cấu hình share + ghi chú nguồn chia sẻ
- [ ] F09 — UI trợ lý AI theo quyền/nguồn thật
- [ ] R04 — Nghiệm thu cổng R4

## R5 — Regression, phát hành, go/no-go

- [ ] B14a — Automation smoke API + kiểm tra license/model
- [ ] B14b — Backup/restore + restart/reconcile
- [ ] F10 — Web regression full (không còn mock/toast ở đường demo)
- [ ] R05 — Ma trận nghiệm thu cuối + biên bản go/no-go

