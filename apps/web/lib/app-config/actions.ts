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

"use server";

import { randomUUID } from "node:crypto";
import { getTenantContext, ApiError, formatApiErrorVi } from "../api/server";
import {
  assignAppRole,
  createApp,
  createDraftVersion,
  getCatalogFeatures,
  getDraft,
  getPresets,
  getPublishedVersion,
  patchDraft,
  previewDraft,
  publishDraft,
  reconcilePublish,
  validateDraft,
  listApps,
  listRuntimeApps,
  retireApp,
  getRuntime,
} from "./client";
import type { PublishedAppV25 } from "../app-runtime/types";
import { buildDefaultAppLayout, type DefaultAppLayout } from "./default-layout";
import { attendanceUiEnabled } from "../attendance/availability";
import { attendanceScheduleUiEnabled } from "../attendance/schedule/availability";
import type {
  AppDraftDefinitionV25,
  AppSummary,
  AppVersionStatus,
  CatalogFeature,
  CatalogPreset,
  CreateDraftVersionResponse,
  FeatureId,
  PreviewDraftResponse,
  PreviewViewport,
  PublishDraftResponse,
  RuntimeAppSummary,
  StartingPoint,
  ValidateDraftIssue,
} from "./types";

function extractIssues(err: unknown): ValidateDraftIssue[] {
  const errObj = err as { issues?: unknown };
  if (!Array.isArray(errObj?.issues)) return [];
  return errObj.issues
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === "object"))
    .map((i) => ({
      code: String(i.code ?? "VALIDATION_FAILED"),
      path: String(i.path ?? "/"),
      message: String(i.message ?? "Cấu hình chưa hợp lệ."),
    }));
}

function sanitizeServerErrorMessage(err: unknown, fallback: string): string {
  const errObj = err as { status?: number; message?: string };
  if (errObj?.status && errObj.status >= 500) {
    return fallback;
  }
  return errObj?.message || fallback;
}

export interface CreateAppActionResult {
  ok: boolean;
  appId?: string;
  patchFailed?: boolean;
  status?: number;
  code?: string;
  kind?: string;
  error?: string;
  message?: string;
}

export async function createAppWithFeaturesAction(input: {
  name: string;
  appKey: string;
  startingPoint?: StartingPoint;
  selectedFeatures: FeatureId[];
}): Promise<CreateAppActionResult> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    const canEdit = context.roles.some((r) => ["designer", "tenant_admin"].includes(r));
    if (!canEdit) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        kind: "forbidden",
        error: "Chỉ vai trò Thiết kế (designer) hoặc Quản trị doanh nghiệp (tenant_admin) mới có quyền thao tác này.",
      };
    }

    // Step 1: POST /v1/apps
    const created = await createApp({
      schemaVersion: "2.5",
      name: input.name,
      appKey: input.appKey,
      startingPoint: input.startingPoint,
    });

    // Step 2: PATCH /v1/apps/:appId/drafts/:version if features were selected
    if (input.selectedFeatures.length > 0) {
      try {
        const features = input.selectedFeatures.map((id) => ({ id, version: 1 }));
        // Điền sẵn vai trò, quyền, trang và ẩn/hiện đầy đủ cho các chức năng đã chọn.
        // Không lấy được catalog thì vẫn lưu chức năng như trước (người dùng tự cấu hình).
        let defaults: DefaultAppLayout | null = null;
        try {
          const catalog = await getCatalogFeatures();
          const selected = new Set<string>(input.selectedFeatures);
          const layout = buildDefaultAppLayout(
            catalog.features.filter((f) => selected.has(f.id)),
          );
          if (layout.roles.length > 0) defaults = layout;
        } catch {
          defaults = null;
        }
        const baseDef = created.definition || created.draft;
        await patchDraft(created.appId, {
          lockVersion: created.lockVersion,
          ...(baseDef
            ? { definition: { ...baseDef, features, ...(defaults ?? {}) } }
            : { features, ...(defaults ?? {}) }),
          idempotencyKey: randomUUID(),
        });
      } catch {
        // Post succeeded but patch failed: do NOT create duplicate app!
        return {
          ok: true,
          appId: created.appId,
          patchFailed: true,
          message:
            "Đã tạo bản nháp nhưng chưa lưu được chức năng đã chọn. Bấm \"Sửa chức năng\" để chọn lại.",
        };
      }
    }

    return {
      ok: true,
      appId: created.appId,
      patchFailed: false,
    };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      const formatted = formatApiErrorVi({
        code: err.code,
        message: err.message,
        issues: err.issues,
      });

      const hasV25Rejection = err.issues?.some(
        (iss) =>
          iss.path === "/schemaVersion" ||
          iss.path === "/startingPoint" ||
          iss.path === "/goal",
      );

      let errorMsg = formatted.title;
      if (formatted.issues.length > 0) {
        errorMsg +=
          ": " +
          formatted.issues
            .map((i) => `${i.fieldLabel} (${i.message})`)
            .join("; ");
      }
      if (hasV25Rejection) {
        errorMsg +=
          " (Backend hiện tại chưa hỗ trợ cấu trúc ứng dụng v2.5; cần cập nhật API backend).";
      }

      return {
        ok: false,
        status: err.status,
        code: err.code,
        kind: err.kind,
        error: errorMsg,
      };
    }

    const errorObj = err as {
      status?: number;
      code?: string;
      message?: string;
      kind?: string;
    };
    return {
      ok: false,
      status: errorObj.status,
      code: errorObj.code ?? "CREATE_FAILED",
      kind: errorObj.kind,
      error: errorObj.message ?? "Không thể tạo ứng dụng.",
    };
  }
}

