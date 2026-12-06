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
import { apiCall, ApiError } from "../api/server";
import {
  AI_SOURCE_UUID_REGEX,
  type AiReaderRole,
  type AiSourceListItem,
  type AiSourceDetail,
  type AiSourceRevokeResult,
  type AiSourceSelection,
  type AiFileListItem,
  type BuilderAiSourceItem,
} from "./types";

function assertUuid(value: string, label: string): string {
  const trimmed = (value || "").trim();
  if (!AI_SOURCE_UUID_REGEX.test(trimmed)) {
    throw new ApiError(422, "INVALID_INPUT", `${label} không đúng định dạng.`);
  }
  return trimmed;
}

/** GET /v1/apps/:appId/roles — cần `id` của từng vai trò để chọn người được đọc nguồn. */
export async function listAiReaderRoles(
  appId: string,
): Promise<AiReaderRole[]> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const res = await apiCall<
    { roles?: Partial<AiReaderRole>[] } | Partial<AiReaderRole>[]
  >(`/v1/apps/${encodeURIComponent(id)}/roles`);
  const raw = Array.isArray(res)
    ? res
    : Array.isArray(res?.roles)
      ? res.roles
      : [];
  return raw
    .filter(
      (r): r is Partial<AiReaderRole> & { id: string } =>
        typeof r?.id === "string" && AI_SOURCE_UUID_REGEX.test(r.id),
    )
    .map((r) => ({
      id: r.id,
      code: String(r.code ?? ""),
      name: String(r.name ?? r.code ?? ""),
      isSystem: Boolean(r.isSystem),
    }));
}

/** GET /v1/apps/:appId/ai/sources — danh sách nguồn AI đã lưu trên máy chủ. */
export async function listAiSources(
  appId: string,
): Promise<AiSourceListItem[]> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const res = await apiCall<{ items?: AiSourceListItem[] }>(
    `/v1/apps/${encodeURIComponent(id)}/ai/sources`,
  );
  return Array.isArray(res?.items) ? res.items : [];
}

/** GET /v1/apps/:appId/ai/files — danh sách tệp độc lập của ứng dụng. */
export async function listAiFiles(appId: string): Promise<AiFileListItem[]> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const res = await apiCall<AiFileListItem[]>(
    `/v1/apps/${encodeURIComponent(id)}/ai/files`,
  );
  return Array.isArray(res) ? res : [];
}

/** POST /v1/apps/:appId/ai/files — upload tệp tài liệu cho ứng dụng. */
export async function uploadAiFile(
  appId: string,
  form: FormData,
): Promise<AiFileListItem> {
  const id = assertUuid(appId, "Mã ứng dụng");
  return apiCall<AiFileListItem>(
    `/v1/apps/${encodeURIComponent(id)}/ai/files`,
    { method: "POST", form },
  );
}

/** GET /v1/apps/:appId/builder-ai/sources. */
export async function listBuilderAiSources(
  appId: string,
): Promise<BuilderAiSourceItem[]> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const res = await apiCall<BuilderAiSourceItem[]>(
    `/v1/apps/${encodeURIComponent(id)}/builder-ai/sources`,
  );
  return Array.isArray(res) ? res : [];
}

/** POST /v1/apps/:appId/builder-ai/files. */
export async function uploadBuilderAiFile(
  appId: string,
  form: FormData,
): Promise<BuilderAiSourceItem> {
  const id = assertUuid(appId, "Mã ứng dụng");
  return apiCall<BuilderAiSourceItem>(
    `/v1/apps/${encodeURIComponent(id)}/builder-ai/files`,
    { method: "POST", form: form },
  );
}

/** DELETE /v1/apps/:appId/builder-ai/sources/:sourceId. */
export async function revokeBuilderAiSource(
  appId: string,
  sourceId: string,
): Promise<{ sourceId: string; status: "revoked" }> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const source = assertUuid(sourceId, "Mã nguồn");
  return apiCall<{ sourceId: string; status: "revoked" }>(
    `/v1/apps/${encodeURIComponent(id)}/builder-ai/sources/${encodeURIComponent(source)}`,
    { method: "DELETE" },
  );
}

