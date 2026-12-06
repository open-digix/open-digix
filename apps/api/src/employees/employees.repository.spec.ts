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
    expect(sql).not.toContain('e.application_version_id =');
    expect(result.items[0]).toMatchObject({
      employeeCode: 'EMP-001',
      applicationVersionId: row.application_version_id,
    });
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