export async function patchDraftFeaturesAction(
  appId: string,
  lockVersion: number,
  selectedFeatures: FeatureId[],
  idempotencyKey?: string,
): Promise<{
  ok: boolean;
  newLockVersion?: number;
  snapshotChecksum?: string;
  definition?: AppDraftDefinitionV25;
  status?: number;
  kind?: string;
  code?: string;
  error?: string;
  issues?: ValidateDraftIssue[];
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    const canEdit = context.roles.some((r) => ["designer", "tenant_admin"].includes(r));
    if (!canEdit) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        kind: "forbidden",
        error: "Chỉ vai trò Thiết kế (designer) hoặc Quản trị doanh nghiệp (tenant_admin) mới có quyền thao tác này.",
      };
    }

    const features = selectedFeatures.map((id) => ({ id, version: 1 }));
    let fullDef: AppDraftDefinitionV25 | undefined;
    try {
      const current = await getDraft(appId);
      if (current?.definition) {
        fullDef = {
          ...current.definition,
          features,
        };
        // A draft created without a catalog may still have no layout. When
        // features are chosen later, restore the same defaults as new-app
        // creation without replacing any manually configured roles/pages.
        if (fullDef.roles.length === 0 && fullDef.pages.length === 0 && features.length > 0) {
          try {
            const catalog = await getCatalogFeatures();
            const selected = new Set(selectedFeatures);
            const defaults = buildDefaultAppLayout(
              catalog.features.filter((feature) => selected.has(feature.id)),
            );
            if (defaults.roles.length > 0) {
              fullDef = { ...fullDef, ...defaults };
            }
          } catch {
            // Keep the selected features when the catalog is unavailable.
          }
        }
      }
    } catch {
      // Không đọc được bản hiện tại: để client.patchDraft tự lấy rồi ghép.
    }

    const updated = await patchDraft(appId, {
      lockVersion,
      ...(fullDef ? { definition: fullDef } : { features }),
      idempotencyKey: idempotencyKey || randomUUID(),
    });
    return {
      ok: true,
      newLockVersion: updated.lockVersion,
      snapshotChecksum: updated.snapshotChecksum,
      definition: updated.definition,
      issues: updated.issues ?? [],
    };
  } catch (err: unknown) {
    const errorObj = err as {
      status?: number;
      code?: string;
      message?: string;
      kind?: string;
    };
    const status = errorObj.status;
    const isConflict =
      status === 409 ||
      errorObj.kind === "conflict" ||
      errorObj.code === "VERSION_CONFLICT" ||
      errorObj.code === "CONCURRENCY_CONFLICT";
    const issues = extractIssues(err);
    const isValidationFailed =
      status === 422 || errorObj.code === "DRAFT_VALIDATION_FAILED" || issues.length > 0;

    return {
      ok: false,
      status: isConflict ? 409 : isValidationFailed ? 422 : status,
      kind: isConflict ? "conflict" : isValidationFailed ? "unprocessable" : errorObj.kind,
      code: isConflict
        ? "VERSION_CONFLICT"
        : isValidationFailed
          ? "DRAFT_VALIDATION_FAILED"
          : errorObj.code ?? "PATCH_FAILED",
      error: isConflict
        ? "Bản nháp đã bị sửa ở nơi khác. Vui lòng tải lại để xem nội dung mới nhất."
        : isValidationFailed
          ? "Bản nháp còn lỗi cấu hình. Vui lòng xem danh sách lỗi bên dưới."
          : sanitizeServerErrorMessage(err, "Không thể lưu cập nhật chức năng."),
      ...(issues.length > 0 ? { issues } : {}),
    };
  }
}

