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
import { EmployeeImportService } from './employee-import.service';
import type { StoredFileService } from '../storage/stored-file.service';
import type { EmployeesRepository } from './employees.repository';
import type { EmployeesService } from './employees.service';
import type { ImportPreviewRow } from './employee-import.parser';

const tenantId = '11111111-1111-4111-8111-111111111111';
const appId = '22222222-2222-4222-8222-222222222222';
const actorId = '33333333-3333-4333-8333-333333333333';

describe('EmployeeImportService', () => {
  const query = jest.fn();
  const connect = jest.fn();
  const uploadPending = jest.fn();
  const create = jest.fn();
  const getPublishedFeatureStatus = jest.fn();
  const service = new EmployeeImportService(
    { query, connect } as unknown as Pool,
    { uploadPending } as unknown as StoredFileService,
    { create } as unknown as EmployeesService,
    { getPublishedFeatureStatus } as unknown as EmployeesRepository,
  );
  beforeEach(() => {
    jest.resetAllMocks();
    getPublishedFeatureStatus.mockResolvedValue('enabled');
  });

  it('marks codes already present in this application before storing the preview', async () => {
    query.mockResolvedValueOnce({ rows: [{ employee_code: 'NV01' }] });
    uploadPending.mockResolvedValue({
      id: 'file-id',
      checksumSha256: 'a'.repeat(64),
      scanStatus: 'clean',
    });
    query.mockImplementationOnce((_sql: string, values: unknown[]) => ({
      rows: [
        {
          id: 'import-id',
          file_id: 'file-id',
          status: 'preview',
          mapping: JSON.parse(values[5] as string) as Record<string, string>,
          rows: JSON.parse(values[6] as string) as ImportPreviewRow[],
          result: null,
          created_at: new Date(),
          expires_at: new Date(),
        },
      ],
    }));
    const result = await service.upload({
      tenantId,
      appId,
      actorId,
      file: {
        originalname: 'staff.csv',
        mimetype: 'text/csv',
        buffer: Buffer.from(
          'employeeCode,fullName,effectiveFrom\nNV01,An,2026-01-01',
        ),
      },
    });
    expect(result.summary.duplicate).toBe(1);
    expect(uploadPending).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        applicationId: appId,
        contentType: 'text/plain',
      }),
    );
  });

  it('stores the import and chat preview together for the owning member', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rowCount: 1 });
    uploadPending.mockResolvedValue({
      id: 'file-id',
      checksumSha256: 'a'.repeat(64),
      scanStatus: 'clean',
    });
    const clientQuery = jest
      .fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockImplementationOnce((_sql: string, values: unknown[]) => ({
        rows: [
          {
            id: 'import-id',
            file_id: 'file-id',
            status: 'preview',
            mapping: JSON.parse(values[5] as string) as Record<string, string>,
            rows: JSON.parse(values[6] as string) as ImportPreviewRow[],
            result: null,
            created_at: new Date(),
            expires_at: new Date(),
          },
        ],
      }))
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});
    const release = jest.fn();
    connect.mockResolvedValue({ query: clientQuery, release });
    const result = await service.upload({
      tenantId,
      appId,
      actorId,
      conversationId: '44444444-4444-4444-8444-444444444444',
      file: {
        originalname: 'staff.csv',
        mimetype: 'text/csv',
        buffer: Buffer.from(
          'employeeCode,fullName,effectiveFrom\nNV01,An,2026-01-01',
        ),
      },
    });
    expect(result.id).toBe('import-id');
    const calls = clientQuery.mock.calls as [string, unknown[]][];
    expect(calls[1][1]).toEqual([
      tenantId,
      appId,
      actorId,
      '44444444-4444-4444-8444-444444444444',
    ]);
    expect(calls[3][1][6]).toContain('"status":"employee_import"');
    expect(clientQuery).toHaveBeenLastCalledWith('COMMIT');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('rejects an out-of-scope conversation before storing the file', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rowCount: 0 });
    await expect(
      service.upload({
        tenantId,
        appId,
        actorId,
        conversationId: '44444444-4444-4444-8444-444444444444',
        file: {
          originalname: 'staff.csv',
          mimetype: 'text/csv',
          buffer: Buffer.from(
            'employeeCode,fullName,effectiveFrom\nNV01,An,2026-01-01',
          ),
        },
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(uploadPending).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it('rolls back and releases the connection when saving chat messages fails', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rowCount: 1 });
    uploadPending.mockResolvedValue({
      id: 'file-id',
      checksumSha256: 'a'.repeat(64),
      scanStatus: 'clean',
    });
    const clientQuery = jest
      .fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'import-id',
            status: 'preview',
            mapping: {},
            rows: [],
            result: null,
            created_at: new Date(),
            expires_at: new Date(),
          },
        ],
      })
      .mockRejectedValueOnce(new Error('write failed'))
      .mockResolvedValueOnce({});
    const release = jest.fn();
    connect.mockResolvedValue({ query: clientQuery, release });
    await expect(
      service.upload({
        tenantId,
        appId,
        actorId,
        conversationId: '44444444-4444-4444-8444-444444444444',
        file: {
          originalname: 'staff.csv',
          mimetype: 'text/csv',
          buffer: Buffer.from(
            'employeeCode,fullName,effectiveFrom\nNV01,An,2026-01-01',
          ),
        },
      }),
    ).rejects.toThrow('write failed');
    expect(clientQuery).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('replays a completed confirmation without creating employees again', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({
      rows: [
        {
          id: 'import-id',
          file_id: 'file-id',
          status: 'completed',
          mapping: {},
          rows: [],
          result: { created: 1, skipped: 0, errors: 0 },
          created_at: new Date(),
          expires_at: new Date(),
        },
      ],
    });
    const result = await service.confirm(tenantId, appId, actorId, 'import-id');
    expect(result.result?.created).toBe(1);
    expect(create).not.toHaveBeenCalled();
  });
});
