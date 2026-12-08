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