export async function saveDraftV25Action(input: {
  appId: string;
  version?: number;
  lockVersion: number;
  definition: AppDraftDefinitionV25;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  newLockVersion?: number;
  snapshotChecksum?: string;
  definition?: AppDraftDefinitionV25;
  status?: number;
  kind?: string;
  code?: string;
  error?: string;
  issues?: ValidateDraftIssue[];
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    const canEdit = context.roles.some((r) => ["designer", "tenant_admin"].includes(r));
    if (!canEdit) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        kind: "forbidden",
        error: "Chỉ vai trò Thiết kế (designer) hoặc Quản trị doanh nghiệp (tenant_admin) mới có quyền lưu bản nháp.",
      };
    }

    const targetVersion = input.version ?? input.definition.version ?? 1;
    const updated = await patchDraft(
      input.appId,
      {
        lockVersion: input.lockVersion,
        definition: input.definition,
        idempotencyKey: input.idempotencyKey || randomUUID(),
      },
      targetVersion,
    );

    return {
      ok: true,
      newLockVersion: updated.lockVersion,
      snapshotChecksum: updated.snapshotChecksum,
      definition: updated.definition,
      issues: updated.issues ?? [],
    };
  } catch (err: unknown) {
    const errorObj = err as {
      status?: number;
      code?: string;
      message?: string;
      kind?: string;
    };
    const status = errorObj.status;
    const isConflict =
      status === 409 ||
      errorObj.kind === "conflict" ||
      errorObj.code === "VERSION_CONFLICT" ||
      errorObj.code === "CONCURRENCY_CONFLICT";
    const issues = extractIssues(err);
    const isValidationFailed =
      status === 422 || errorObj.code === "DRAFT_VALIDATION_FAILED" || issues.length > 0;

    return {
      ok: false,
      status: isConflict ? 409 : isValidationFailed ? 422 : status,
      kind: isConflict ? "conflict" : isValidationFailed ? "unprocessable" : errorObj.kind,
      code: isConflict
        ? "VERSION_CONFLICT"
        : isValidationFailed
          ? "DRAFT_VALIDATION_FAILED"
          : errorObj.code ?? "SAVE_FAILED",
      error: isConflict
        ? "Bản nháp đã bị sửa ở nơi khác. Vui lòng tải lại để xem nội dung mới nhất."
        : isValidationFailed
          ? "Bản nháp còn lỗi cấu hình. Vui lòng kiểm tra danh sách lỗi bên dưới."
          : sanitizeServerErrorMessage(err, "Không thể lưu bản nháp."),
      ...(issues.length > 0 ? { issues } : {}),
    };
  }
}

export async function getDraftV25Action(
  appId: string,
  version?: number,
): Promise<{
  ok: boolean;
  draft?: AppDraftDefinitionV25;
  version?: number;
  draftStatus?: AppVersionStatus | string;
  lockVersion?: number;
  snapshotChecksum?: string;
  error?: string;
}> {
  try {
    const res = await getDraft(appId, version);
    return {
      ok: true,
      draft: res.definition,
      version: res.version ?? res.definition.version,
      draftStatus: res.status ?? "draft",
      lockVersion: res.lockVersion,
      snapshotChecksum: res.snapshotChecksum,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: sanitizeServerErrorMessage(err, "Không thể tải lại bản nháp."),
    };
  }
}

