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
import { apiCall, ApiError, getTenantContext } from "../api/server";
import {
  getAppConfigApiMode,
  getDraft,
  getPublishedVersion,
  getRuntime,
  listApps,
} from "../app-config/client";
import { hasMockAppRole } from "../app-config/mock-store";
import type {
  AppShare,
  CreateAppShareInput,
  IncomingAppShare,
  ListIncomingSharesResult,
  SharedMaterialRecord,
  SharedMaterialSummary,
  TargetAppRoleInfo,
  TargetAppSharingPrerequisites,
  UpdateAppShareInput,
  UpdateSharedNoteInput,
} from "./types";
import {
  APP_SHARE_UUID_REGEX,
  EXCLUDED_TARGET_SHARE_ROLES,
} from "./types";
import {
  createMockShare,
  getMockShareById,
  listMockIncomingShares,
  listMockMaterialsForSharing,
  listMockShares,
  readMockSharedMaterial,
  revokeMockShare,
  updateMockShare,
  updateMockSharedNote,
} from "./mock-store";

export function assertValidShareUuid(value: string, label = "Mã định danh"): string {
  const trimmed = (value || "").trim();
  if (!APP_SHARE_UUID_REGEX.test(trimmed)) {
    throw new ApiError(
      400,
      "INVALID_APP_SHARE_INPUT",
      `${label} không đúng định dạng UUID.`,
      undefined,
      undefined,
      "unprocessable",
    );
  }
  return trimmed;
}

async function getRequiredTenantAndMembership(): Promise<{
  tenantId: string;
  membershipId: string;
  roles: readonly string[];
}> {
  const ctx = await getTenantContext();
  if (!ctx?.currentTenant?.id) {
    if (getAppConfigApiMode() === "mock") {
      return {
        tenantId: "mock-tenant-default",
        membershipId: "mock-membership-default",
        roles: [],
      };
    }
    throw new ApiError(401, "UNAUTHENTICATED", "Yêu cầu đăng nhập và chọn doanh nghiệp.");
  }
  return {
    tenantId: ctx.currentTenant.id,
    membershipId: ctx.currentMembership?.id || "mock-membership-default",
    roles: ctx.roles ?? [],
  };
}

function assertMockShareManagePermission(
  tenantId: string,
  sourceAppId: string,
  membershipId: string,
  tenantRoles: readonly string[],
): void {
  const hasAppPublisher = hasMockAppRole(tenantId, sourceAppId, membershipId, "publisher");
  const hasTenantPublisher = tenantRoles.includes("publisher");
  if (!hasAppPublisher && !hasTenantPublisher) {
    throw new ApiError(
      403,
      "SHARE_APPROVAL_REQUIRED",
      "Bạn không có quyền quản lý chia sẻ của ứng dụng này.",
    );
  }
}

/**
 * Chuẩn hóa thông báo lỗi tiếng Việt từ hợp đồng B12 (400 / 403 / 404 / 409 / 422 / 5xx).
 */
