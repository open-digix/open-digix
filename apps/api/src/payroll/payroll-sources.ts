/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
