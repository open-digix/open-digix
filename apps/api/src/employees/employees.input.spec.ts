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
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  parseCreateEmployeeBody,
  parseDeleteEmployeeBody,
  parseListEmployeesQuery,
  parseProvisionEmployeeAccountBody,
  parseUpdateEmployeeBody,
  requireEmployeeIdempotencyKey,
} from './employees.input';

const validBody = {
  employeeCode: ' EMP-001 ',
  fullName: ' Nguyễn Văn A ',
  effectiveFrom: '2026-12-01T08:00:00+07:00',
};

describe('employees input', () => {
  it('normalizes a safe employee profile and defaults the status', () => {
    expect(parseCreateEmployeeBody(validBody)).toMatchObject({
      employeeCode: 'EMP-001',
      fullName: 'Nguyễn Văn A',
      employmentStatus: 'active',
      effectiveFrom: '2026-12-01T01:00:00.000Z',
      effectiveTo: null,
    });
  });

  it('rejects sensitive or unknown fields instead of storing them', () => {
    expect(() =>
      parseCreateEmployeeBody({
        ...validBody,
        salary: 10000000,
        nationalId: 'secret',
        password: 'secret',
      }),
    ).toThrow(BadRequestException);
  });

  it('does not accept account membership in create or update input', () => {
    expect(() =>
      parseCreateEmployeeBody({
        ...validBody,
        accountMembershipId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      parseUpdateEmployeeBody({
        ...validBody,
        expectedVersion: 1,
        accountMembershipId: null,
      }),
    ).toThrow(BadRequestException);
  });

  it('validates the effective range and update version', () => {
    expect(() =>
      parseCreateEmployeeBody({
        ...validBody,
        effectiveTo: '2026-11-30T00:00:00Z',
      }),
    ).toThrow(BadRequestException);
    expect(
      parseUpdateEmployeeBody({ ...validBody, expectedVersion: 2 }),
    ).toMatchObject({ expectedVersion: 2 });
    expect(() =>
      parseUpdateEmployeeBody({ ...validBody, expectedVersion: 0 }),
    ).toThrow(BadRequestException);
  });

  it('bounds list queries and validates cursors and statuses', () => {
    expect(
      parseListEmployeesQuery({ limit: '25', status: 'on_leave' }),
    ).toEqual({ limit: 25, status: 'on_leave' });
    expect(() => parseListEmployeesQuery({ status: 'unknown' })).toThrow(
      BadRequestException,
    );
    expect(() => parseListEmployeesQuery({ limit: '101' })).toThrow(
      UnprocessableEntityException,
    );
  });

  it('requires an idempotency key for writes', () => {
    expect(() => requireEmployeeIdempotencyKey(undefined)).toThrow(
      UnprocessableEntityException,
    );
    expect(requireEmployeeIdempotencyKey(' employee-create-1 ')).toBe(
      'employee-create-1',
    );
  });

  it('requires a reason and positive version for employee deletion', () => {
    expect(
      parseDeleteEmployeeBody({
        reason: '  Đã nghỉ việc  ',
        expectedVersion: 2,
      }),
    ).toEqual({ reason: 'Đã nghỉ việc', expectedVersion: 2 });
    for (const body of [
      { reason: '', expectedVersion: 1 },
      { reason: 'Đã nghỉ việc', expectedVersion: 0 },
      { reason: 'Đã nghỉ việc', expectedVersion: 1, employeeCode: 'NV-1' },
    ]) {
      expect(() => parseDeleteEmployeeBody(body)).toThrow(BadRequestException);
    }
  });

  it('parses and normalizes account provisioning input', () => {
    expect(
      parseProvisionEmployeeAccountBody({
        username: '  nguyen.a ',
        roleCode: ' HR_Manager ',
        expectedVersion: 3,
        email: 'A@EXAMPLE.TEST',
      }),
    ).toEqual({
      username: 'nguyen.a',
      roleCode: 'hr_manager',
      expectedVersion: 3,
      email: 'a@example.test',
    });
  });

  it('rejects a password or unknown field in account provisioning input', () => {
    expect(() =>
      parseProvisionEmployeeAccountBody({
        username: 'nguyen.a',
        roleCode: 'hr_manager',
        expectedVersion: 1,
        password: 'do-not-store',
      }),
    ).toThrow(BadRequestException);
  });
});