/** POST /v1/apps/:appId/ai/sources — dùng tệp đã quét sạch làm nguồn AI. */
export async function selectAiFileSource(
  appId: string,
  fileId: string,
  readerRoleIds: string[],
  idempotencyKey?: string,
): Promise<AiSourceSelection> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const file = assertUuid(fileId, "Mã tệp");
  const roles = Array.from(
    new Set(readerRoleIds.map((r) => assertUuid(r, "Mã vai trò"))),
  );
  if (roles.length === 0 || roles.length > 64) {
    throw new ApiError(
      422,
      "INVALID_INPUT",
      "Chọn ít nhất một vai trò được đọc nguồn.",
    );
  }
  return apiCall<AiSourceSelection>(
    `/v1/apps/${encodeURIComponent(id)}/ai/sources`,
    {
      method: "POST",
      headers: {
        "Idempotency-Key": (idempotencyKey || "").trim() || randomUUID(),
      },
      body: { kind: "file", fileId: file, readerRoleIds: roles },
    },
  );
}

/** GET /v1/apps/:appId/ai/sources/:sourceId — metadata và preview chunk giới hạn. */
export async function getAiSourceDetail(
  appId: string,
  sourceId: string,
): Promise<AiSourceDetail> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const sid = assertUuid(sourceId, "Mã nguồn");
  return apiCall<AiSourceDetail>(
    `/v1/apps/${encodeURIComponent(id)}/ai/sources/${encodeURIComponent(sid)}`,
  );
}

/** POST /v1/apps/:appId/ai/sources — dùng cấu hình đã xuất bản mới nhất làm nguồn AI. */
export async function selectPublishedConfigSource(
  appId: string,
  readerRoleIds: string[],
  idempotencyKey?: string,
): Promise<AiSourceSelection> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const roles = Array.from(
    new Set(readerRoleIds.map((r) => assertUuid(r, "Mã vai trò"))),
  );
  if (roles.length === 0 || roles.length > 64) {
    throw new ApiError(
      422,
      "INVALID_INPUT",
      "Chọn ít nhất một vai trò được đọc nguồn.",
    );
  }
  return apiCall<AiSourceSelection>(
    `/v1/apps/${encodeURIComponent(id)}/ai/sources`,
    {
      method: "POST",
      headers: {
        "Idempotency-Key": (idempotencyKey || "").trim() || randomUUID(),
      },
      body: { kind: "published_config", readerRoleIds: roles },
    },
  );
}

/** POST /v1/apps/:appId/ai/sources/:sourceId/revoke */
export async function revokeAiSource(
  appId: string,
  sourceId: string,
  idempotencyKey?: string,
): Promise<AiSourceRevokeResult> {
  const id = assertUuid(appId, "Mã ứng dụng");
  const sid = assertUuid(sourceId, "Mã nguồn");
  return apiCall<AiSourceRevokeResult>(
    `/v1/apps/${encodeURIComponent(id)}/ai/sources/${encodeURIComponent(sid)}/revoke`,
    {
      method: "POST",
      headers: {
        "Idempotency-Key": (idempotencyKey || "").trim() || randomUUID(),
      },
    },
  );
}

const CODE_MESSAGES: Record<string, string> = {
  APP_PERMISSION_REQUIRED:
    'Vai trò của bạn trong ứng dụng chưa có quyền "Quản lý nguồn AI". Bật quyền này ở thẻ Vai trò, xuất bản lại rồi gán vai trò cho bạn ở thẻ Thành viên.',
  ROLE_REQUIRED:
    "Chỉ quản trị doanh nghiệp mới xem được danh sách vai trò của ứng dụng.",
  APP_NOT_PUBLISHED: "Ứng dụng chưa có phiên bản đã xuất bản.",
  INVALID_INPUT: "Thông tin chọn nguồn chưa hợp lệ.",
  IDEMPOTENCY_CONFLICT:
    "Yêu cầu trùng lặp với nội dung khác. Vui lòng thử lại.",
};

export function mapAiSourceErrorVi(
  err: unknown,
  fallback: string,
): { status?: number; code: string; message: string } {
  const obj = err as { status?: number; code?: string };
  const status = obj?.status;
  const code = obj?.code || "AI_SOURCE_ERROR";
  if (status === 401) {
    return {
      status,
      code: "AUTHENTICATION_REQUIRED",
      message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    };
  }
  if (CODE_MESSAGES[code])
    return { status, code, message: CODE_MESSAGES[code] };
  if (status === 403)
    return { status, code, message: CODE_MESSAGES.APP_PERMISSION_REQUIRED };
  if (status === 409)
    return {
      status,
      code,
      message:
        "Ứng dụng chưa có phiên bản đã xuất bản hoặc nguồn đã thay đổi. Tải lại rồi thử lại.",
    };
  if (status === 400 || status === 422)
    return { status, code, message: CODE_MESSAGES.INVALID_INPUT };
  if (status === 503)
    return {
      status,
      code,
      message: "Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau.",
    };
  return { status, code, message: fallback };
}