export async function createDraftVersionAction(input: {
  appId: string;
  baseVersion: number;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  created?: CreateDraftVersionResponse;
  status?: number;
  code?: string;
  existingVersion?: number;
  error?: string;
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    const canEdit = context.roles.some((r) => ["designer", "tenant_admin"].includes(r));
    if (!canEdit) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Chỉ vai trò Thiết kế hoặc Quản trị doanh nghiệp mới có quyền tạo bản nháp mới.",
      };
    }

    const created = await createDraftVersion(
      input.appId,
      input.baseVersion,
      input.idempotencyKey || randomUUID(),
    );
    return { ok: true, created };
  } catch (err: unknown) {
    const errorObj = err as {
      status?: number;
      code?: string;
      existingVersion?: number;
    };
    if (errorObj.status === 409) {
      return {
        ok: false,
        status: 409,
        code: errorObj.code ?? "DRAFT_ALREADY_EXISTS",
        existingVersion: errorObj.existingVersion,
        error: "Ứng dụng đã có bản nháp đang mở. Đang chuyển sang bản nháp hiện có.",
      };
    }
    return {
      ok: false,
      status: errorObj.status,
      code: errorObj.code ?? "CREATE_DRAFT_FAILED",
      error: sanitizeServerErrorMessage(err, "Không thể tạo bản nháp mới từ phiên bản đã xuất bản."),
    };
  }
}

export async function validateDraftAction(
  appId: string,
  options?: {
    version?: number;
    lockVersion?: number;
    definition?: AppDraftDefinitionV25;
    idempotencyKey?: string;
  },
): Promise<{
  ok: boolean;
  valid: boolean;
  issues: ValidateDraftIssue[];
  newLockVersion?: number;
  snapshotChecksum?: string;
  status?: number;
  kind?: string;
  error?: string;
}> {
  try {
    const explicitVersion =
      options?.version ??
      (options?.definition?.version && options.definition.version > 1
        ? options.definition.version
        : undefined);

    // Backend PR #127 đã hỗ trợ AppV2Validator cho nháp v2.5 -> gọi thẳng POST .../validate
    const res = options?.definition
      ? await validateDraft(appId, explicitVersion ?? 1, options.definition)
      : explicitVersion !== undefined
        ? await validateDraft(appId, explicitVersion)
        : await validateDraft(appId);
    return {
      ok: true,
      valid: res.valid,
      issues: res.issues || [],
      snapshotChecksum: res.snapshotChecksum,
    };
  } catch (err: unknown) {
    const issues = extractIssues(err);
    if (issues.length > 0) {
      return {
        ok: true,
        valid: false,
        issues,
        status: 422,
      };
    }
    return {
      ok: false,
      valid: false,
      issues: [],
      error: sanitizeServerErrorMessage(err, "Không thể kiểm tra bản nháp."),
    };
  }
}

export async function previewDraftAction(input: {
  appId: string;
  roleId: string;
  viewport: PreviewViewport;
  version?: number;
}): Promise<{
  ok: boolean;
  preview?: PreviewDraftResponse;
  status?: number;
  code?: string;
  error?: string;
  issues?: ValidateDraftIssue[];
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    const preview = await previewDraft(
      input.appId,
      { roleId: input.roleId, viewport: input.viewport },
      input.version ?? 1,
    );
    return { ok: true, preview };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; code?: string };
    const issues = extractIssues(err);
    const isValidationFailed =
      errorObj.status === 422 ||
      errorObj.code === "DRAFT_VALIDATION_FAILED" ||
      issues.length > 0;

    return {
      ok: false,
      status: isValidationFailed ? 422 : errorObj.status,
      code: isValidationFailed
        ? "DRAFT_VALIDATION_FAILED"
        : errorObj.code ?? "PREVIEW_FAILED",
      error: isValidationFailed
        ? "Bản nháp có lỗi cấu hình, chưa thể xem trước. Vui lòng sửa các lỗi bên dưới."
        : sanitizeServerErrorMessage(err, "Không thể tạo bản xem trước."),
      ...(issues.length > 0 ? { issues } : {}),
    };
  }
}

