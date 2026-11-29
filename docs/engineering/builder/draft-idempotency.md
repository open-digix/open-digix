# Idempotency khi luu Builder Draft v2.5

Tai lieu nay bo sung hop dong cho cac endpoint ghi draft.

## Header bat buoc

Voi draft co `schemaVersion: "2.5"`, frontend phai gui:

```http
Idempotency-Key: draft-save-<unique-operation-id>
```

Key dai tu 1 den 255 ky tu. Moi thao tac ghi phai tao key moi; khi retry cung mot thao tac, frontend phai dung lai cung key va cung payload.

Ap dung cho:

- `POST /v1/apps/:appId/drafts/:version/normalize`
- `PATCH /v1/apps/:appId/drafts/:version`

Draft v1 van giu tuong thich cu; header khong bat buoc.

## Cach retry

1. Gui request voi mot `Idempotency-Key` moi.
2. Neu mang hoac timeout truoc khi nhan response, retry nguyen payload voi cung key.
3. Neu request truoc da thanh cong, API tra lai response cu va khong tao revision moi.
4. Khong dung lai key cho payload khac.

## Ma loi

| HTTP | Code | Y nghia |
| --- | --- | --- |
| 400 | `MISSING_IDEMPOTENCY_KEY` | Draft v2.5 thieu header. |
| 400 | `INVALID_IDEMPOTENCY_KEY` | Key rong hoac dai qua 255 ky tu. |
| 409 | `IDEMPOTENCY_KEY_REUSED` | Cung key nhung payload khac. |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | Request cung key dang duoc xu ly. |
| 409 | `VERSION_CONFLICT` | `lockVersion` da cu, draft da bi thay doi. |

Idempotency duoc phan biet theo tenant, app, membership, action va key. Vi vay khong duoc tu y dung chung key giua cac thao tac khac nhau.
