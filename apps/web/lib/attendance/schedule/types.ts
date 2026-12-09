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

/*
 * Kiểu dữ liệu UI lịch ca theo ngày (Gói 02), khớp API thật trên main:
 * docs/product/design/attendance-daily-shift-c0.md và attendance-daily-api-contract.md.
 * Mọi chỗ gọi API đi qua ./actions.ts; actions chuyển payload API sang kiểu dưới đây.
 */

export type { ShiftTemplate } from "../scheduling-actions";

export interface ScheduleEmployeeRef {
  sourceAppId: string;
  employeeId: string;
}

export interface ScheduleTeam {
  sourceAppId: string;
  teamId: string;
}

export interface ScheduleTeamsResult {
  items: ScheduleTeam[];
  allTeams: boolean;
}

export interface ScheduleEmployee {
  employeeRef: ScheduleEmployeeRef;
  employeeCode: string;
  fullName: string;
}

export type DailyShiftStatus = "active" | "cancelled";

/** DailyShift C0: một ca của một nhân viên, một ID kể cả ca qua đêm. */
export interface DailyShift {
  id: string;
  assignmentId?: string;
  applicationVersionId?: string;
  sourceVersion?: number;
  employeeRef: ScheduleEmployeeRef & { tenantId?: string };
  /** Ngày nghiệp vụ theo timezone của ca; ca qua đêm thuộc ngày bắt đầu. */
  localStartDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  templateId?: string | null;
  /** UI gắn thêm từ danh sách mẫu ca (API không trả tên). */
  templateName?: string | null;
  templateVersion?: null;
  templateFingerprint?: string | null;
  batchId?: string | null;
  /** Giờ nghỉ tham chiếu HH:mm, KHÔNG khấu trừ khỏi phút công. */
  breakSnapshot?: { startsAt: string; endsAt: string } | null;
  status: DailyShiftStatus;
  lockVersion: number;
  ruleVersion?: null;
  calendarVersionId?: string | null;
  holidayOverrideReason?: string | null;
  relatedRequests?: {
    id: string;
    type: "correction" | "leave" | "overtime";
    status: "draft" | "submitted" | "approved" | "rejected";
  }[];
  /**
   * C0 chưa trả cờ này. Để sẵn cho khi API báo trước xung đột/khóa;
   * hiện chặn chứng cứ chỉ biết khi hủy (409 SCHEDULE_EVIDENCE_LOCKED).
   */
  flags?: {
    conflict?: boolean;
    hasEvents?: boolean;
    periodLocked?: boolean;
    sourceInactive?: boolean;
  };
}

/** C0 chưa có lịch lễ; giữ kiểu cho lưới khi API bổ sung. */
export interface ScheduleDayMark {
  date: string;
  kind: "holiday" | "off";
  label: string;
  calendarVersionId?: string;
}

export interface SchedulePreviewInput {
  templateId: string;
  employeeRefs: ScheduleEmployeeRef[];
  fromDate: string;
  toDate: string;
  /** UI: 1 = thứ Hai … 7 = Chủ nhật (actions đổi sang Chủ nhật = 0 cho API). */
  weekdays: number[];
  excludedDates: string[];
  teamId?: string;
  holidayOverrides?: { date: string; reason: string }[];
}

/** create=ready, exists=existing, conflict=overlap|closed_period, invalid=unavailable. */
export type SchedulePreviewOutcome =
  "create" | "exists" | "conflict" | "invalid";

export type ScheduleCandidateStatus =
  | "ready"
  | "overlap"
  | "existing"
  | "unavailable"
  | "closed_period"
  | "holiday";

export interface SchedulePreviewItem {
  employeeRef: ScheduleEmployeeRef;
  localStartDate: string;
  startsAt: string;
  endsAt: string;
  outcome: SchedulePreviewOutcome;
  status: ScheduleCandidateStatus;
  dayMark?: "holiday" | "rest" | null;
  calendarVersionId?: string | null;
}

export interface SchedulePreview {
  previewToken: string;
  /** Server quyết định; chỉ true khi mọi ca đều ready. */
  canApply: boolean;
  summary: {
    selectedDates: number;
    excludedDates: number;
    toCreate: number;
    existing: number;
    conflicts: number;
    closedPeriod: number;
    invalidEmployees: number;
  };
  items: SchedulePreviewItem[];
}

export interface ScheduleApplyResult {
  batchId: string;
  created: number;
  replayed: boolean;
}

export interface ScheduleListResult {
  items: DailyShift[];
  employees: ScheduleEmployee[];
  dayMarks?: ScheduleDayMark[];
  nextCursor: string | null;
}

export interface ShiftHistoryEntry {
  at: string;
  action: "created" | "cancelled" | "changed";
  reason?: string | null;
  fromStartsAt?: string | null;
  fromEndsAt?: string | null;
  toStartsAt?: string | null;
  toEndsAt?: string | null;
}

export interface DailyShiftDetail {
  shift: DailyShift;
  employee: ScheduleEmployee | null;
  history: ShiftHistoryEntry[];
}

export type ScheduleResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };
