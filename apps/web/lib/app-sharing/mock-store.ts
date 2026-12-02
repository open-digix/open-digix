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

import "server-only";
import { randomUUID } from "node:crypto";
import type {
  AppShare,
  CreateAppShareInput,
  IncomingAppShare,
  SharedMaterialRecord,
  SharedMaterialSummary,
  UpdateAppShareInput,
  UpdateSharedNoteInput,
} from "./types";
import { APP_SHARE_ROLE_REGEX, APP_SHARE_UUID_REGEX } from "./types";

interface TenantShareStore {
  shares: Map<string, AppShare>;
  materials: Map<string, SharedMaterialRecord>;
}

declare global {
  var __DIGIX_MOCK_APP_SHARES__: Map<string, TenantShareStore> | undefined;
}

const shareStore: Map<string, TenantShareStore> =
  globalThis.__DIGIX_MOCK_APP_SHARES__ ?? new Map<string, TenantShareStore>();

globalThis.__DIGIX_MOCK_APP_SHARES__ = shareStore;

export const MOCK_SHARE_MATERIALS_SEED: readonly SharedMaterialRecord[] = [
  {
    id: "m1000000-0000-4000-8000-000000000001".replace("m", "d"),
    sku: "THEP-H150",
    name: "Thép hình H150x150 tiêu chuẩn (MẪU THỬ)",
    unit: "Cây",
    note: "Giao theo bó 10 cây, kiểm tra chứng chỉ CO/CQ",
    version: 1,
  },
  {
    id: "d1000000-0000-4000-8000-000000000002",
    sku: "XM-PCB40",
    name: "Xi măng PCB40 bao 50kg (MẪU THỬ)",
    unit: "Bao",
    note: "Bảo quản nơi khô ráo, tồn kho tối thiểu 200 bao",
    version: 1,
  },
  {
    id: "d1000000-0000-4000-8000-000000000003",
    sku: "DAY-CADIVI-25",
    name: "Dây cáp điện Cadivi 2.5mm2 (MẪU THỬ)",
    unit: "Cuộn",
    note: "Cuộn 100m, màu đỏ/xanh theo yêu cầu thi công",
    version: 1,
  },
  {
    id: "d1000000-0000-4000-8000-000000000004",
    sku: "ONG-HDPE-63",
    name: "Ống nhựa HDPE D63 PN10 (MẪU THỬ)",
    unit: "Mét",
    note: "Phù hợp cấp nước công trình dân dụng",
    version: 1,
  },
];

function createHttpError(status: number, code: string, message: string): Error {
  const err = new Error(message);
  (err as unknown as { status: number; code: string }).status = status;
  (err as unknown as { code: string }).code = code;
  return err;
}

function initTenantShareStore(tenantId: string): TenantShareStore {
  let store = shareStore.get(tenantId);
  if (!store) {
    const materials = new Map<string, SharedMaterialRecord>();
    for (const item of MOCK_SHARE_MATERIALS_SEED) {
      materials.set(item.id, { ...item, updatedAt: new Date(Date.now() - 3600000).toISOString() });
    }

    const shares = new Map<string, AppShare>();
    // Seed 1 chia sẻ mẫu giữa 2 ứng dụng đã xuất bản (Vật tư và mua hàng -> Khách hàng của đội kinh doanh)
    const now = new Date(Date.now() - 1800000).toISOString();
    const seedShareId = "e1000000-0000-4000-8000-000000000001";
    shares.set(seedShareId, {
      id: seedShareId,
      tenantId,
      sourceApplicationId: "11111111-1111-4111-8111-111111111111",
      targetApplicationId: "22222222-2222-4222-8222-222222222222",
      resourceType: "materials",
      allowedActions: ["read", "write"],
      writeActions: ["update_note"],
      recordScope: {
        type: "ids",
        ids: [
          "d1000000-0000-4000-8000-000000000001",
          "d1000000-0000-4000-8000-000000000002",
        ],
      },
      targetRoles: ["sales"],
      status: "active",
      revision: 1,
      createdByMembershipId: "mock-membership-seed",
      approvedByMembershipId: "mock-membership-seed",
      createdAt: now,
      updatedAt: now,
      revokedAt: null,
    });

    store = { shares, materials };
    shareStore.set(tenantId, store);
  }
  return store;
}

export function listMockMaterialsForSharing(tenantId: string): SharedMaterialRecord[] {
  const store = initTenantShareStore(tenantId);
  return [...store.materials.values()].map((m) => ({ ...m }));
}

export function getMockShareById(
  tenantId: string,
  shareId: string,
): AppShare | null {
  const store = initTenantShareStore(tenantId);
  const found = store.shares.get(shareId);
  return found ? structuredClone(found) : null;
}

