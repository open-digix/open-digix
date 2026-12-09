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
import type { ActionResult, Assignment } from "./types";

export interface ShiftTemplate {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  timeZone: "Asia/Ho_Chi_Minh";
  breakStartsAt: string | null;
  breakEndsAt: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function run<T>(task: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await task() };
  } catch (error) {
    if (error instanceof ApiError) {
      const message = error.code === "INVALID_ATTENDANCE_INPUT"
        ? "Nhân viên đã có ca trùng giờ. Không có ngày nào được lưu; vui lòng xem lại lịch."
        : error.status === 403 ? "Bạn không có quyền thực hiện thao tác này."
        : error.status === 404 ? "Không tìm thấy mẫu ca."
        : error.status === 409 ? "Lịch phân ca đã thay đổi hoặc bị trùng. Vui lòng tải lại."
        : error.status === 422 ? "Ngày, giờ hoặc phân ca không hợp lệ. Kiểm tra lịch và hồ sơ nhân viên."
        : "Không thể lưu lịch ca.";
      return { ok: false, status: error.status, code: error.code, message };
    }
    return { ok: false, status: 503, code: "ATTENDANCE_UNAVAILABLE", message: "Không thể kết nối Chấm công." };
  }
}

function base(appId: string) {
  if (!UUID.test(appId)) throw new ApiError(422, "INVALID_APP_ID", "ID ứng dụng không hợp lệ.");
  return `/v1/apps/${appId}/attendance/templates`;
}

export async function listShiftTemplates(appId: string): Promise<ActionResult<ShiftTemplate[]>> {
  return run(() => apiCall<ShiftTemplate[]>(base(appId)));
}

export async function createShiftTemplate(
  appId: string,
  input: Omit<ShiftTemplate, "id">,
): Promise<ActionResult<ShiftTemplate>> {
  return run(() => apiCall<ShiftTemplate>(base(appId), { method: "POST", body: input }));
}

export async function scheduleShiftTemplate(
  appId: string,
  templateId: string,
  input: {
    employee: { sourceAppId: string; employeeId: string };
    fromDate: string;
    toDate: string;
    weekdays: number[];
    excludedDates: string[];
  },
): Promise<ActionResult<{ count: number; assignments: Assignment[] }>> {
  return run(() => {
    if (!UUID.test(templateId)) throw new ApiError(422, "INVALID_TEMPLATE_ID", "ID mẫu ca không hợp lệ.");
    return apiCall(`${base(appId)}/${templateId}/schedule`, { method: "POST", body: input });
  });
}
