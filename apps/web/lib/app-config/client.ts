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
import { getTenantContext, apiCall, ApiError } from "../api/server";
import type {
  AppDraftDefinitionV25,
  AppSummary,
  RuntimeAppSummary,
  CatalogResponse,
  CreateAppRequest,
  CreateAppResponse,
  CreateDraftVersionResponse,
  DraftResponseV25,
  ManagedAppRoleResponse,
  PatchDraftRequest,
  PresetsResponse,
  PreviewDraftRequest,
  PreviewDraftResponse,
  PublishDraftRequest,
  PublishDraftResponse,
  ValidateDraftIssue,
  ValidateDraftResponse,
} from "./types";
import { sanitizeDraftDefinitionV25 } from "./issue-messages";
import { resolveRuntimeTargetAppId } from "../app-runtime/target-app-id";
import type { PublishedAppV25 } from "../app-runtime/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidAppUuid(value: string): boolean {
  return UUID_REGEX.test((value || "").trim());
}

function assertValidApiAppId(appId: string): string {
  const trimmed = (appId || "").trim();
  if (!isValidAppUuid(trimmed)) {
    throw new ApiError(
      400,
      "INVALID_APP_ID",
      "Mã ứng dụng không đúng định dạng UUID.",
      undefined,
      undefined,
      "unprocessable",
    );
  }
  return trimmed;
}

function assertValidApiMembershipId(membershipId: string): string {
  const trimmed = (membershipId || "").trim();
  if (!isValidAppUuid(trimmed)) {
    throw new ApiError(
      400,
      "INVALID_MEMBERSHIP_ID",
      "Mã thành viên không đúng định dạng UUID.",
      undefined,
      undefined,
      "unprocessable",
    );
  }
  return trimmed;
}

function assertValidVersion(version: number): number {
  if (!Number.isInteger(version) || version < 1) {
    throw new ApiError(
      400,
      "INVALID_VERSION",
      "Số phiên bản phải là số nguyên dương.",
      undefined,
      undefined,
      "unprocessable",
    );
  }
  return version;
}

async function requireTenant(): Promise<void> {
  const ctx = await getTenantContext();
  if (!ctx?.currentTenant?.id) {
    throw new Error("Vui lòng chọn doanh nghiệp trước khi thao tác.");
  }
}

/**
 * GET /v1/catalog/features
 */
export async function getCatalogFeatures(): Promise<CatalogResponse> {
  return apiCall<CatalogResponse>("/v1/catalog/features");
}

/**
 * GET /v1/catalog/presets
 */
export async function getPresets(): Promise<PresetsResponse> {
  return apiCall<PresetsResponse>("/v1/catalog/presets");
}

/**
 * GET /v1/apps
 */
export async function listApps(): Promise<AppSummary[]> {
  await requireTenant();

  return apiCall<AppSummary[]>("/v1/apps");
}

/**
 * GET /v1/runtime/apps (B11, #142): app đã xuất bản mới nhất mà người dùng chạy được,
 * kể cả người dùng nghiệp vụ không có `app.draft.read`.
 */
export async function listRuntimeApps(): Promise<RuntimeAppSummary[]> {
  await requireTenant();

  const res = await apiCall<
    RuntimeAppSummary[] | { items?: RuntimeAppSummary[] }
  >("/v1/runtime/apps");
  const items = Array.isArray(res)
    ? res
    : Array.isArray(res?.items)
      ? res.items
      : [];
  return items.filter((item) => Boolean(item?.appId));
}

export type RuntimeLoadResult =
  | { ok: true; app: PublishedAppV25 }
  | {
      ok: false;
      reason: "not_found" | "forbidden" | "unpublished";
    };

/**
 * GET /v1/apps/:appId/runtime (chi tiết mã lỗi 403/404/409 cho AppPageContent)
 */
export async function getRuntimeDetailed(
  appId: string,
): Promise<RuntimeLoadResult> {
  await requireTenant();

  const targetAppId = resolveRuntimeTargetAppId({
    appId,
    runtimeAppId: appId,
    isApiMode: true,
    erpAppId: process.env.RUNTIME_ERP_APP_ID?.trim(),
    crmAppId: process.env.RUNTIME_CRM_APP_ID?.trim(),
  });

  if (!isValidAppUuid(targetAppId)) {
    return { ok: false, reason: "not_found" };
  }

  try {
    const app = await apiCall<PublishedAppV25>(
      `/v1/apps/${encodeURIComponent(targetAppId)}/runtime`,
    );
    return { ok: true, app };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      if (err.status === 403) {
        return { ok: false, reason: "forbidden" };
      }
      if (err.status === 409) {
        return { ok: false, reason: "unpublished" };
      }
    }
    return { ok: false, reason: "not_found" };
  }
}