export async function publishDraftAction(input: {
  appId: string;
  expectedChecksum: string;
  lockVersion: number;
  idempotencyKey?: string;
  version?: number;
}): Promise<{
  ok: boolean;
  published?: PublishDraftResponse;
  status?: number;
  kind?: string;
  code?: string;
  needsReconcile?: boolean;
  error?: string;
  issues?: ValidateDraftIssue[];
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    const canPublish = context.roles.some((r) =>
      ["publisher", "tenant_admin"].includes(r),
    );
    if (!canPublish) {
      return {
        ok: false,
        status: 403,
        kind: "forbidden",
        code: "FORBIDDEN",
        error: "Bạn không có quyền xuất bản ứng dụng này.",
      };
    }

    const published = await publishDraft(
      input.appId,
      {
        expectedChecksum: input.expectedChecksum,
        lockVersion: input.lockVersion,
        idempotencyKey: input.idempotencyKey || randomUUID(),
      },
      input.version ?? 1,
    );

    if (
      published.status === "failed" ||
      published.status === "reconciliation_required"
    ) {
      return {
        ok: false,
        published,
        needsReconcile: true,
        code:
          published.status === "reconciliation_required"
            ? "RECONCILIATION_REQUIRED"
            : "PUBLISH_FAILED",
        error:
          "Chưa xác nhận được kết quả xuất bản. Vui lòng bấm Đối soát để kiểm tra và hoàn tất.",
      };
    }

    return { ok: true, published };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; code?: string; kind?: string };
    const status = errorObj.status;
    const issues = extractIssues(err);

    if (status === 403 || errorObj.kind === "forbidden" || errorObj.code === "FORBIDDEN") {
      return {
        ok: false,
        status: 403,
        kind: "forbidden",
        code: "FORBIDDEN",
        error: "Bạn không có quyền xuất bản ứng dụng này.",
      };
    }

    if (
      status === 409 ||
      errorObj.kind === "conflict" ||
      errorObj.code === "VERSION_CONFLICT" ||
      errorObj.code === "CONCURRENCY_CONFLICT" ||
      errorObj.code === "CHECKSUM_MISMATCH"
    ) {
      return {
        ok: false,
        status: 409,
        kind: "conflict",
        code: errorObj.code ?? "VERSION_CONFLICT",
        error:
          "Bản nháp đã bị thay đổi ở nơi khác. Vui lòng tải lại để cập nhật trước khi xuất bản.",
      };
    }

    if (status === 422 || errorObj.code === "DRAFT_VALIDATION_FAILED" || issues.length > 0) {
      return {
        ok: false,
        status: 422,
        kind: "unprocessable",
        code: "DRAFT_VALIDATION_FAILED",
        error: "Bản nháp còn lỗi cấu hình, chưa thể xuất bản. Vui lòng sửa các lỗi bên dưới.",
        ...(issues.length > 0 ? { issues } : {}),
      };
    }

    const isUncertainState =
      !status ||
      status >= 500 ||
      errorObj.code === "RECONCILIATION_REQUIRED" ||
      errorObj.code === "PUBLISH_RECONCILIATION_REQUIRED";

    return {
      ok: false,
      status,
      kind: errorObj.kind,
      code: errorObj.code ?? "PUBLISH_FAILED",
      needsReconcile: isUncertainState,
      error: isUncertainState
        ? "Chưa xác nhận được kết quả xuất bản. Vui lòng bấm Đối soát để kiểm tra và hoàn tất."
        : sanitizeServerErrorMessage(err, "Không thể xuất bản ứng dụng."),
    };
  }
}

