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

import {
  listAiReaderRoles,
  getAiSourceDetail,
  listAiSources,
  mapAiSourceErrorVi,
  revokeAiSource,
  selectPublishedConfigSource,
} from "./client";
import type {
  AiReaderRole,
  AiSourceActionResult,
  AiSourceListItem,
  AiSourceDetail,
  AiSourceRevokeResult,
  AiSourceSelection,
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