/**
 * GET /v1/apps/:appId/runtime
 */
export async function getRuntime(
  appId: string,
): Promise<PublishedAppV25 | null> {
  const res = await getRuntimeDetailed(appId);
  return res.ok ? res.app : null;
}

/**
 * POST /v1/apps
 * Sends { schemaVersion: "2.5", name, appKey, startingPoint?, presetVersion? }
 */
export async function createApp(
  req: CreateAppRequest,
): Promise<CreateAppResponse> {
  await requireTenant();

  return apiCall<CreateAppResponse>("/v1/apps", {
    method: "POST",
    body: req,
  });
}

/**
 * POST /v1/apps/:appId/drafts
 * Tạo bản nháp phiên bản mới từ phiên bản đã xuất bản (backend #127).
 */
export async function createDraftVersion(
  appId: string,
  baseVersion: number,
  idempotencyKey?: string,
): Promise<CreateDraftVersionResponse> {
  await requireTenant();
  const validBase = assertValidVersion(baseVersion);

  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  const key = (idempotencyKey || "").trim() || randomUUID();
  return apiCall<CreateDraftVersionResponse>(`/v1/apps/${safeAppId}/drafts`, {
    method: "POST",
    headers: {
      "Idempotency-Key": key,
    },
    body: {
      baseVersion: validBase,
    },
  });
}

/**
 * GET /v1/apps/:appId/drafts/:version
 * Version defaults to 1 when omitted.
 */
export async function getDraft(
  appId: string,
  version?: number,
): Promise<DraftResponseV25> {
  await requireTenant();

  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  const safeVer = encodeURIComponent(String(assertValidVersion(version ?? 1)));
  return apiCall<DraftResponseV25>(`/v1/apps/${safeAppId}/drafts/${safeVer}`);
}

/**
 * PATCH /v1/apps/:appId/drafts/:version
 * Chế độ API gửi { lockVersion, definition } đầy đủ + header Idempotency-Key.
 */
export async function patchDraft(
  appId: string,
  patch: PatchDraftRequest,
  version = 1,
): Promise<DraftResponseV25> {
  await requireTenant();

  const validAppId = assertValidApiAppId(appId);
  const safeAppId = encodeURIComponent(validAppId);
  const safeVer = encodeURIComponent(String(assertValidVersion(version)));

  let fullDefinition: AppDraftDefinitionV25;
  if (patch.definition) {
    fullDefinition = sanitizeDraftDefinitionV25(patch.definition);
  } else {
    const current = await apiCall<DraftResponseV25>(
      `/v1/apps/${safeAppId}/drafts/${safeVer}`,
    );
    fullDefinition = sanitizeDraftDefinitionV25({
      ...current.definition,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.startingPoint !== undefined ? { startingPoint: patch.startingPoint } : {}),
      ...(patch.features !== undefined ? { features: patch.features } : {}),
      ...(patch.roles !== undefined ? { roles: patch.roles } : {}),
      ...(patch.pages !== undefined ? { pages: patch.pages } : {}),
      ...(patch.workflows !== undefined ? { workflows: patch.workflows } : {}),
    });
  }

  const idempotencyKey = (patch.idempotencyKey || "").trim() || randomUUID();
  const patched = await apiCall<{
    revisionId?: string;
    revisionNo?: number;
    lockVersion: number;
    snapshotChecksum?: string;
    createdAt?: string;
    issues?: ValidateDraftIssue[];
  }>(`/v1/apps/${safeAppId}/drafts/${safeVer}`, {
    method: "PATCH",
    headers: {
      "Idempotency-Key": idempotencyKey,
    },
    body: {
      lockVersion: patch.lockVersion,
      definition: fullDefinition,
    },
  });

  return {
    appId: validAppId,
    definition: fullDefinition,
    lockVersion: patched.lockVersion,
    snapshotChecksum: patched.snapshotChecksum,
    updatedAt: patched.createdAt,
    issues: patched.issues ?? [],
  };
}

/**
 * POST /v1/apps/:appId/drafts/:version/validate
 */
