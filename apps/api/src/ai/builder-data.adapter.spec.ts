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
  BUILDER_RUNTIME_DATA_PERMISSION,
  BUILDER_RUNTIME_DATA_READ_ALL_PERMISSION,
  BuilderDataAdapter,
  isBuilderDataQuestion,
} from './builder-data.adapter';

describe('BuilderDataAdapter', () => {
  const query = jest.fn<
    Promise<{ rows: unknown[] }>,
    [sql: string, params: unknown[]]
  >();
  const requirePermission = jest.fn();
  const scope = {
    tenantId: 'tenant-id',
    applicationId: 'application-id',
    applicationVersionId: 'version-id',
    membershipId: 'membership-id',
  };
  const published = {
    version: 4,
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
      fields: [
        { id: 'employeeName' },
        { id: 'department' },
        { id: 'quantity' },
      ],
    },
  };
  let adapter: BuilderDataAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    requirePermission.mockImplementation(
      (_scope: unknown, permission: string) =>
        permission === BUILDER_RUNTIME_DATA_READ_ALL_PERMISSION
          ? Promise.reject(new ForbiddenException())
          : Promise.resolve({}),
    );
    adapter = new BuilderDataAdapter(
      { query } as never,
      { requirePermission } as unknown as AppAuthorizationService,
    );
  });

  it('only activates for data-oriented questions', () => {
    expect(isBuilderDataQuestion('Danh sách nhân sự hiện tại')).toBe(true);
    expect(isBuilderDataQuestion('Ứng dụng có những vai trò nào?')).toBe(false);
    expect(isBuilderDataQuestion('Liệt kê các chức năng đang bật')).toBe(false);
  });

  it('reads records across published application versions', async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          record_id: 'record-1',
          application_version_id: 'old-version-id',
          status: 'approved',
          data: {
            employeeName: 'An',
            department: 'Kho',
            token: 'must-not-leak',
          },
          created_at: new Date('2026-12-01T10:00:00.000Z'),
          updated_at: new Date('2026-12-05T10:00:00.000Z'),
        },
      ],
    });

    const result = await adapter.resolve(
      scope,
      published,
      'Liệt kê dữ liệu nhân sự',
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.sourceId).toBe('version-id');
    expect(result[0]?.sourceVersion).toBe(4);
    expect(result[0]?.content).toContain('record-1');
    expect(result[0]?.content).toContain('employeeName');
    expect(result[0]?.content).not.toContain('must-not-leak');
    expect(requirePermission).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-id' }),
      BUILDER_RUNTIME_DATA_PERMISSION,
    );
    expect(requirePermission).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-id' }),
      BUILDER_RUNTIME_DATA_READ_ALL_PERMISSION,
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('r.requester_membership_id'),
      ['tenant-id', 'application-id', 'membership-id'],
    );
  });

  it('fails closed when the published configuration has no enabled feature', async () => {
    await expect(
      adapter.resolve(
        scope,
        { version: 4, definition: { features: [] } },
        'Liệt kê bản ghi dữ liệu',
      ),
    ).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('fails closed when the published configuration has no registered data schema', async () => {
    await expect(
      adapter.resolve(
        scope,
        {
          version: 4,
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
          },
        },
        'Liá»‡t kÃª báº£n ghi dá»¯ liá»‡u',
      ),
    ).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('fails closed when the runtime data permission is missing', async () => {
    requirePermission.mockRejectedValueOnce(new ForbiddenException());

    await expect(
      adapter.resolve(scope, published, 'Danh sách dữ liệu'),
    ).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects evidence from a changed published version', async () => {
    await expect(
      adapter.canRead(
        scope,
        {
          sourceVersion: 4,
        },
        { version: 5 },
      ),
    ).resolves.toBe(false);
  });

  it('returns catalog metadata and an exact count with a status filter', async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          record_id: 'record-1',
          application_version_id: 'version-id',
          status: 'approved',
          data: { quantity: 3 },
          created_at: new Date('2026-12-05T10:00:00.000Z'),
          updated_at: new Date('2026-12-05T10:00:00.000Z'),
          total_count: 2,
        },
      ],
    });

    const result = await adapter.resolve(
      scope,
      {
        ...published,
        definition: {
          features: [{ id: 'erp.materials' }],
          fields: [{ id: 'quantity' }],
          pages: [
            {
              components: [
                {
                  type: 'table',
                  featureId: 'erp.materials',
                  resource: 'materials',
                  action: 'read',
                },
              ],
            },
          ],
        },
      },
      'Có bao nhiêu bản ghi trạng thái approved?',
    );

    expect(result[0]?.content).toContain('Kết quả: có 2 bản ghi phù hợp.');
    expect(result[0]?.content).toContain('Trường dữ liệu tùy biến');
    expect(query.mock.calls[0]?.[0]).toContain('r.status = $3');
    expect(query.mock.calls[0]?.[0]).toContain(
      'r.requester_membership_id = $4',
    );
  });

  it('supports a bounded numeric sum over all published and retired versions', async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          record_id: 'record-1',
          application_version_id: 'old-version-id',
          status: 'approved',
          data: { quantity: 3 },
          created_at: new Date('2026-12-05T10:00:00.000Z'),
          updated_at: new Date('2026-12-05T10:00:00.000Z'),
          total_count: 1,
        },
      ],
    });
    query.mockResolvedValueOnce({ rows: [{ total: '12' }] });

    const result = await adapter.resolve(
      scope,
      published,
      'Tổng số lượng dữ liệu tùy biến là bao nhiêu?',
    );

    expect(result[0]?.content).toContain(
      'Kết quả: tổng trường dữ liệu quantity là 12.',
    );
    expect(query.mock.calls[1]?.[0]).toContain('jsonb_typeof');
    expect(query.mock.calls[1]?.[1]).toEqual([
      'tenant-id',
      'application-id',
      'quantity',
      'membership-id',
    ]);
  });
});
