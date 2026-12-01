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
  createApp,
  getAppConfigApiMode,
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
  getRuntime,
} from "./client";
import type { PublishedAppV25 } from "../app-runtime/types";
import type {
  AppDraftDefinitionV25,
  AppSummary,
  CatalogFeature,
  CatalogPreset,
  FeatureId,
  PreviewDraftResponse,
  PreviewViewport,
  PublishDraftResponse,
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
        const baseDef = created.definition || created.draft;
        await patchDraft(created.appId, {
          lockVersion: created.lockVersion,
          ...(baseDef ? { definition: { ...baseDef, features } } : { features }),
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
      }
    } catch {
      // Fallback: let client.patchDraft fetch or apply partial in mock mode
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

    const updated = await patchDraft(input.appId, {
      lockVersion: input.lockVersion,
      definition: input.definition,
      idempotencyKey: input.idempotencyKey || randomUUID(),
    });

    return {
      ok: true,
      newLockVersion: updated.lockVersion,
      snapshotChecksum: updated.snapshotChecksum,
      definition: updated.definition,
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

export async function getDraftV25Action(appId: string): Promise<{
  ok: boolean;
  draft?: AppDraftDefinitionV25;
  lockVersion?: number;
  snapshotChecksum?: string;
  error?: string;
}> {
  try {
    const res = await getDraft(appId);
    return {
      ok: true,
      draft: res.definition,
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

export async function validateDraftAction(
  appId: string,
  options?: {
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
    const mode = getAppConfigApiMode();

    // Với nháp v2.5 ở chế độ API: backend POST .../validate hiện dùng validator v1 nên kết quả sai.
    // Luồng đúng: lưu (PATCH) -> nếu 422 trả issues; nếu lưu được gọi preview với vai trò đầu -> nếu 422 trả issues.
    if (mode === "api") {
      let currentDef = options?.definition;
      let newLockVersion: number | undefined;
      let snapshotChecksum: string | undefined;

      if (options?.definition && options?.lockVersion !== undefined) {
        const saved = await saveDraftV25Action({
          appId,
          lockVersion: options.lockVersion,
          definition: options.definition,
          idempotencyKey: options.idempotencyKey,
        });
        if (!saved.ok) {
          if (saved.status === 422 && saved.issues && saved.issues.length > 0) {
            return {
              ok: true,
              valid: false,
              issues: saved.issues,
              status: 422,
            };
          }
          return {
            ok: false,
            valid: false,
            issues: [],
            status: saved.status,
            kind: saved.kind,
            error: saved.error || "Không thể kiểm tra bản nháp.",
          };
        }
        currentDef = saved.definition || options.definition;
        newLockVersion = saved.newLockVersion;
        snapshotChecksum = saved.snapshotChecksum;
      } else {
        const fetched = await getDraft(appId);
        currentDef = fetched.definition;
        snapshotChecksum = fetched.snapshotChecksum;
      }

      if (currentDef && currentDef.roles.length > 0) {
        try {
          await previewDraft(appId, {
            roleId: currentDef.roles[0].id,
            viewport: "desktop",
          });
        } catch (previewErr: unknown) {
          const previewIssues = extractIssues(previewErr);
          if (previewIssues.length > 0) {
            return {
              ok: true,
              valid: false,
              issues: previewIssues,
              newLockVersion,
              snapshotChecksum,
              status: 422,
            };
          }
          return {
            ok: false,
            valid: false,
            issues: [],
            newLockVersion,
            snapshotChecksum,
            error: sanitizeServerErrorMessage(previewErr, "Không thể kiểm tra bản nháp."),
          };
        }
      }

      return {
        ok: true,
        valid: true,
        issues: [],
        newLockVersion,
        snapshotChecksum,
      };
    }

    // Chế độ mock: nếu có thay đổi truyền lên thì lưu trước để lấy lỗi 422 nếu có
    let newLockVersion: number | undefined;
    let snapshotChecksum: string | undefined;
    if (options?.definition && options?.lockVersion !== undefined) {
      const saved = await saveDraftV25Action({
        appId,
        lockVersion: options.lockVersion,
        definition: options.definition,
        idempotencyKey: options.idempotencyKey,
      });
      if (!saved.ok) {
        if (saved.status === 422 && saved.issues && saved.issues.length > 0) {
          return {
            ok: true,
            valid: false,
            issues: saved.issues,
            status: 422,
          };
        }
        return {
          ok: false,
          valid: false,
          issues: [],
          status: saved.status,
          kind: saved.kind,
          error: saved.error || "Không thể kiểm tra bản nháp.",
        };
      }
      newLockVersion = saved.newLockVersion;
      snapshotChecksum = saved.snapshotChecksum;
    }

    const res = await validateDraft(appId);
    return {
      ok: true,
      valid: res.valid,
      issues: res.issues,
      newLockVersion,
      snapshotChecksum: snapshotChecksum ?? res.snapshotChecksum,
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

    const published = await publishDraft(
      input.appId,
      {
        expectedChecksum: input.expectedChecksum,
        lockVersion: input.lockVersion,
        idempotencyKey: input.idempotencyKey || randomUUID(),
      },
      input.version ?? 1,
    );
    return { ok: true, published };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; code?: string };
    const issues = extractIssues(err);
    return {
      ok: false,
      status: errorObj.status,
      code: errorObj.code ?? "PUBLISH_FAILED",
      error: sanitizeServerErrorMessage(err, "Không thể xuất bản ứng dụng."),
      ...(issues.length > 0 ? { issues } : {}),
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

    const published = await reconcilePublish(
      input.appId,
      input.idempotencyKey || randomUUID(),
      input.version ?? 1,
    );
    return { ok: true, published };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; code?: string };
    return {
      ok: false,
      status: errorObj.status,
      code: errorObj.code ?? "RECONCILE_FAILED",
      error: sanitizeServerErrorMessage(err, "Không thể đối soát trạng thái xuất bản."),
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

export async function getRuntimeAction(
  appId: string,
  options?: { userRoles?: string[] }
): Promise<PublishedAppV25 | null> {
  return getRuntime(appId, options);
}
