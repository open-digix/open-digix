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

const REQUEST_TYPE_LABELS: Record<string, string> = {
  correction: "Cập nhật công",
  leave: "Nghỉ phép",
  overtime: "Làm thêm",
};

const REQUEST_STATUS_LABELS: Record<string, string> = {
  draft: "Bản nháp",
  submitted: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Từ chối",
};

const EVENT_KIND_LABELS: Record<string, string> = {
  in: "Vào ca",
  out: "Ra ca",
};

const EXCEPTION_LABELS: Record<string, string> = {
  MISSING_IN: "Thiếu giờ vào",
  MISSING_OUT: "Thiếu giờ ra",
  UNSCHEDULED: "Chấm công ngoài ca",
  PENDING_REQUEST: "Đơn đang chờ duyệt",
  UNRESOLVED_CORRECTION: "Đơn cập nhật công chưa có bút toán",
  INVALID_ADJUSTMENT: "Bút toán điều chỉnh cần kiểm tra",
};

export function attendanceRequestTypeLabel(value: string): string {
  return REQUEST_TYPE_LABELS[value] ?? "Đơn chấm công";
}

export function attendanceRequestStatusLabel(value: string): string {
  return REQUEST_STATUS_LABELS[value] ?? "Đang xử lý";
}

export function attendanceEventKindLabel(value: string): string {
  return EVENT_KIND_LABELS[value] ?? "Sự kiện chấm công";
}

export function attendanceExceptionLabel(value: string): string {
  return EXCEPTION_LABELS[value] ?? "Ngoại lệ cần kiểm tra";
}

/** Employee references are API identifiers; the attendance contract does not include display names. */
export function attendanceEmployeeLabel(employee?: unknown): string {
  void employee;
  return "Nhân viên liên quan";
}

export function attendanceTimeZoneLabel(value: string): string {
  if (value === "Asia/Ho_Chi_Minh") return "GMT +7";
  if (value === "UTC") return "UTC";
  return "Múi giờ doanh nghiệp";
}

export function attendanceDateTimeLabel(value: string, timeZone = "Asia/Ho_Chi_Minh"): string {
  if (/^\d{2}:\d{2}(?::\d{2})?$/.test(value)) return value.slice(0, 5);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Thời gian chưa xác định";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone,
      dateStyle: "short",
      timeStyle: "short",
    }).format(date);
  } catch {
    return "Thời gian chưa xác định";
  }
}

export function attendanceTimeRangeLabel(
  startsAt: string,
  endsAt: string,
  timeZone = "Asia/Ho_Chi_Minh",
): string {
  return `${attendanceDateTimeLabel(startsAt, timeZone)} → ${attendanceDateTimeLabel(endsAt, timeZone)}`;
}

export function attendancePolicyVersionLabel(value?: string): string {
  if (!value || !value.trim()) return "Chưa có cấu hình";
  if (value === "vn-office-v1") return "Quy tắc chấm công Việt Nam – phiên bản 1";
  const versionMatch = value.match(/(?:^|-)[vV](\d+)$/);
  return versionMatch ? `Phiên bản ${versionMatch[1]}` : "Phiên bản đang áp dụng";
}