export function mapAppShareErrorVi(
  err: unknown,
  fallback = "Không thể thực hiện thao tác chia sẻ. Vui lòng thử lại.",
): { status?: number; code: string; message: string } {
  const obj = err as { status?: number; code?: string; message?: string };
  const status = obj?.status;
  const code = obj?.code || "APP_SHARE_ERROR";

  if (status === 400 || code === "INVALID_APP_SHARE_INPUT") {
    return {
      status: 400,
      code: "INVALID_APP_SHARE_INPUT",
      message:
        "Dữ liệu chia sẻ chưa hợp lệ. Vui lòng kiểm tra ứng dụng đích, vật tư, vai trò và quyền.",
    };
  }
  if (
    status === 403 ||
    code === "SHARE_APPROVAL_REQUIRED" ||
    code === "APP_SHARE_TARGET_ROLE_REQUIRED" ||
    code === "FORBIDDEN"
  ) {
    return {
      status: 403,
      code,
      message:
        code === "APP_SHARE_TARGET_ROLE_REQUIRED"
          ? "Vai trò hiện tại của bạn không nằm trong danh sách được phép truy cập dữ liệu chia sẻ này."
          : "Bạn không có quyền quản lý chia sẻ của ứng dụng này.",
    };
  }
  if (
    status === 404 ||
    code === "SHARED_RESOURCE_NOT_FOUND" ||
    code === "APP_SHARE_NOT_FOUND" ||
    code === "APP_SHARE_TARGET_NOT_FOUND"
  ) {
    return {
      status: 404,
      code,
      message:
        code === "APP_SHARE_TARGET_NOT_FOUND"
          ? "Không tìm thấy ứng dụng đích trong doanh nghiệp."
          : "Dữ liệu không còn được chia sẻ",
    };
  }
  if (
    status === 409 ||
    code === "APP_SHARE_REVISION_CONFLICT" ||
    code === "VERSION_CONFLICT" ||
    code === "CONCURRENCY_CONFLICT" ||
    code === "APP_SHARE_ALREADY_REVOKED"
  ) {
    return {
      status: 409,
      code,
      message:
        code === "VERSION_CONFLICT"
          ? "Ghi chú đã bị sửa ở nơi khác. Vui lòng tải lại để xem nội dung mới nhất."
          : code === "APP_SHARE_ALREADY_REVOKED"
            ? "Liên kết chia sẻ đã bị thu hồi ở nơi khác. Vui lòng tải lại."
            : "Cấu hình chia sẻ đã bị sửa ở nơi khác. Vui lòng tải lại để tránh ghi đè.",
    };
  }
  if (status === 422 || code === "APP_SHARE_RECORD_SCOPE_INVALID") {
    return {
      status: 422,
      code: "APP_SHARE_RECORD_SCOPE_INVALID",
      message:
        "Một hoặc nhiều vật tư nằm ngoài phạm vi của ứng dụng nguồn. Vui lòng chọn lại.",
    };
  }
  if (status && status >= 500) {
    return { status, code, message: fallback };
  }
  return { status, code, message: fallback };
}

/**
 * GET /v1/app-shares?appId=<sourceAppId>
 */
export async function listShares(sourceAppId: string): Promise<AppShare[]> {
  const { tenantId } = await getRequiredTenantAndMembership();
  const validSourceId = assertValidShareUuid(sourceAppId, "Mã ứng dụng nguồn");

  if (getAppConfigApiMode() === "api") {
    const res = await apiCall<AppShare[] | { items?: AppShare[] }>(
      `/v1/app-shares?appId=${encodeURIComponent(validSourceId)}`,
    );
    if (Array.isArray(res)) return res;
    return Array.isArray(res?.items) ? res.items : [];
  }

  return listMockShares(tenantId, validSourceId);
}

/**
 * POST /v1/app-shares
 */
export async function createShare(input: CreateAppShareInput): Promise<AppShare> {
  const { tenantId, membershipId, roles } = await getRequiredTenantAndMembership();
  const validSourceId = assertValidShareUuid(input.sourceAppId, "Mã ứng dụng nguồn");
  const validTargetId = assertValidShareUuid(input.targetAppId, "Mã ứng dụng đích");
  const recordIds = input.recordIds.map((id) =>
    assertValidShareUuid(id, "Mã vật tư"),
  );
  const allowsWrite = input.allowedActions.includes("write");

  if (getAppConfigApiMode() === "api") {
    const body: Record<string, unknown> = {
      sourceAppId: validSourceId,
      targetAppId: validTargetId,
      resourceType: input.resourceType ?? "materials",
      allowedActions: allowsWrite ? ["read", "write"] : ["read"],
      recordScope: {
        type: "ids",
        ids: recordIds,
      },
      targetRoles: input.targetRoles,
    };
    // Hợp đồng B12 app-share.input.ts chỉ chấp nhận writeActions không rỗng khi có quyền write
    if (allowsWrite) {
      body.writeActions =
        input.writeActions && input.writeActions.length > 0
          ? input.writeActions
          : ["update_note"];
    }
    return apiCall<AppShare>("/v1/app-shares", {
      method: "POST",
      body,
    });
  }

  assertMockShareManagePermission(tenantId, validSourceId, membershipId, roles);
  return createMockShare(tenantId, membershipId, {
    ...input,
    sourceAppId: validSourceId,
    targetAppId: validTargetId,
    recordIds,
  });
}