export async function validateDraft(
  appId: string,
  version = 1,
  definition?: AppDraftDefinitionV25,
): Promise<ValidateDraftResponse> {
  await requireTenant();

  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  const safeVer = encodeURIComponent(String(assertValidVersion(version)));
  return apiCall<ValidateDraftResponse>(
    `/v1/apps/${safeAppId}/drafts/${safeVer}/validate`,
    {
      method: "POST",
      ...(definition ? { body: { definition } } : {}),
    },
  );
}

/**
 * POST /v1/apps/:appId/drafts/:version/preview
 */
export async function previewDraft(
  appId: string,
  input: PreviewDraftRequest,
  version = 1,
): Promise<PreviewDraftResponse> {
  await requireTenant();

  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  const safeVer = encodeURIComponent(String(assertValidVersion(version)));
  return apiCall<PreviewDraftResponse>(
    `/v1/apps/${safeAppId}/drafts/${safeVer}/preview`,
    {
      method: "POST",
      body: {
        roleId: input.roleId.trim().toLowerCase(),
        viewport: input.viewport,
      },
    },
  );
}

/**
 * POST /v1/apps/:appId/drafts/:version/publish
 */
export async function publishDraft(
  appId: string,
  input: PublishDraftRequest,
  version = 1,
): Promise<PublishDraftResponse> {
  await requireTenant();

  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  const safeVer = encodeURIComponent(String(assertValidVersion(version)));
  const idempotencyKey = (input.idempotencyKey || "").trim() || randomUUID();
  return apiCall<PublishDraftResponse>(
    `/v1/apps/${safeAppId}/drafts/${safeVer}/publish`,
    {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
      body: {
        expectedChecksum: input.expectedChecksum,
        lockVersion: input.lockVersion,
      },
    },
  );
}

/**
 * POST /v1/apps/:appId/drafts/:version/publish/reconcile
 */
export async function reconcilePublish(
  appId: string,
  idempotencyKey?: string,
  version = 1,
): Promise<PublishDraftResponse> {
  await requireTenant();

  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  const safeVer = encodeURIComponent(String(assertValidVersion(version)));
  const key = (idempotencyKey || "").trim() || randomUUID();
  return apiCall<PublishDraftResponse>(
    `/v1/apps/${safeAppId}/drafts/${safeVer}/publish/reconcile`,
    {
      method: "POST",
      headers: {
        "Idempotency-Key": key,
      },
    },
  );
}

/**
 * GET /v1/apps/:appId/versions/:version
 */
export async function getPublishedVersion(
  appId: string,
  version: number,
): Promise<PublishedAppV25 | null> {
  await requireTenant();

  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  const safeVer = encodeURIComponent(String(assertValidVersion(version)));
  try {
    return await apiCall<PublishedAppV25>(
      `/v1/apps/${safeAppId}/versions/${safeVer}`,
    );
  } catch (err: unknown) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

/**
 * PUT /v1/apps/:appId/memberships/:membershipId/roles
 * Cấp vai trò cấp ứng dụng (ví dụ "publisher"). 409 APP_ROLE_ALREADY_ASSIGNED coi như thành công.
 */
export async function assignAppRole(
  appId: string,
  membershipId: string,
  roleCode: string,
): Promise<ManagedAppRoleResponse> {
  await requireTenant();
  const normalizedRole = roleCode.trim();

  const validAppId = assertValidApiAppId(appId);
  const validMembershipId = assertValidApiMembershipId(membershipId);
  const safeAppId = encodeURIComponent(validAppId);
  const safeMembershipId = encodeURIComponent(validMembershipId);
  try {
    return await apiCall<ManagedAppRoleResponse>(
      `/v1/apps/${safeAppId}/memberships/${safeMembershipId}/roles`,
      {
        method: "PUT",
        body: { roleCode: normalizedRole },
      },
    );
  } catch (err: unknown) {
    if (
      err instanceof ApiError &&
      (err.status === 409 || err.code === "APP_ROLE_ALREADY_ASSIGNED")
    ) {
      return {
        appId: validAppId,
        membershipId: validMembershipId,
        roleCode: normalizedRole,
        status: "assigned",
      };
    }
    throw err;
  }
}

/**
 * DELETE /v1/apps/:appId
 */
export async function retireApp(
  appId: string,
): Promise<{ appId: string; status: "retired" }> {
  await requireTenant();
  const safeAppId = encodeURIComponent(assertValidApiAppId(appId));
  return apiCall<{ appId: string; status: "retired" }>(
    `/v1/apps/${safeAppId}`,
    {
      method: "DELETE",
    },
  );
}
