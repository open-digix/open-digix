/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type {
  EmployeeContractProvider,
  EmployeeContractReadRequest,
  EmployeeDataContract,
} from './employee-contract.types';

/**
 * Stable provider boundary for Attendance and Payroll integrations.
 * Implementations must enforce tenant/app/grant/permission scope server-side.
 */
export type EmployeeDataProvider = EmployeeContractProvider;

export type EmployeeContractReader = {
  read(
    request: EmployeeContractReadRequest,
  ): Promise<readonly EmployeeDataContract[]>;
};
