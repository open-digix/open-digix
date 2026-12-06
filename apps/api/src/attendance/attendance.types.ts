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

export interface Assignment {
  id: string;
  shiftId: string;
  employee: EmployeeRef;
  startsAt: string;
  endsAt: string;
}

export interface AttendanceEvent {
  id: string;
  employee: EmployeeRef;
  kind: 'in' | 'out';
  eventAt: string;
  receivedAt: string;
  source: 'web' | 'device' | 'manual';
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
}

export interface AttendanceException {
  code:
    | 'MISSING_IN'
    | 'MISSING_OUT'
    | 'UNSCHEDULED'
    | 'PENDING_REQUEST'
    | 'UNRESOLVED_CORRECTION';
  employee: EmployeeRef;
  assignmentId?: string;
}

export interface SnapshotLine {
  employee: EmployeeRef;
  assignmentId: string;
  eventIds: string[];
  approvedRequestIds: string[];
  /** Observed minutes only. Not payable minutes or a wage calculation. */
  observedMinutes: number;
}

export interface AttendanceSnapshot {
  periodId: string;
  revision: number;
  schemaVersion: 1;
  status: 'confirmed';
  ruleVersion: string;
  lines: SnapshotLine[];
  sourceEventIds: string[];
  sourceRequestIds: string[];
}
