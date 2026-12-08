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

import { UnprocessableEntityException } from '@nestjs/common';
import { attendanceChecksum } from './attendance.checksum';
import type { AttendanceSnapshot, EmployeeRef } from './attendance.types';

/**
 * Field-limited, synthetic consumer contract. No controller or share resolver
 * is wired to this function. Integration must authorize every read through C2.
 */
export interface ConfirmedAttendanceProjection {
  schemaVersion: 1;
  tenantId: string;
  sourceAppId: string;
  sourceAppVersionId: string;
  snapshotId: string;
  periodId: string;
  revision: number;
  ruleVersion: string;
  confirmedAt: string;
  confirmedByMembershipId: string;
  snapshotHash: string;
  lines: Array<{
    employeeRef: EmployeeRef;
    assignmentId: string;
    /** Observed time, never payable minutes. */
    observedMinutes: number;
    sourceEventRefs: string[];
    sourceRequestRefs: string[];
  }>;
}

export function projectConfirmedAttendance(input: {
  tenantId: string;
  sourceAppId: string;
  sourceAppVersionId: string;
  snapshotId: string;
  confirmedAt: string;
  confirmedByMembershipId: string;
  snapshotHash: string;
  snapshot: AttendanceSnapshot;
}): ConfirmedAttendanceProjection {
  const { snapshot } = input;
  if (
    snapshot.status !== 'confirmed' ||
    snapshot.schemaVersion !== 1 ||
    !Number.isSafeInteger(snapshot.revision) ||
    snapshot.revision < 1 ||
    attendanceChecksum(snapshot) !== input.snapshotHash ||
    snapshot.lines.some(
      (line) =>
        line.employee.tenantId !== input.tenantId ||
        !Number.isSafeInteger(line.observedMinutes) ||
        line.observedMinutes < 0 ||
        line.eventIds.some((id) => !snapshot.sourceEventIds.includes(id)) ||
        line.approvedRequestIds.some(
          (id) => !snapshot.sourceRequestIds.includes(id),
        ),
    )
  ) {
    throw new UnprocessableEntityException(
      'Confirmed attendance snapshot failed integrity checks.',
    );
  }
  return {
    schemaVersion: 1,
    tenantId: input.tenantId,
    sourceAppId: input.sourceAppId,
    sourceAppVersionId: input.sourceAppVersionId,
    snapshotId: input.snapshotId,
    periodId: snapshot.periodId,
    revision: snapshot.revision,
    ruleVersion: snapshot.ruleVersion,
    confirmedAt: input.confirmedAt,
    confirmedByMembershipId: input.confirmedByMembershipId,
    snapshotHash: input.snapshotHash,
    lines: snapshot.lines.map((line) => ({
      employeeRef: line.employee,
      assignmentId: line.assignmentId,
      observedMinutes: line.observedMinutes,
      sourceEventRefs: [...line.eventIds],
      sourceRequestRefs: [...line.approvedRequestIds],
    })),
  };
}
