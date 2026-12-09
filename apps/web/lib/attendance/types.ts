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

export interface EmployeeRef {
  sourceAppId: string;
  employeeId: string;
}
export interface Shift {
  id: string;
  name: string;
  timeZone: string;
  startsAt: string;
  endsAt: string;
}
export interface Assignment {
  id: string;
  shiftId: string;
  employee: EmployeeRef;
  startsAt: string;
  endsAt: string;
}
export interface Event {
  id: string;
  employee: EmployeeRef;
  kind: "in" | "out";
  eventAt: string;
  receivedAt: string;
  source: "web" | "device" | "manual";
  sourceKey: string;
}
export interface EventDetail extends Event {
  relatedShifts: Assignment[];
}
export interface Request {
  id: string;
  employee: EmployeeRef;
  type: "correction" | "leave" | "overtime";
  status: "draft" | "submitted" | "approved" | "rejected";
  startsAt: string;
  endsAt: string;
  createdByMembershipId: string;
  approverMembershipId: string;
  lockVersion: number;
  reason?: string;
  decisionReason?: string | null;
  decidedAt?: string | null;
}
export interface RequestDetail extends Request {
  relatedShifts?: Assignment[];
  adjustments?: Array<{
    id: string;
    assignmentId: string;
    kind: "in" | "out";
    eventAt: string;
    evidence: string;
    reason: string;
    requestVersion: number;
    approvedByMembershipId: string;
  }>;
  history: Array<{
    fromStatus: Request['status'];
    toStatus: Request['status'];
    actorMembershipId: string;
    reason: string | null;
    lockVersion: number;
    changedAt: string;
  }>;
}
export interface Period {
  id: string;
  startsAt: string;
  endsAt: string;
  ruleVersion: string;
  lateGraceMinutes?: number;
  latestRevision: number;
}
export interface AttendanceReadable {
  shifts: boolean;
  assignments: boolean;
  events: boolean;
  requests: boolean;
  periods: boolean;
}
export interface AttendancePolicy {
  version: string;
  timeZone: string;
  period: "calendar_month";
  cutoffWorkingDays: number;
  cutoffHour: number;
  lateGraceMinutes: number;
  officeShift: {
    startsAt: string;
    endsAt: string;
    breakStartsAt: string;
    breakEndsAt: string;
  };
  approvalRequiredFor: readonly string[];
  selfApprovalAllowed: boolean;
  missingPunchIsException: boolean;
  correctionRequiresEvidence: boolean;
}
export interface Review {
  summary?: {
    lineCount: number;
    observedMinutes: number;
    adjustedMinutes: number | null;
    exceptionCount: number;
    ruleVersion: string;
    employees?: Array<{
      employee: EmployeeRef;
      shiftCount: number;
      observedMinutes: number;
      adjustedMinutes: number | null;
      exceptionCount: number;
    }>;
  };
  lines: Array<{
    assignmentId: string;
    dailyShiftId?: string | null;
    employee: EmployeeRef;
    eventIds: string[];
    approvedRequestIds: string[];
    observedMinutes: number;
    punctuality?: {
      lateMinutes: number;
      earlyMinutes: number;
      graceMinutes: number;
      lateWithinGrace: boolean;
      earlyWithinGrace: boolean;
    } | null;
    adjustedMinutes?: number;
    adjustmentIds?: string[];
  }>;
  exceptions: Array<{
    code: string;
    employee: EmployeeRef;
    assignmentId?: string;
    eventId?: string;
    event?: Event;
  }>;
  excludedEvents?: Array<{
    event: Event;
    decision: {
      id: string;
      eventId: string;
      action: "exclude";
      reason: string;
      actorMembershipId: string;
      createdAt: string;
    };
  }>;
}
export interface TimesheetPage {
  items: Array<{
    assignment: Assignment;
    line: Review["lines"][number];
    exceptions: Review["exceptions"];
    adjustments?: NonNullable<RequestDetail["adjustments"]>;
  }>;
  nextOffset: number | null;
  ruleVersion: string;
  sourceComplete: boolean;
}
export interface TimesheetMatrix {
  days: string[];
  rows: Array<{
    employee: EmployeeRef;
    cells: Array<{
      date: string;
      status: "no_shift" | "ok" | "exception";
      shifts: TimesheetPage["items"];
    }>;
    totals: {
      shiftCount: number;
      observedMinutes: number;
      adjustedMinutes: number | null;
      exceptionCount: number;
      /** Punches outside every shift; already included in exceptionCount. */
      unscheduledEventCount?: number;
    };
  }>;
  nextOffset: number | null;
  ruleVersion: string;
  timeZone: string;
  sourceComplete: boolean;
}
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };
