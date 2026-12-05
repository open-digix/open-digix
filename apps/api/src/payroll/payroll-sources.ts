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

import type { Period, PayrollScope } from './payroll.repository';

export const PAYROLL_SOURCE = Symbol('PAYROLL_SOURCE');

export interface PayrollSourceLine {
  readonly employeeRecordId: string;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly membershipId: string | null;
  /** Decimal strings keyed by rule-set input name. */
  readonly values: Record<string, string>;
}

export type PayrollSourceResult =
  | {
      readonly status: 'ok';
      readonly sourceType: 'employee_share' | 'attendance_snapshot';
      /** For example `attendance:<appId>:snapshot:<id>`. */
      readonly sourceRef: string;
      /** Source revision pinned into the batch, e.g. snapshot revision. */
      readonly sourceRevision: string;
      readonly lines: readonly PayrollSourceLine[];
    }
  | {
      readonly status: 'blocked_source';
      readonly reason: 'not_connected' | 'not_granted' | 'not_closed';
    };

/**
 * Port for Employee → Payroll and Attendance → Payroll inputs. The
 * integration PR binds an adapter that reads the Employee share resolver and
 * the closed attendance snapshot; until then every load is blocked.
 */
export interface PayrollSourcePort {
  load(scope: PayrollScope, period: Period): Promise<PayrollSourceResult>;
}

export class UnconnectedPayrollSource implements PayrollSourcePort {
  load(): Promise<PayrollSourceResult> {
    return Promise.resolve({
      status: 'blocked_source',
      reason: 'not_connected',
    });
  }
}
