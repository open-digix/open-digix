/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const ERP_SEED_SLUGS = new Set([
  "11111111-1111-4111-8111-111111111111",
  "erp-a",
  "erp",
]);

const CRM_SEED_SLUGS = new Set([
  "22222222-2222-4222-8222-222222222222",
  "crm-a",
  "crm",
]);

export function isErpSeedSlug(appId: string): boolean {
  return ERP_SEED_SLUGS.has(appId);
}

export function isCrmSeedSlug(appId: string): boolean {
  return CRM_SEED_SLUGS.has(appId);
}

/**
 * Xác định targetAppId gửi xuống API dữ liệu nghiệp vụ cho runtime:
 * - Xem trước (isApiMode=false): dùng runtimeAppId từ snapshot.
 * - Chế độ API: chỉ đổi sang RUNTIME_ERP_APP_ID / RUNTIME_CRM_APP_ID đối với slug mẫu;
 *   các UUID ứng dụng thật tạo từ Builder luôn giữ nguyên appId của chính nó.
 */
export function resolveRuntimeTargetAppId(params: {
  appId: string;
  runtimeAppId: string;
  isApiMode: boolean;
  erpAppId?: string;
  crmAppId?: string;
}): string {
  const { appId, runtimeAppId, isApiMode, erpAppId, crmAppId } = params;
  if (!isApiMode) {
    return runtimeAppId;
  }
  if (isErpSeedSlug(appId)) {
    return erpAppId?.trim() || appId;
  }
  if (isCrmSeedSlug(appId)) {
    return crmAppId?.trim() || appId;
  }
  return appId;
}
