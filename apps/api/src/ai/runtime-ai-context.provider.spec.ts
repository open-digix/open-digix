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

import { ForbiddenException } from '@nestjs/common';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import {
  classifyRuntimeDomains,
  isRuntimeDataQuestion,
  RUNTIME_DATA_READ_ALL_PERMISSION,
  RuntimeAiContextProvider,
} from './runtime-ai-context.provider';

describe('RuntimeAiContextProvider', () => {
  const query = jest.fn<
    Promise<{ rows: unknown[] }>,
    [sql: string, params: unknown[]]
  >();
  const requirePermission = jest.fn<
    Promise<unknown>,
    [scope: unknown, permission: string]
  >();
  const scope = {
    tenantId: 'tenant-id',
    applicationId: 'application-id',
    applicationVersionId: 'version-id',
    membershipId: 'membership-id',
  };
  let provider: RuntimeAiContextProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    requirePermission.mockImplementation((_scope, permission) =>
      permission === RUNTIME_DATA_READ_ALL_PERMISSION
        ? Promise.reject(new ForbiddenException())
        : Promise.resolve({}),
    );
    provider = new RuntimeAiContextProvider(
      { query } as never,
      { requirePermission } as unknown as AppAuthorizationService,
    );
  });

  it('classifies only supported ERP domains', () => {
    expect(classifyRuntimeDomains('Tồn kho và yêu cầu mua gần đây')).toEqual([
      'inventory',
      'purchase_requests',
    ]);
    expect(classifyRuntimeDomains('Chào bạn')).toEqual([]);
  });

  it('classifies product-code questions as material queries', () => {
    expect(
      classifyRuntimeDomains('Cho tôi thông tin về mã sản phẩm VT-UUY29-e'),
    ).toEqual(['materials']);
    expect(classifyRuntimeDomains('Tìm mã hàng đang có trong kho')).toEqual([
      'materials',
    ]);
  });

  it('classifies employee questions and reads bounded current employee fields', async () => {
    expect(
      classifyRuntimeDomains('Liệt kê nhân viên phòng ban hiện tại'),
    ).toEqual(['employees']);
    query
      .mockResolvedValueOnce({
        rows: [
          { version: 3, definition: { features: [{ id: 'hr.employees' }] } },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            employee_code: 'EMP-001',
            full_name: 'Nguyễn Văn A',
            work_email: 'a@example.test',
            department_ref: 'engineering',
            position_ref: 'developer',
            employment_status: 'active',
            effective_from: new Date('2026-12-01T00:00:00.000Z'),
            effective_to: null,
          },
        ],
      });

    const result = await provider.resolve(scope, 'Liệt kê nhân viên hiện tại');

    expect(result).toHaveLength(1);
    expect(result[0]?.domain).toBe('employees');
    expect(result[0]?.content).toContain('EMP-001');
    expect(result[0]?.requiredPermissions).toEqual([
      'hr.employees.employees.read',
    ]);
    expect(query.mock.calls[1][0]).toContain('FROM employee_records');
    expect(query.mock.calls[1][0]).toContain('LIMIT 25');
  });

  it('filters unlinked employees before the row limit and describes their account status', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          { version: 2, definition: { features: [{ id: 'hr.employees' }] } },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            employee_code: 'EMP-006',
            full_name: 'Nhân viên chưa liên kết',
            work_email: 'employee@example.test',
            department_ref: null,
            position_ref: null,
            employment_status: 'active',
            account_membership_id: null,
            effective_from: new Date('2026-12-01T00:00:00.000Z'),
            effective_to: null,
          },
        ],
      });

    const result = await provider.resolve(
      scope,
      'Nhân viên nào chưa liên kết tài khoản?',
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.content).toContain('EMP-006: Nhân viên chưa liên kết;');
    expect(result[0]?.content).toContain('tài khoản chưa liên kết');
    expect(query.mock.calls[1][0]).toMatch(
      /e\.account_membership_id IS NULL[\s\S]*LIMIT 25/,
    );
    expect(query.mock.calls[1][1]).toEqual([
      'tenant-id',
      'application-id',
      'membership-id',
    ]);
    expect(
      isRuntimeDataQuestion('Nhân viên nào chưa liên kết tài khoản?'),
    ).toBe(true);
  });

  it('describes linked accounts in the general employee list without exposing account IDs', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          { version: 2, definition: { features: [{ id: 'hr.employees' }] } },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            employee_code: 'EMP-001',
            full_name: 'Nhân viên đã liên kết',
            work_email: null,
            department_ref: null,
            position_ref: null,
            employment_status: 'active',
            account_membership_id: 'linked-membership-id',
            effective_from: new Date('2026-12-01T00:00:00.000Z'),
            effective_to: null,
          },
        ],
      });

    const result = await provider.resolve(scope, 'Danh sách nhân viên');

    expect(result[0]?.content).toContain('tài khoản đã liên kết');
    expect(result[0]?.content).not.toContain('linked-membership-id');
    expect(query.mock.calls[1][0]).not.toContain(
      'e.account_membership_id IS NULL',
    );
  });

  it('separates live-data intent from conceptual questions', () => {
    expect(isRuntimeDataQuestion('Tồn kho hiện tại bao nhiêu?')).toBe(true);
    expect(isRuntimeDataQuestion('Tồn kho tính thế nào?')).toBe(false);
  });

  it('returns cross-version inventory evidence with live permission', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          { version: 2, definition: { features: [{ id: 'erp.inventory' }] } },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            sku: 'MAT-001',
            name: 'Laptop',
            unit: 'cái',
            quantity: 12,
          },
        ],
      });

    const result = await provider.resolve(
      scope,
      'Tồn kho hiện tại là bao nhiêu?',
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.domain).toBe('inventory');
    expect(result[0]?.sourceId).toBe('version-id');
    expect(result[0]?.sourceVersion).toBe(2);
    expect(result[0]?.content).toContain('MAT-001');
    expect(requirePermission).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-id' }),
      'erp.inventory.stock.read',
    );
    expect(query).toHaveBeenNthCalledWith(2, expect.any(String), [
      'tenant-id',
      'application-id',
      'membership-id',
    ]);
  });

  it('reads all supported business domains with bounded cross-version queries', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT version'))
        return Promise.resolve({
          rows: [
            {
              version: 2,
              definition: {
                features: [
                  { id: 'erp.materials' },
                  { id: 'erp.inventory' },
                  { id: 'erp.purchase_requests' },
                ],
              },
            },
          ],
        });
      if (sql.includes('FROM purchase_requests')) {
        return Promise.resolve({
          rows: [
            {
              request_id: 'request-1',
              status: 'submitted',
              sku: 'MAT-001',
              name: 'Laptop',
              quantity: 3,
              created_at: new Date('2026-12-05T10:00:00.000Z'),
            },
          ],
        });
      }
      if (sql.includes('FROM inventory_receipts')) {
        return Promise.resolve({
          rows: [
            {
              receipt_id: 'receipt-1',
              purchase_request_id: 'request-1',
              sku: 'MAT-001',
              name: 'Laptop',
              quantity: 3,
              created_at: new Date('2026-12-05T11:00:00.000Z'),
            },
          ],
        });
      }
      if (sql.includes('FROM materials m')) {
        return Promise.resolve({
          rows: [{ sku: 'MAT-001', name: 'Laptop', unit: 'cai', quantity: 12 }],
        });
      }
      return Promise.resolve({
        rows: [{ sku: 'MAT-001', name: 'Laptop', unit: 'cai', note: null }],
      });
    });

    const result = await provider.resolve(
      scope,
      'product code inventory purchase approval receipt',
    );

    expect(result.map((item) => item.domain)).toEqual([
      'materials',
      'inventory',
      'purchase_requests',
      'receipts',
    ]);
    expect(result).toHaveLength(4);
    expect(result.every((item) => item.sourceId === 'version-id')).toBe(true);
    expect(result.every((item) => item.sourceVersion === 2)).toBe(true);
    expect(result.map((item) => item.content)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('MAT-001'),
        expect.stringContaining('request-1'),
        expect.stringContaining('receipt-1'),
      ]),
    );

    expect(requirePermission.mock.calls.map((call) => call[1])).toEqual([
      'erp.materials.materials.read',
      RUNTIME_DATA_READ_ALL_PERMISSION,
      'erp.inventory.stock.read',
      RUNTIME_DATA_READ_ALL_PERMISSION,
      'erp.purchase_requests.requests.read',
      RUNTIME_DATA_READ_ALL_PERMISSION,
      'erp.inventory.receipts.read',
      RUNTIME_DATA_READ_ALL_PERMISSION,
    ]);
    for (const call of query.mock.calls.slice(1) as Array<
      [string, unknown[]]
    >) {
      expect(call[0]).toContain('LIMIT 25');
      expect(call[1]).toEqual(['tenant-id', 'application-id', 'membership-id']);
    }
  });

  it('fails closed when the role lacks the domain permission', async () => {
    query.mockResolvedValueOnce({
      rows: [
        { version: 2, definition: { features: [{ id: 'erp.materials' }] } },
      ],
    });
    requirePermission.mockRejectedValueOnce(new ForbiddenException());

    await expect(provider.resolve(scope, 'Danh sách vật tư')).resolves.toEqual(
      [],
    );
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('rejects evidence after the published version changes', async () => {
    query.mockResolvedValueOnce({
      rows: [
        { version: 3, definition: { features: [{ id: 'erp.materials' }] } },
      ],
    });

    await expect(
      provider.canRead(scope, {
        id: 'runtime-materials-version-id',
        sourceId: 'version-id',
        sourceVersion: 2,
        content: 'data',
        score: 0.95,
        title: 'Dữ liệu ERP · vật tư',
        domain: 'materials',
        requiredPermissions: ['erp.materials.materials.read'],
      }),
    ).resolves.toBe(false);
    expect(requirePermission).not.toHaveBeenCalled();
  });

  it('does not read a runtime domain when its feature is disabled', async () => {
    query.mockResolvedValueOnce({
      rows: [{ version: 2, definition: { features: [] } }],
    });

    await expect(provider.resolve(scope, 'Danh sách vật tư')).resolves.toEqual(
      [],
    );
    expect(requirePermission).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('routes Builder data questions to the generic adapter', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          {
            version: 2,
            definition: {
              features: [{ id: 'erp.materials' }],
              pages: [
                {
                  components: [
                    {
                      type: 'table',
                      featureId: 'erp.materials',
                      resource: 'materials',
                    },
                  ],
                },
              ],
              fields: [{ id: 'name' }],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            record_id: 'builder-record-1',
            application_version_id: 'old-version-id',
            status: 'approved',
            data: { name: 'An' },
            created_at: new Date('2026-12-05T10:00:00.000Z'),
            updated_at: new Date('2026-12-05T10:00:00.000Z'),
            total_count: 1,
          },
        ],
      });

    const result = await provider.resolve(
      scope,
      'Liệt kê các bản ghi dữ liệu tùy biến',
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.domain).toBe('builder_records');
    expect(result[0]?.content).toContain('builder-record-1');
    expect(requirePermission).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-id' }),
      'ai.runtime_data.read',
    );
  });
});
