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

import type { Pool } from 'pg';
import { EmployeesRepository } from './employees.repository';

const row = {
  id: '11111111-1111-4111-8111-111111111111',
  tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  application_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  application_version_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  employee_code: 'EMP-001',
  full_name: 'Nguyễn Văn A',
  work_email: null,
  work_phone: null,
  department_ref: null,
  position_ref: null,
  account_membership_id: null,
  account_user_id: null,
  approver_membership_id: null,
  employment_status: 'active',
  effective_from: new Date('2026-12-01T00:00:00Z'),
  effective_to: null,
  created_by_membership_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  lock_version: 1,
  created_at: new Date('2026-12-01T00:00:00Z'),
  created_at_cursor: '2026-12-01T00:00:00.000Z',
  updated_at: new Date('2026-12-01T00:00:00Z'),
};

describe('EmployeesRepository', () => {
  it('finds an active employee by code within the tenant and application', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [row] });
    const repository = new EmployeesRepository({ query } as unknown as Pool);
    const employee = await repository.findByCode(
      row.tenant_id,
      row.application_id,
      row.employee_code,
    );
    expect(employee?.id).toBe(row.id);
    expect(employee?.lockVersion).toBe(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(
        /e\.tenant_id = \$1[\s\S]*e\.application_id = \$2[\s\S]*e\.employee_code = \$3[\s\S]*e\.deleted_at IS NULL/,
      ),
      [row.tenant_id, row.application_id, row.employee_code],
    );
  });

  it('rolls back and releases the connection after a duplicate code insert', async () => {
    const release = jest.fn();
    const query = jest.fn((sql: string) => {
      if (sql.includes('INSERT INTO employee_records')) {
        return Promise.reject(
          Object.assign(new Error('duplicate code'), {
            code: '23505',
            constraint: 'employee_records_tenant_app_code_unique',
          }),
        );
      }
      return Promise.resolve({ rows: [] });
    });
    const repository = new EmployeesRepository({
      connect: jest.fn().mockResolvedValue({ query, release }),
    } as unknown as Pool);
    await expect(
      repository.create({
        tenantId: row.tenant_id,
        applicationId: row.application_id,
        createdByMembershipId: row.created_by_membership_id,
        body: {
          employeeCode: row.employee_code,
          fullName: row.full_name,
          workEmail: null,
          workPhone: null,
          departmentRef: null,
          positionRef: null,
          approverMembershipId: null,
          employmentStatus: 'active',
          effectiveFrom: '2026-12-01T00:00:00.000Z',
          effectiveTo: null,
        },
      }),
    ).rejects.toMatchObject({ code: '23505' });
    expect(query.mock.calls.map((call) => call[0])).toEqual(
      expect.arrayContaining(['BEGIN', 'ROLLBACK']),
    );
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('rejects an approver membership outside the active tenant', async () => {
    const release = jest.fn();
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new EmployeesRepository({
      connect: jest.fn().mockResolvedValue({ query, release }),
    } as unknown as Pool);
    await expect(
      repository.create({
        tenantId: row.tenant_id,
        applicationId: row.application_id,
        createdByMembershipId: row.created_by_membership_id,
        body: {
          employeeCode: row.employee_code,
          fullName: row.full_name,
          workEmail: null,
          workPhone: null,
          departmentRef: null,
          positionRef: null,
          approverMembershipId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          employmentStatus: 'active',
          effectiveFrom: '2026-12-01T00:00:00.000Z',
          effectiveTo: null,
        },
      }),
    ).rejects.toMatchObject({ name: 'EmployeeMembershipNotFoundError' });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('tenant_id = $1'),
      [row.tenant_id, ['eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee']],
    );
    expect(query).toHaveBeenCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('preserves an existing account link during an ordinary profile update', async () => {
    const accountId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const query = jest.fn((sql: string, _params?: unknown[]) => {
      void _params;
      if (sql.includes('SELECT id, account_membership_id'))
        return Promise.resolve({
          rows: [
            {
              id: row.id,
              account_membership_id: accountId,
              approver_membership_id: null,
              department_ref: null,
              position_ref: null,
              effective_from: row.effective_from,
              effective_to: null,
              lock_version: 1,
            },
          ],
        });
      if (sql.includes('UPDATE employee_records'))
        return Promise.resolve({ rows: [{ id: row.id }] });
      return Promise.resolve({ rows: [] });
    });
    const poolQuery = jest.fn().mockResolvedValue({
      rows: [{ ...row, account_membership_id: accountId }],
    });
    const repository = new EmployeesRepository({
      connect: jest.fn().mockResolvedValue({ query, release: jest.fn() }),
      query: poolQuery,
    } as unknown as Pool);
    const result = await repository.updateIfVersionMatches({
      tenantId: row.tenant_id,
      applicationId: row.application_id,
      employeeId: row.id,
      updatedByMembershipId: row.created_by_membership_id,
      body: {
        employeeCode: row.employee_code,
        fullName: 'Tên mới',
        workEmail: null,
        workPhone: null,
        departmentRef: null,
        positionRef: null,
        approverMembershipId: null,
        employmentStatus: 'active',
        effectiveFrom: row.effective_from.toISOString(),
        effectiveTo: null,
        expectedVersion: 1,
      },
    });
    const update = query.mock.calls.find((call) =>
      call[0].includes('UPDATE employee_records'),
    );
    expect(update?.[1]?.[9]).toBe(accountId);
    expect(result?.accountMembershipId).toBe(accountId);
  });

  it('does not create an assignment when only the phone changes', async () => {
    const effectiveFrom = new Date('2026-12-09T07:30:00.000Z');
    const effectiveTo = new Date('2027-01-01T08:00:00.000Z');
    const query = jest.fn((sql: string) => {
      if (sql.includes('SELECT id, account_membership_id')) {
        return Promise.resolve({
          rows: [
            {
              id: row.id,
              account_membership_id: null,
              approver_membership_id: null,
              department_ref: 'dept-1',
              position_ref: 'role-1',
              effective_from: effectiveFrom,
              effective_to: effectiveTo,
              lock_version: 1,
            },
          ],
        });
      }
      if (sql.includes('UPDATE employee_records'))
        return Promise.resolve({ rows: [{ id: row.id }] });
      return Promise.resolve({ rows: [] });
    });
    const repository = new EmployeesRepository({
      connect: jest.fn().mockResolvedValue({ query, release: jest.fn() }),
      query: jest.fn().mockResolvedValue({ rows: [row] }),
    } as unknown as Pool);
    await repository.updateIfVersionMatches({
      tenantId: row.tenant_id,
      applicationId: row.application_id,
      employeeId: row.id,
      updatedByMembershipId: row.created_by_membership_id,
      body: {
        employeeCode: row.employee_code,
        fullName: row.full_name,
        workEmail: row.work_email,
        workPhone: '0909999999',
        departmentRef: 'dept-1',
        positionRef: 'role-1',
        approverMembershipId: null,
        employmentStatus: 'active',
        effectiveFrom: effectiveFrom.toISOString(),
        effectiveTo: effectiveTo.toISOString(),
        expectedVersion: 1,
      },
    });
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO employee_assignments'),
      ),
    ).toBe(false);
  });
  it('lists records by tenant and application without pinning reads to a version', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [row] });
    const repository = new EmployeesRepository({ query } as unknown as Pool);

    const result = await repository.list(row.tenant_id, row.application_id, {
      limit: 20,
    });

    const firstCall = query.mock.calls[0] as [string, unknown[]];
    const sql = firstCall[0];
    expect(sql).toContain('e.tenant_id = $1');
    expect(sql).toContain('e.application_id = $2');
    expect(sql).toContain('e.deleted_at IS NULL');
    expect(sql).not.toContain('e.application_version_id =');
    expect(result.items[0]).toMatchObject({
      employeeCode: 'EMP-001',
      applicationVersionId: row.application_version_id,
    });
  });

  it('soft-deletes only a live row at the expected version and restores only deleted rows', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [row] });
    const repository = new EmployeesRepository({ query } as unknown as Pool);
    await expect(
      repository.softDeleteIfVersionMatches({
        tenantId: row.tenant_id,
        applicationId: row.application_id,
        employeeId: row.id,
        expectedVersion: 1,
        deletedByMembershipId: row.created_by_membership_id,
      }),
    ).resolves.toMatchObject({ id: row.id });
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/deleted_at IS NULL/),
      [
        row.tenant_id,
        row.application_id,
        row.id,
        row.created_by_membership_id,
        1,
      ],
    );
    await repository.restoreIfDeleted({
      tenantId: row.tenant_id,
      applicationId: row.application_id,
      employeeId: row.id,
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('deleted_at IS NOT NULL'),
      [row.tenant_id, row.application_id, row.id],
    );
  });

  it('checks the latest published feature gate by tenant and application', async () => {
    const query = jest
      .fn()
      .mockResolvedValue({ rows: [{ feature_enabled: true }] });
    const repository = new EmployeesRepository({ query } as unknown as Pool);

    await expect(
      repository.getPublishedFeatureStatus(
        row.tenant_id,
        row.application_id,
        'hr.employees',
      ),
    ).resolves.toBe('enabled');
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("status = 'published'"),
      expect.arrayContaining([
        row.tenant_id,
        row.application_id,
        JSON.stringify({ features: [{ id: 'hr.employees', version: 1 }] }),
      ]),
    );
  });

  it('loads assignment and membership-link history by tenant, app and employee', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const repository = new EmployeesRepository({ query } as unknown as Pool);

    await expect(
      repository.history(row.tenant_id, row.application_id, row.id),
    ).resolves.toEqual({ assignments: [], membershipLinks: [] });
    expect(query).toHaveBeenCalledTimes(2);
    for (const [sql, params] of query.mock.calls as [string, unknown[]][]) {
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('application_id = $2');
      expect(sql).toContain('employee_id = $3');
      expect(params).toEqual([row.tenant_id, row.application_id, row.id]);
    }
  });
});
