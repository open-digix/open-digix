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

/** Thông báo theo đúng lỗi API trả về (mã lỗi hoặc câu lỗi gốc), không gộp chung. */
const SCHEDULE_MESSAGES: Record<string, string> = {
  "Date must be YYYY-MM-DD.": "Ngày không đúng định dạng.",
  "Invalid calendar date.": "Ngày không tồn tại trên lịch.",
  "Invalid shift name.": "Tên mẫu ca không hợp lệ (không để trống, tối đa 160 ký tự).",
  "Only Vietnam time is supported for shift schedules.": "Mẫu ca hiện chỉ hỗ trợ giờ Việt Nam.",
  "Shift start and end must be different HH:mm times.": "Giờ vào và giờ ra phải khác nhau.",
  "Break must be inside a same-day shift with a start and end time.":
    "Giờ nghỉ chỉ đặt cho ca trong ngày: nhập đủ giờ bắt đầu và kết thúc nghỉ, nằm trong giờ ca. Ca qua đêm thì để trống giờ nghỉ.",
  "Choose at most 62 calendar days.": "Mỗi lần phân lịch tối đa 62 ngày.",
  "Select valid, distinct weekdays.": "Chọn ít nhất một thứ trong tuần.",
  "Excluded dates must be inside the schedule.": "Ngày không phân phải nằm trong khoảng Từ ngày – Đến ngày.",
  "No working dates selected.": "Không còn ngày nào để phân sau khi lọc theo thứ và ngày không phân.",
  "Too many assignments to check safely.": "Nhân viên có quá nhiều ca trong khoảng này; hãy chọn khoảng ngày ngắn hơn.",
  "Shift template not found.": "Không tìm thấy mẫu ca; hãy tải lại trang.",
  "Published app version not found.": "Ứng dụng chưa có phiên bản xuất bản; hãy xuất bản rồi thử lại.",
  "Source grant and version required.": "Hồ sơ nhân viên chưa được cấp cho Chấm công hoặc chưa có phiên bản hợp lệ.",
  "Employee already has an overlapping assignment.": "Nhân viên đã có ca trùng giờ. Không có ngày nào được lưu; vui lòng xem lại lịch.",
};

const SCHEDULE_CODE_MESSAGES: Record<string, string> = {
  INVALID_ATTENDANCE_INPUT: "Nhân viên đã có ca trùng giờ. Không có ngày nào được lưu; vui lòng xem lại lịch.",
  SHIFT_TOO_LONG: "Một ca dài tối đa 24 giờ.",
  EMPLOYEE_NOT_FOUND: "Không tìm thấy hồ sơ nhân viên trong ứng dụng.",
  EMPLOYEE_NOT_ACTIVE: "Hồ sơ nhân viên chưa ở trạng thái đang làm việc hoặc chưa đến ngày hiệu lực.",
  APP_VERSION_CHANGED: "Ứng dụng vừa được xuất bản lại; hãy tải lại trang rồi thử lại.",
  APP_VERSION_NOT_FOUND: "Ứng dụng chưa có phiên bản xuất bản; hãy xuất bản rồi thử lại.",
};

function scheduleMessage(error: ApiError): string {
  const raw = (error.message || "").trim();
  const known = SCHEDULE_MESSAGES[raw] ?? SCHEDULE_CODE_MESSAGES[error.code];
  if (known) return known;
  if (error.status === 403) return "Bạn không có quyền thực hiện thao tác này.";
  if (error.status === 404) return "Không tìm thấy dữ liệu; hãy tải lại trang.";
  if (error.status === 409) return "Lịch phân ca đã thay đổi hoặc bị trùng. Vui lòng tải lại.";
  if (error.status === 422) return `Dữ liệu chưa hợp lệ: ${raw || "kiểm tra lại các ô đã nhập."}`;
  // Lỗi khác (500, 503…): hiện đúng mã và câu lỗi máy chủ trả về để biết đang hỏng gì.
  return `Không thể lưu lịch ca — lỗi máy chủ ${error.status}${
    error.code && error.code !== `HTTP_${error.status}` ? ` (${error.code})` : ""
  }: ${raw || "không có mô tả"}.`;
}

async function run<T>(task: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await task() };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, status: error.status, code: error.code, message: scheduleMessage(error) };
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
