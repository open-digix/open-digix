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
}
export interface Period {
  id: string;
  startsAt: string;
  endsAt: string;
  ruleVersion: string;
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
  lines: Array<{
    assignmentId: string;
    employee: EmployeeRef;
    eventIds: string[];
    approvedRequestIds: string[];
    observedMinutes: number;
  }>;
  exceptions: Array<{
    code: string;
    employee: EmployeeRef;
    assignmentId?: string;
  }>;
}
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };
