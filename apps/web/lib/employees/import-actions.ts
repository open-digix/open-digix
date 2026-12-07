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

import { apiCall, ApiError } from "@/lib/api/server";

export interface EmployeeImportRow {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: { employeeCode: string; fullName: string; workEmail: string | null; departmentRef: string | null; positionRef: string | null } | null;
  status: "valid" | "duplicate" | "error";
  issues: string[];
}

export interface EmployeeImportPreview {
  id: string;
  status: "preview" | "processing" | "completed";
  mapping: Record<string, string>;
  rows: EmployeeImportRow[];
  summary: { valid: number; duplicate: number; error: number };
  result: { created: number; skipped: number; errors: number } | null;
}

function base(appId: string) { return `/v1/apps/${encodeURIComponent(appId)}/employees/imports`; }

function errorVi(error: unknown): string {
  if (!(error instanceof ApiError)) return "Không thể xử lý tệp nhân sự. Vui lòng thử lại.";
  switch (error.code) {
    case "EMPLOYEE_IMPORT_INVALID_FILE": return error.message;
    case "FILE_TOO_LARGE": return "Tệp quá lớn so với giới hạn cho phép.";
    case "EMPLOYEE_IMPORT_FILE_NOT_CLEAN": return "Tệp chưa qua kiểm tra an toàn. Vui lòng thử lại sau.";
    case "FEATURE_NOT_ENABLED": return "Ứng dụng chưa bật tính năng nhân sự.";
    case "APP_VERSION_NOT_PUBLISHED": return "Ứng dụng chưa được publish.";
    case "APP_PERMISSION_DENIED":
    case "FORBIDDEN": return "Bạn không có quyền nhập nhân viên trong ứng dụng này.";
    case "SERVICE_UNAVAILABLE": return "Không thể kết nối đến API. Vui lòng thử lại.";
    default: return `Không thể xử lý tệp nhân sự (mã lỗi: ${error.code}).`;
  }
}

export async function listEmployeeImportsAction(appId: string) {
  try { return { ok: true as const, data: await apiCall<{ items: { id: string; status: string; createdAt: string }[] }>(base(appId)) }; }
  catch { return { ok: false as const, data: { items: [] } }; }
}

export async function uploadEmployeeImportAction(appId: string, form: FormData, conversationId?: string) {
  const url = conversationId ? `${base(appId)}?conversationId=${encodeURIComponent(conversationId)}` : base(appId);
  try { return { ok: true as const, data: await apiCall<EmployeeImportPreview>(url, { method: "POST", form }) }; }
  catch (error) { return { ok: false as const, error: errorVi(error) }; }
}

export async function getEmployeeImportAction(appId: string, id: string) {
  try { return { ok: true as const, data: await apiCall<EmployeeImportPreview>(`${base(appId)}/${encodeURIComponent(id)}`) }; }
  catch { return { ok: false as const, error: "Không thể tải bản đối soát nhân sự." }; }
}

export async function confirmEmployeeImportAction(appId: string, id: string) {
  try { return { ok: true as const, data: await apiCall<EmployeeImportPreview>(`${base(appId)}/${encodeURIComponent(id)}/confirm`, { method: "POST" }) }; }
  catch { return { ok: false as const, error: "Không thể xác nhận nhập nhân viên. Vui lòng thử lại." }; }
}