export async function reconcilePublishAction(input: {
  appId: string;
  idempotencyKey?: string;
  version?: number;
}): Promise<{
  ok: boolean;
  published?: PublishDraftResponse;
  status?: number;
  kind?: string;
  code?: string;
  error?: string;
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    const canPublish = context.roles.some((r) =>
      ["publisher", "tenant_admin"].includes(r),
    );
    if (!canPublish) {
      return {
        ok: false,
        status: 403,
        kind: "forbidden",
        code: "FORBIDDEN",
        error: "Bạn không có quyền đối soát xuất bản ứng dụng này.",
      };
    }

    const published = await reconcilePublish(
      input.appId,
      input.idempotencyKey || randomUUID(),
      input.version ?? 1,
    );
    return { ok: true, published };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; code?: string; kind?: string };
    if (errorObj.status === 403 || errorObj.kind === "forbidden") {
      return {
        ok: false,
        status: 403,
        kind: "forbidden",
        code: "FORBIDDEN",
        error: "Bạn không có quyền đối soát xuất bản ứng dụng này.",
      };
    }
    return {
      ok: false,
      status: errorObj.status,
      kind: errorObj.kind,
      code: errorObj.code ?? "RECONCILE_FAILED",
      error: sanitizeServerErrorMessage(err, "Không thể đối soát trạng thái xuất bản."),
    };
  }
}

export async function assignSelfPublisherRoleAction(appId: string): Promise<{
  ok: boolean;
  alreadyAssigned?: boolean;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        error: "Yêu cầu đăng nhập.",
      };
    }

    if (!context.roles.includes("tenant_admin")) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Chỉ quản trị doanh nghiệp mới có quyền tự cấp vai trò Người xuất bản.",
      };
    }

    const membershipId = context.currentMembership?.id || "";

    if (!membershipId) {
      return {
        ok: false,
        status: 400,
        code: "MISSING_MEMBERSHIP",
        error: "Không xác định được thành viên hiện tại trong doanh nghiệp.",
      };
    }

    await assignAppRole(appId, membershipId, "publisher");
    return { ok: true };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; code?: string };
    if (errorObj.status === 409 || errorObj.code === "APP_ROLE_ALREADY_ASSIGNED") {
      return { ok: true, alreadyAssigned: true };
    }
    return {
      ok: false,
      status: errorObj.status,
      code: errorObj.code ?? "ASSIGN_ROLE_FAILED",
      error: "Không thể cấp vai trò Người xuất bản. Vui lòng thử lại sau.",
    };
  }
}

export async function getPublishedVersionAction(
  appId: string,
  version: number,
): Promise<{
  ok: boolean;
  app?: PublishedAppV25 | null;
  error?: string;
}> {
  try {
    const app = await getPublishedVersion(appId, version);
    return { ok: true, app };
  } catch (err: unknown) {
    return {
      ok: false,
      error: sanitizeServerErrorMessage(err, "Không thể tải phiên bản đã xuất bản."),
    };
  }
}

export async function fetchCatalogAction(): Promise<{
  features: CatalogFeature[];
  presets: CatalogPreset[];
}> {
  const [featuresRes, presetsRes] = await Promise.all([
    getCatalogFeatures(),
    getPresets(),
  ]);
  return {
    features: featuresRes.features,
    presets: presetsRes.presets,
  };
}

export async function listAppsAction(): Promise<AppSummary[]> {
  return listApps();
}

export async function listRuntimeAppsAction(): Promise<RuntimeAppSummary[]> {
  return listRuntimeApps();
}

export async function retireAppAction(appId: string): Promise<{
  ok: boolean;
  appId?: string;
  error?: string;
}> {
  try {
    const context = await getTenantContext();
    if (!context) {
      return {
        ok: false,
        error: "Yêu cầu đăng nhập.",
      };
    }

    const res = await retireApp(appId);
    return { ok: true, appId: res.appId };
  } catch (err: unknown) {
    return {
      ok: false,
      error: sanitizeServerErrorMessage(
        err,
        "Không thể loại bỏ ứng dụng. Vui lòng thử lại sau.",
      ),
    };
  }
}

export async function getRuntimeAction(
  appId: string,
): Promise<PublishedAppV25 | null> {
  return getRuntime(appId);
}

export async function getRuntimeMetaAction(
  appId: string,
): Promise<{
  app: PublishedAppV25 | null;
  attendanceEnabled: boolean;
  attendanceScheduleEnabled: boolean;
}> {
  const app = await getRuntime(appId);
  return {
    app,
    attendanceEnabled: attendanceUiEnabled(),
    attendanceScheduleEnabled: attendanceScheduleUiEnabled(),
  };
}
