/*
 * Copyright 2026 DigiX Lab
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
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
