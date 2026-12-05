# AI data scope backfill va rollback

Tai lieu nay di kem migration `0015_application_data_scope`.

## Muc tieu

- So huu du lieu nghiep vu theo `tenant_id + application_id`.
- Giu `application_version_id` trong giai doan tuong thich de khong pha foreign key va workflow cu.
- Cho runtime doc du lieu cu xuyen cac version da tao trong cung ung dung.

## Truoc khi chay production

1. Tao backup PostgreSQL co timestamp va luu ngoai container database.
2. Chay doi soat so dong cua cac bang `business_records`, `materials`, `purchase_requests`, `purchase_request_lines`, `inventory_receipts`, `inventory_receipt_lines`, `customers`, `contacts`, `opportunities` va `opportunity_stage_events`.
3. Kiem tra tat ca `tenant_id/application_id` deu ton tai trong `applications`.
4. Chay migration trong transaction. Migration tu dong tao scope, backfill, tao trigger cho writer cu va fail neu con dong khong co `data_scope_id`.
5. Sau migration, doi soat lai so dong theo tung tenant/app va test publish version moi.

## Rollback an toan

Khong xoa cot `application_version_id` trong giai doan nay. Neu can rollback:

1. Dung runtime AI va cac worker ghi du lieu.
2. Restore backup vao database tam, doi soat count va foreign key.
3. Chuyen traffic ve database da restore sau khi smoke test API/Gateway.
4. Khong tu y `DROP TABLE application_data_scopes` tren database dang co traffic; viec do chi duoc thuc hien trong migration rollback da duoc review.
5. Neu khong restore ca database, co the giu migration moi va tat adapter doc theo scope bang feature flag; cac cot version va trigger van giup writer cu tiep tuc an toan.

## Tieu chi hoan tat

- Khong co row nao thieu scope.
- Cung mot tenant/app khong bi tach theo version khi doc runtime.
- Tenant/app khac khong truy cap cheo.
- Foreign key line-to-parent va audit van doi soat duoc.
- Version moi doc duoc du lieu cu; publish/retire khong xoa du lieu.
