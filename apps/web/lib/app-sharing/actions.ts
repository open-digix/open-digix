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
import { getTenantContext } from "../api/server";
import {
  createShare,
  listIncomingShares,
  listShares,
  listSourceMaterialsForSharing,
  mapAppShareErrorVi,
  readSharedMaterial,
  revokeShare,
  updateShare,
  updateSharedNote,
} from "./client";
import type {
  AppShare,
  CreateAppShareInput,
  ListIncomingSharesResult,
  SharedMaterialRecord,
  UpdateAppShareInput,
  UpdateSharedNoteInput,
} from "./types";

function hasShareManageRole(roles: readonly string[]): boolean {
  return roles.some((r) => ["publisher", "tenant_admin"].includes(r));
}

export async function listSharesAction(sourceAppId: string): Promise<{
  ok: boolean;
  shares?: AppShare[];
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    const shares = await listShares(sourceAppId);
    return { ok: true, shares };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể tải danh sách chia sẻ.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}

export async function listSourceMaterialsForSharingAction(
  sourceAppId: string,
): Promise<{
  ok: boolean;
  materials?: SharedMaterialRecord[];
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    const materials = await listSourceMaterialsForSharing(sourceAppId);
    return { ok: true, materials };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể tải danh sách vật tư của ứng dụng nguồn.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}

export async function createShareAction(input: CreateAppShareInput): Promise<{
  ok: boolean;
  share?: AppShare;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    if (!hasShareManageRole(ctx.roles)) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Bạn không có quyền quản lý chia sẻ của ứng dụng này.",
      };
    }
    const share = await createShare(input);
    return { ok: true, share };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể tạo liên kết chia sẻ.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}

export async function updateShareAction(
  shareId: string,
  input: UpdateAppShareInput,
): Promise<{
  ok: boolean;
  share?: AppShare;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    if (!hasShareManageRole(ctx.roles)) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Bạn không có quyền quản lý chia sẻ của ứng dụng này.",
      };
    }
    const share = await updateShare(shareId, input);
    return { ok: true, share };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể cập nhật liên kết chia sẻ.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}

export async function revokeShareAction(
  shareId: string,
  expectedRevision: number,
): Promise<{
  ok: boolean;
  share?: AppShare;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    if (!hasShareManageRole(ctx.roles)) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Bạn không có quyền quản lý chia sẻ của ứng dụng này.",
      };
    }
    const share = await revokeShare(shareId, expectedRevision);
    return { ok: true, share };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể thu hồi liên kết chia sẻ.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}

export async function listIncomingSharesAction(
  targetAppId: string,
): Promise<{
  ok: boolean;
  result?: ListIncomingSharesResult;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    const result = await listIncomingShares(targetAppId);
    return { ok: true, result };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể tải danh sách dữ liệu được chia sẻ.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}

export async function readSharedMaterialAction(
  targetAppId: string,
  shareId: string,
  recordId: string,
): Promise<{
  ok: boolean;
  material?: SharedMaterialRecord;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    const material = await readSharedMaterial(targetAppId, shareId, recordId);
    return { ok: true, material };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể đọc dữ liệu vật tư được chia sẻ.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}

export async function updateSharedNoteAction(
  targetAppId: string,
  shareId: string,
  recordId: string,
  input: UpdateSharedNoteInput,
): Promise<{
  ok: boolean;
  material?: SharedMaterialRecord;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return { ok: false, status: 401, code: "UNAUTHENTICATED", error: "Yêu cầu đăng nhập." };
    }
    const material = await updateSharedNote(targetAppId, shareId, recordId, {
      ...input,
      idempotencyKey: input.idempotencyKey || randomUUID(),
    });
    return { ok: true, material };
  } catch (err: unknown) {
    const mapped = mapAppShareErrorVi(err, "Không thể cập nhật ghi chú vật tư được chia sẻ.");
    return { ok: false, status: mapped.status, code: mapped.code, error: mapped.message };
  }
}
