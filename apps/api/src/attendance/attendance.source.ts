/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { EmployeeProjection, EmployeeRef } from './attendance.types';

/** Never accept an employee ref from a client as proof of sharing or identity. */
export interface EmployeeProjectionSource {
  selfEmployeeRef?(input: {
    tenantId: string;
    targetAppId: string;
    actorMembershipId: string;
  }): Promise<EmployeeRef | null>;
  resolve(input: {
    targetAppId: string;
    actorMembershipId: string;
    employee: EmployeeRef;
    at: string;
  }): Promise<EmployeeProjection>;
}

export const EMPLOYEE_PROJECTION_SOURCE = Symbol('EMPLOYEE_PROJECTION_SOURCE');

/**
 * Fail closed until C2 implements a field-scoped, revocable HR→Attendance
 * share resolver. Tests inject a synthetic source; production does not.
 */
@Injectable()
export class UnavailableEmployeeSource implements EmployeeProjectionSource {
  resolve(): Promise<EmployeeProjection> {
    return Promise.reject(
      new ServiceUnavailableException({
        error: {
          code: 'EMPLOYEE_SOURCE_UNAVAILABLE',
          message: 'Employee sharing has not been configured.',
        },
      }),
    );
  }
}

@Injectable()
export class EmployeeSourceAdapter {
  constructor(
    @Inject(EMPLOYEE_PROJECTION_SOURCE)
    readonly source: EmployeeProjectionSource,
  ) {}
}