/**
 * PATCH /v1/app-shares/:shareId
 */
export async function updateShare(
  shareId: string,
  input: UpdateAppShareInput,
): Promise<AppShare> {
  const { tenantId, membershipId, roles } = await getRequiredTenantAndMembership();
  const validShareId = assertValidShareUuid(shareId, "Mã chia sẻ");
  const recordIds = input.recordIds.map((id) =>
    assertValidShareUuid(id, "Mã vật tư"),
  );
  const allowsWrite = input.allowedActions.includes("write");

  if (getAppConfigApiMode() === "api") {
    const body: Record<string, unknown> = {
      resourceType: input.resourceType ?? "materials",
      allowedActions: allowsWrite ? ["read", "write"] : ["read"],
      recordScope: {
        type: "ids",
        ids: recordIds,
      },
      targetRoles: input.targetRoles,
      expectedRevision: input.expectedRevision,
    };
    if (allowsWrite) {
      body.writeActions =
        input.writeActions && input.writeActions.length > 0
          ? input.writeActions
          : ["update_note"];
    }
    return apiCall<AppShare>(`/v1/app-shares/${encodeURIComponent(validShareId)}`, {
      method: "PATCH",
      body,
    });
  }

  const existing = getMockShareById(tenantId, validShareId);
  if (existing) {
    assertMockShareManagePermission(
      tenantId,
      existing.sourceApplicationId,
      membershipId,
      roles,
    );
  }
  return updateMockShare(tenantId, validShareId, {
    ...input,
    recordIds,
  });
}

/**
 * POST /v1/app-shares/:shareId/revoke
 */
export async function revokeShare(
  shareId: string,
  expectedRevision: number,
): Promise<AppShare> {
  const { tenantId, membershipId, roles } = await getRequiredTenantAndMembership();
  const validShareId = assertValidShareUuid(shareId, "Mã chia sẻ");

  if (getAppConfigApiMode() === "api") {
    return apiCall<AppShare>(
      `/v1/app-shares/${encodeURIComponent(validShareId)}/revoke`,
      {
        method: "POST",
        body: { expectedRevision },
      },
    );
  }

  const existing = getMockShareById(tenantId, validShareId);
  if (existing) {
    assertMockShareManagePermission(
      tenantId,
      existing.sourceApplicationId,
      membershipId,
      roles,
    );
  }
  return revokeMockShare(tenantId, validShareId, expectedRevision);
}

/**
 * GET /v1/apps/:targetAppId/shares/:shareId/records/:recordId
 */
export async function readSharedMaterial(
  targetAppId: string,
  shareId: string,
  recordId: string,
): Promise<SharedMaterialRecord> {
  const { tenantId } = await getRequiredTenantAndMembership();
  const validTargetId = assertValidShareUuid(targetAppId, "Mã ứng dụng đích");
  const validShareId = assertValidShareUuid(shareId, "Mã chia sẻ");
  const validRecordId = assertValidShareUuid(recordId, "Mã vật tư");

  if (getAppConfigApiMode() === "api") {
    return apiCall<SharedMaterialRecord>(
      `/v1/apps/${encodeURIComponent(validTargetId)}/shares/${encodeURIComponent(validShareId)}/records/${encodeURIComponent(validRecordId)}`,
    );
  }

  return readMockSharedMaterial(tenantId, validTargetId, validShareId, validRecordId);
}

