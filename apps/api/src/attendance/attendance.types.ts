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

/** Contract v1 for the independent Attendance slice. All fixtures are synthetic. */
export interface EmployeeRef {
  tenantId: string;
  sourceAppId: string;
  employeeId: string;
}

export interface EmployeeProjection {
  ref: EmployeeRef;
  membershipId: string | null;
  approverMembershipId: string | null;
  status: 'active' | 'inactive';
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceVersion: number;
  grantId: string;
  departmentRef?: string | null;
}

export interface Shift {
  id: string;
  tenantId: string;
  applicationId: string;
  applicationVersionId: string;
  name: string;
  timeZone: string;
  startsAt: string;
  endsAt: string;
}

export interface ShiftTemplate {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  timeZone: 'Asia/Ho_Chi_Minh';
  breakStartsAt: string | null;
  breakEndsAt: string | null;
}

/**
 * C0: one employee, one shift ID and one assignment ID, including overnight.
 * Dates are local to timeZone; instants are UTC and intervals are [start, end).
 * See docs/product/design/attendance-daily-shift-c0.md.
 */
export interface DailyShift {
  id: string;
  assignmentId: string;
  applicationVersionId: string;
  sourceVersion: number;
  employeeRef: EmployeeRef;
  localStartDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  templateId: string | null;
  /** The existing template has no version; this is a content fingerprint. */
  templateVersion: null;
  templateFingerprint: string | null;
  batchId: string | null;
  breakSnapshot: { startsAt: string; endsAt: string } | null;
  status: 'active' | 'cancelled';
  lockVersion: number;
  ruleVersion: null;
  calendarVersionId?: string | null;
  holidayOverrideReason?: string | null;
  relatedRequests?: {
    id: string;
    type: 'correction' | 'leave' | 'overtime';
    status: 'draft' | 'submitted' | 'approved' | 'rejected';
  }[];
}

export interface Assignment {
  id: string;
  shiftId: string;
  employee: EmployeeRef;
  startsAt: string;
  endsAt: string;
  /** Present for C0 daily shifts; absent on legacy shared shifts. */
  localStartDate?: string;
}

export interface AttendanceEvent {
  id: string;
  employee: EmployeeRef;
  kind: 'in' | 'out';
  eventAt: string;
  receivedAt: string;
  source: 'web' | 'device' | 'manual';
  sourceKey: string;
}

/** An approved clock correction is separate from immutable source events. */
export interface AttendanceAdjustment {
  id: string;
  employee: EmployeeRef;
  assignmentId: string;
  requestId: string;
  requestVersion: number;
  kind: 'in' | 'out';
  eventAt: string;
  evidence: string;
  reason: string;
  approvedByMembershipId: string;
  createdAt: string;
}

export interface AttendanceRequest {
  id: string;
  employee: EmployeeRef;
  createdByMembershipId: string;
  approverMembershipId: string;
  type: 'correction' | 'leave' | 'overtime';
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  startsAt: string;
  endsAt: string;
  approvedByMembershipId: string | null;
  lockVersion: number;
  reason?: string;
  decisionReason?: string | null;
  decidedAt?: string | null;
}

export interface AttendanceException {
  code:
    | 'MISSING_IN'
    | 'MISSING_OUT'
    | 'UNSCHEDULED'
    | 'PENDING_REQUEST'
    | 'UNRESOLVED_CORRECTION'
    | 'INVALID_ADJUSTMENT';
  employee: EmployeeRef;
  assignmentId?: string;
  eventId?: string;
}

export interface SnapshotLine {
  employee: EmployeeRef;
  assignmentId: string;
  dailyShiftId?: string;
  eventIds: string[];
  approvedRequestIds: string[];
  /** Observed minutes only. Not payable minutes or a wage calculation. */
  observedMinutes: number;
  /** Omitted for historical snapshots created before grace tracking. */
  punctuality?: {
    lateMinutes: number;
    earlyMinutes: number;
    graceMinutes: number;
    lateWithinGrace: boolean;
    earlyWithinGrace: boolean;
  } | null;
  /** Present only in schema v2. Never interpreted as payable minutes. */
  adjustedMinutes?: number;
  adjustmentIds?: string[];
}

export interface AttendanceSnapshot {
  periodId: string;
  revision: number;
  schemaVersion: 1 | 2;
  status: 'confirmed';
  ruleVersion: string;
  lines: SnapshotLine[];
  sourceEventIds: string[];
  sourceRequestIds: string[];
  sourceAdjustmentIds?: string[];
  excludedEventIds?: string[];
  excludedDecisionIds?: string[];
}
