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
  const published = { version: 4 };
  let adapter: BuilderDataAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    requirePermission.mockResolvedValue({});
    adapter = new BuilderDataAdapter(
      { query } as never,
      { requirePermission } as unknown as AppAuthorizationService,
    );
  });

  it('only activates for data-oriented questions', () => {
    expect(isBuilderDataQuestion('Danh sách nhân sự hiện tại')).toBe(true);
    expect(isBuilderDataQuestion('Ứng dụng có những vai trò nào?')).toBe(false);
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
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("av.status IN ('published', 'retired')"),
      ['tenant-id', 'application-id'],
    );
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
          id: 'runtime-builder-records-version-id',
          sourceId: 'version-id',
          sourceVersion: 4,
          content: 'data',
          score: 0.72,
          title: 'Dữ liệu tùy biến của ứng dụng',
          domain: 'builder_records',
          requiredPermissions: [BUILDER_RUNTIME_DATA_PERMISSION],
        },
        { version: 5 },
      ),
    ).resolves.toBe(false);
  });
});