/**
 * POST /v1/apps/:targetAppId/shares/:shareId/records/:recordId/actions/update_note
 */
export async function updateSharedNote(
  targetAppId: string,
  shareId: string,
  recordId: string,
  input: UpdateSharedNoteInput,
): Promise<SharedMaterialRecord> {
  const { tenantId } = await getRequiredTenantAndMembership();
  const validTargetId = assertValidShareUuid(targetAppId, "Mã ứng dụng đích");
  const validShareId = assertValidShareUuid(shareId, "Mã chia sẻ");
  const validRecordId = assertValidShareUuid(recordId, "Mã vật tư");
  const idempotencyKey = (input.idempotencyKey || "").trim() || randomUUID();

  if (getAppConfigApiMode() === "api") {
    return apiCall<SharedMaterialRecord>(
      `/v1/apps/${encodeURIComponent(validTargetId)}/shares/${encodeURIComponent(validShareId)}/records/${encodeURIComponent(validRecordId)}/actions/update_note`,
      {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKey,
        },
        body: {
          note: input.note,
          expectedVersion: input.expectedVersion,
        },
      },
    );
  }

  return updateMockSharedNote(tenantId, validTargetId, validShareId, validRecordId, {
    ...input,
    idempotencyKey,
  });
}

interface RawIncomingShareItem {
  shareId?: string;
  id?: string;
  sourceApplicationId?: string;
  sourceApplicationName?: string;
  resourceType?: string;
  allowedActions?: ("read" | "write")[];
  writeActions?: string[];
  recordScope?: { type?: "ids"; ids?: string[] };
  revision?: number;
  recordSummaries?: SharedMaterialSummary[];
}

function normalizeIncomingShare(raw: RawIncomingShareItem): IncomingAppShare {
  const shareId = raw.shareId || raw.id || "";
  const ids = Array.isArray(raw.recordScope?.ids) ? raw.recordScope.ids : [];
  const recordSummaries: SharedMaterialSummary[] = Array.isArray(raw.recordSummaries)
    ? raw.recordSummaries.map((item) => ({
        id: item.id,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        note: item.note ?? null,
        version: typeof item.version === "number" ? item.version : 1,
      }))
    : [];

  return {
    shareId,
    sourceApplicationId: raw.sourceApplicationId || "",
    sourceApplicationName: raw.sourceApplicationName || "Ứng dụng nguồn",
    resourceType: raw.resourceType || "materials",
    allowedActions: Array.isArray(raw.allowedActions) ? raw.allowedActions : ["read"],
    writeActions: Array.isArray(raw.writeActions) ? raw.writeActions : [],
    recordScope: { type: "ids", ids },
    revision: typeof raw.revision === "number" ? raw.revision : 1,
    recordSummaries,
  };
}

/**
 * GET /v1/apps/:targetAppId/incoming-shares
 * Chế độ API: gọi route thật của B12 (#137), chuẩn hóa cả mảng trực tiếp hoặc `{ items }`.
 * Chế độ mẫu: đọc từ mock store cùng cấu trúc #137.
 */
export async function listIncomingShares(
  targetAppId: string,
): Promise<ListIncomingSharesResult> {
  const { tenantId } = await getRequiredTenantAndMembership();
  const validTargetId = assertValidShareUuid(targetAppId, "Mã ứng dụng đích");

  if (getAppConfigApiMode() === "api") {
    const res = await apiCall<
      RawIncomingShareItem[] | { items?: RawIncomingShareItem[] }
    >(`/v1/apps/${encodeURIComponent(validTargetId)}/incoming-shares`);
    const rawItems = Array.isArray(res)
      ? res
      : Array.isArray(res?.items)
        ? res.items
        : [];

    return {
      isMock: false,
      items: rawItems
        .map(normalizeIncomingShare)
        .filter((item) => Boolean(item.shareId)),
    };
  }

  let appNameById = new Map<string, string>();
  try {
    const apps = await listApps();
    appNameById = new Map(apps.map((a) => [a.appId, a.name]));
  } catch {
    // Fallback to generic label
  }

  const items = listMockIncomingShares(tenantId, validTargetId, (id) =>
    appNameById.get(id),
  );

  return {
    isMock: true,
    items,
  };
}

