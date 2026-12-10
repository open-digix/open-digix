/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use server";

import {
  listAiReaderRoles,
  getAiSourceDetail,
  listAiSources,
  mapAiSourceErrorVi,
  revokeAiSource,
  selectPublishedConfigSource,
  listAiFiles,
  uploadAiFile,
  selectAiFileSource,
  listBuilderAiSources,
  uploadBuilderAiFile,
  revokeBuilderAiSource,
} from "./client";
import type {
  AiReaderRole,
  AiSourceActionResult,
  AiSourceListItem,
  AiSourceDetail,
  AiSourceRevokeResult,
  AiSourceSelection,
  AiFileListItem,
  BuilderAiSourceItem,
} from "./types";

function fail<T>(err: unknown, fallback: string): AiSourceActionResult<T> {
  const mapped = mapAiSourceErrorVi(err, fallback);
  return {
    ok: false,
    status: mapped.status,
    code: mapped.code,
    error: mapped.message,
  };
}

export async function listAiReaderRolesAction(
  appId: string,
): Promise<AiSourceActionResult<AiReaderRole[]>> {
  try {
    return { ok: true, data: await listAiReaderRoles(appId) };
  } catch (err) {
    return fail(err, "Không thể tải vai trò của ứng dụng.");
  }
}

export async function listAiSourcesAction(
  appId: string,
): Promise<AiSourceActionResult<AiSourceListItem[]>> {
  try {
    return { ok: true, data: await listAiSources(appId) };
  } catch (err) {
    return fail(err, "Không thể tải danh sách nguồn AI.");
  }
}

export async function listAiFilesAction(
  appId: string,
): Promise<AiSourceActionResult<AiFileListItem[]>> {
  try {
    return { ok: true, data: await listAiFiles(appId) };
  } catch (err) {
    return fail(err, "Không thể tải danh sách tệp nguồn AI.");
  }
}

export async function uploadAiFileAction(
  appId: string,
  form: FormData,
): Promise<AiSourceActionResult<AiFileListItem>> {
  try {
    return { ok: true, data: await uploadAiFile(appId, form) };
  } catch (err) {
    return fail(err, "Không thể tải tệp nguồn lên máy chủ.");
  }
}

export async function listBuilderAiSourcesAction(
  appId: string,
): Promise<AiSourceActionResult<BuilderAiSourceItem[]>> {
  try {
    return { ok: true, data: await listBuilderAiSources(appId) };
  } catch (err) {
    return fail(err, "Không thể tải nguồn AI Builder.");
  }
}

export async function uploadBuilderAiFileAction(
  appId: string,
  form: FormData,
): Promise<AiSourceActionResult<BuilderAiSourceItem>> {
  try {
    return { ok: true, data: await uploadBuilderAiFile(appId, form) };
  } catch (err) {
    return fail(err, "Không thể tải tài liệu AI Builder lên máy chủ.");
  }
}

export async function revokeBuilderAiSourceAction(
  appId: string,
  sourceId: string,
): Promise<AiSourceActionResult<{ sourceId: string; status: "revoked" }>> {
  try {
    return { ok: true, data: await revokeBuilderAiSource(appId, sourceId) };
  } catch (err) {
    return fail(err, "Không thể thu hồi tài liệu AI Builder.");
  }
}

export async function selectAiFileSourceAction(
  appId: string,
  fileId: string,
  readerRoleIds: string[],
  idempotencyKey: string,
): Promise<AiSourceActionResult<AiSourceSelection>> {
  try {
    return {
      ok: true,
      data: await selectAiFileSource(appId, fileId, readerRoleIds, idempotencyKey),
    };
  } catch (err) {
    return fail(err, "Không thể thêm tệp làm nguồn AI.");
  }
}

export async function getAiSourceDetailAction(
  appId: string,
  sourceId: string,
): Promise<AiSourceActionResult<AiSourceDetail>> {
  try {
    return { ok: true, data: await getAiSourceDetail(appId, sourceId) };
  } catch (err) {
    return fail(err, "Không thể tải chi tiết nguồn AI.");
  }
}

export async function selectPublishedConfigSourceAction(
  appId: string,
  readerRoleIds: string[],
  idempotencyKey: string,
): Promise<AiSourceActionResult<AiSourceSelection>> {
  try {
    return {
      ok: true,
      data: await selectPublishedConfigSource(
        appId,
        readerRoleIds,
        idempotencyKey,
      ),
    };
  } catch (err) {
    return fail(err, "Không thể thêm nguồn cho trợ lý AI.");
  }
}

export async function revokeAiSourceAction(
  appId: string,
  sourceId: string,
  idempotencyKey: string,
): Promise<AiSourceActionResult<AiSourceRevokeResult>> {
  try {
    return {
      ok: true,
      data: await revokeAiSource(appId, sourceId, idempotencyKey),
    };
  } catch (err) {
    return fail(err, "Không thể thu hồi nguồn AI.");
  }
}