export function listMockShares(tenantId: string, sourceAppId: string): AppShare[] {
  const store = initTenantShareStore(tenantId);
  return [...store.shares.values()]
    .filter((s) => s.sourceApplicationId === sourceAppId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((s) => structuredClone(s));
}

export function listMockIncomingShares(
  tenantId: string,
  targetAppId: string,
  resolveSourceAppName?: (sourceApplicationId: string) => string | undefined,
): IncomingAppShare[] {
  const store = initTenantShareStore(tenantId);
  return [...store.shares.values()]
    .filter(
      (s) =>
        s.targetApplicationId === targetAppId &&
        s.status === "active",
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((s) => {
      const recordSummaries: SharedMaterialSummary[] = [];
      for (const recordId of s.recordScope.ids) {
        const mat = store.materials.get(recordId);
        if (mat) {
          recordSummaries.push({
            id: mat.id,
            sku: mat.sku,
            name: mat.name,
            unit: mat.unit,
            note: mat.note ?? null,
            version: mat.version,
          });
        }
      }
      return {
        shareId: s.id,
        sourceApplicationId: s.sourceApplicationId,
        sourceApplicationName:
          resolveSourceAppName?.(s.sourceApplicationId) || "Ứng dụng nguồn",
        resourceType: s.resourceType,
        allowedActions: [...s.allowedActions],
        writeActions: [...s.writeActions],
        recordScope: {
          type: "ids",
          ids: [...s.recordScope.ids],
        },
        revision: s.revision,
        recordSummaries,
      };
    });
}

function validateMutationFields(
  store: TenantShareStore,
  input: {
    allowedActions: ("read" | "write")[];
    writeActions?: string[];
    recordIds: string[];
    targetRoles: string[];
  },
) {
  if (!input.recordIds || input.recordIds.length === 0) {
    throw createHttpError(
      400,
      "INVALID_APP_SHARE_INPUT",
      "Cần chọn ít nhất một vật tư để chia sẻ.",
    );
  }
  for (const id of input.recordIds) {
    if (!APP_SHARE_UUID_REGEX.test(id)) {
      throw createHttpError(
        400,
        "INVALID_APP_SHARE_INPUT",
        "Mã vật tư không đúng định dạng UUID.",
      );
    }
    if (!store.materials.has(id)) {
      throw createHttpError(
        422,
        "APP_SHARE_RECORD_SCOPE_INVALID",
        "Một hoặc nhiều vật tư không thuộc phạm vi của ứng dụng nguồn.",
      );
    }
  }
  if (!input.targetRoles || input.targetRoles.length === 0) {
    throw createHttpError(
      400,
      "INVALID_APP_SHARE_INPUT",
      "Cần chọn ít nhất một vai trò đích.",
    );
  }
  for (const r of input.targetRoles) {
    if (!APP_SHARE_ROLE_REGEX.test(r.trim().toLowerCase())) {
      throw createHttpError(
        400,
        "INVALID_APP_SHARE_INPUT",
        `Mã vai trò đích "${r}" không hợp lệ.`,
      );
    }
  }
  const allowsWrite = input.allowedActions.includes("write");
  const writeActions = allowsWrite ? ["update_note"] : [];
  return {
    allowedActions: allowsWrite ? (["read", "write"] as const) : (["read"] as const),
    writeActions,
    recordIds: [...new Set(input.recordIds)],
    targetRoles: [...new Set(input.targetRoles.map((r) => r.trim().toLowerCase()))],
  };
}

export function createMockShare(
  tenantId: string,
  membershipId: string,
  input: CreateAppShareInput,
): AppShare {
  const store = initTenantShareStore(tenantId);
  if (input.sourceAppId === input.targetAppId) {
    throw createHttpError(
      400,
      "INVALID_APP_SHARE_INPUT",
      "Ứng dụng đích phải khác ứng dụng nguồn.",
    );
  }
  const parsed = validateMutationFields(store, input);
  const now = new Date().toISOString();
  const share: AppShare = {
    id: randomUUID(),
    tenantId,
    sourceApplicationId: input.sourceAppId,
    targetApplicationId: input.targetAppId,
    resourceType: "materials",
    allowedActions: [...parsed.allowedActions],
    writeActions: parsed.writeActions,
    recordScope: { type: "ids", ids: parsed.recordIds },
    targetRoles: parsed.targetRoles,
    status: "active",
    revision: 1,
    createdByMembershipId: membershipId,
    approvedByMembershipId: membershipId,
    createdAt: now,
    updatedAt: now,
    revokedAt: null,
  };
  store.shares.set(share.id, share);
  return structuredClone(share);
}

export function updateMockShare(
  tenantId: string,
  shareId: string,
  input: UpdateAppShareInput,
): AppShare {
  const store = initTenantShareStore(tenantId);
  const existing = store.shares.get(shareId);
  if (!existing) {
    throw createHttpError(404, "APP_SHARE_NOT_FOUND", "Không tìm thấy liên kết chia sẻ.");
  }
  if (existing.status === "revoked") {
    throw createHttpError(
      409,
      "APP_SHARE_ALREADY_REVOKED",
      "Liên kết chia sẻ đã bị thu hồi và không thể chỉnh sửa.",
    );
  }
  if (existing.revision !== input.expectedRevision) {
    throw createHttpError(
      409,
      "APP_SHARE_REVISION_CONFLICT",
      "Liên kết chia sẻ đã bị sửa ở nơi khác. Vui lòng tải lại.",
    );
  }

  const parsed = validateMutationFields(store, input);
  const updated: AppShare = {
    ...existing,
    allowedActions: [...parsed.allowedActions],
    writeActions: parsed.writeActions,
    recordScope: { type: "ids", ids: parsed.recordIds },
    targetRoles: parsed.targetRoles,
    revision: existing.revision + 1,
    updatedAt: new Date().toISOString(),
  };
  store.shares.set(shareId, updated);
  return structuredClone(updated);
}

export function revokeMockShare(
  tenantId: string,
  shareId: string,
  expectedRevision: number,
): AppShare {
  const store = initTenantShareStore(tenantId);
  const existing = store.shares.get(shareId);
  if (!existing) {
    throw createHttpError(404, "APP_SHARE_NOT_FOUND", "Không tìm thấy liên kết chia sẻ.");
  }
  if (existing.revision !== expectedRevision) {
    throw createHttpError(
      409,
      "APP_SHARE_REVISION_CONFLICT",
      "Liên kết chia sẻ đã thay đổi ở nơi khác. Vui lòng tải lại.",
    );
  }
  const now = new Date().toISOString();
  const revoked: AppShare = {
    ...existing,
    status: "revoked",
    revision: existing.revision + 1,
    updatedAt: now,
    revokedAt: now,
  };
  store.shares.set(shareId, revoked);
  return structuredClone(revoked);
}

export function readMockSharedMaterial(
  tenantId: string,
  targetAppId: string,
  shareId: string,
  recordId: string,
): SharedMaterialRecord {
  const store = initTenantShareStore(tenantId);
  const share = store.shares.get(shareId);
  if (
    !share ||
    share.status !== "active" ||
    share.targetApplicationId !== targetAppId ||
    !share.recordScope.ids.includes(recordId) ||
    !share.allowedActions.includes("read")
  ) {
    throw createHttpError(
      404,
      "SHARED_RESOURCE_NOT_FOUND",
      "Dữ liệu không còn được chia sẻ hoặc ngoài phạm vi truy cập.",
    );
  }
  const material = store.materials.get(recordId);
  if (!material) {
    throw createHttpError(
      404,
      "SHARED_RESOURCE_NOT_FOUND",
      "Không tìm thấy vật tư được chia sẻ.",
    );
  }
  return { ...material };
}

export function updateMockSharedNote(
  tenantId: string,
  targetAppId: string,
  shareId: string,
  recordId: string,
  input: UpdateSharedNoteInput,
): SharedMaterialRecord {
  const store = initTenantShareStore(tenantId);
  const share = store.shares.get(shareId);
  if (
    !share ||
    share.status !== "active" ||
    share.targetApplicationId !== targetAppId ||
    !share.recordScope.ids.includes(recordId) ||
    !share.allowedActions.includes("write") ||
    !share.writeActions.includes("update_note")
  ) {
    throw createHttpError(
      404,
      "SHARED_RESOURCE_NOT_FOUND",
      "Dữ liệu không còn được chia sẻ hoặc không cho phép sửa ghi chú.",
    );
  }
  const material = store.materials.get(recordId);
  if (!material) {
    throw createHttpError(
      404,
      "SHARED_RESOURCE_NOT_FOUND",
      "Không tìm thấy vật tư được chia sẻ.",
    );
  }
  if (material.version !== input.expectedVersion) {
    throw createHttpError(
      409,
      "VERSION_CONFLICT",
      "Ghi chú đã bị sửa ở nơi khác. Vui lòng tải lại để xem nội dung mới nhất.",
    );
  }
  const updated: SharedMaterialRecord = {
    ...material,
    note: input.note,
    version: material.version + 1,
    updatedAt: new Date().toISOString(),
  };
  store.materials.set(recordId, updated);
  return { ...updated };
}