function extractTargetPrerequisites(
  appId: string,
  def: {
    features?: Array<string | { id: string }>;
    roles?: Array<{ id?: string; name?: string; permissions?: string[] }>;
  },
): TargetAppSharingPrerequisites {
  const hasMaterialsFeature = Array.isArray(def.features)
    ? def.features.some((f) =>
        typeof f === "string" ? f === "erp.materials" : f?.id === "erp.materials",
      )
    : false;

  const seen = new Set<string>();
  const roles: TargetAppRoleInfo[] = [];
  if (Array.isArray(def.roles)) {
    for (const r of def.roles) {
      const id = (r?.id || "").trim().toLowerCase();
      if (!id || EXCLUDED_TARGET_SHARE_ROLES.has(id) || seen.has(id)) continue;
      seen.add(id);
      roles.push({
        id,
        name: r.name,
        permissions: Array.isArray(r.permissions) ? [...r.permissions] : [],
      });
    }
  }

  return { appId, hasMaterialsFeature, roles };
}

/**
 * Đọc định nghĩa bản nháp hoặc bản xuất bản của ứng dụng đích để gợi ý vai trò đích
 * (loại bỏ designer/publisher) và kiểm tra điều kiện bật `erp.materials` + quyền vai trò.
 */
export async function inspectTargetAppForSharing(
  targetAppId: string,
): Promise<TargetAppSharingPrerequisites | null> {
  const validTargetId = assertValidShareUuid(targetAppId, "Mã ứng dụng đích");

  // Ưu tiên bản nháp mới nhất (nếu có quyền builder)
  try {
    const draft = await getDraft(validTargetId);
    if (draft?.definition) {
      return extractTargetPrerequisites(validTargetId, draft.definition);
    }
  } catch {
    // Thử bản đã xuất bản
  }

  try {
    const published = await getPublishedVersion(validTargetId, 1);
    const def =
      (published as unknown as { definition?: { features?: Array<string | { id: string }>; roles?: Array<{ id?: string; name?: string; permissions?: string[] }> } })
        ?.definition ??
      (published as unknown as { features?: Array<string | { id: string }>; roles?: Array<{ id?: string; name?: string; permissions?: string[] }> });
    if (def && (Array.isArray(def.features) || Array.isArray(def.roles))) {
      return extractTargetPrerequisites(validTargetId, def);
    }
  } catch {
    // Thử runtime
  }

  try {
    const runtime = await getRuntime(validTargetId);
    if (runtime) {
      return extractTargetPrerequisites(validTargetId, runtime);
    }
  } catch {
    // Không đọc được định nghĩa app đích
  }

  return null;
}

/**
 * Tải danh sách vật tư của ứng dụng nguồn để chọn phạm vi chia sẻ.
 */
export async function listSourceMaterialsForSharing(
  sourceAppId: string,
): Promise<SharedMaterialRecord[]> {
  const { tenantId } = await getRequiredTenantAndMembership();
  const validSourceId = assertValidShareUuid(sourceAppId, "Mã ứng dụng nguồn");

  if (getAppConfigApiMode() === "api") {
    const res = await apiCall<
      SharedMaterialRecord[] | { items?: SharedMaterialRecord[] }
    >(`/v1/apps/${encodeURIComponent(validSourceId)}/materials`);
    if (Array.isArray(res)) return res;
    return Array.isArray(res?.items) ? res.items : [];
  }

  return listMockMaterialsForSharing(tenantId);
}
