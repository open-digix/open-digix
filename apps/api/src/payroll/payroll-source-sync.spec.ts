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

import type {
  PayrollRepository,
  PayrollScope,
  Period,
} from './payroll.repository';
import { PayrollService, batchChecksum } from './payroll.service';
import { completeSourceInput, inputBatchInput } from './payroll.input';
import type { PayrollSourcePort, PayrollSourceResult } from './payroll-sources';

const scope: PayrollScope = {
  tenantId: '11111111-1111-4111-8111-111111111111',
  appId: '22222222-2222-4222-8222-222222222222',
  membershipId: '33333333-3333-4333-8333-333333333333',
};
const period: Period = {
  id: '44444444-4444-4444-8444-444444444444',
  code: '2026-12',
  name: 'December',
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  status: 'open',
  closedRunId: null,
  version: 1,
  createdAt: '2026-12-01T00:00:00Z',
};
const line = {
  employeeRecordId: '55555555-5555-4555-8555-555555555555',
  employeeCode: 'NV01',
  fullName: 'Nguyễn Văn A',
  membershipId: null,
  values: { observed_minutes: '480' },
};

function harness(result: PayrollSourceResult) {
  const batch = { id: 'batch-1', sourceRef: 'attendance:app:snapshot:1' };
  const repository = {
    write: jest.fn(
      (
        _scope: unknown,
        _action: unknown,
        _key: unknown,
        _payload: unknown,
        _status: unknown,
        callback: (client: object, version: string) => Promise<unknown>,
      ) => callback({}, 'version-1'),
    ),
    period: jest.fn().mockResolvedValue(period),
    matchingSourceBatch: jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(batch),
    insertBatch: jest.fn().mockResolvedValue(batch),
  };
  const source: PayrollSourcePort = {
    load: jest.fn().mockResolvedValue(result),
  };
  return {
    repository,
    service: new PayrollService(
      repository as unknown as PayrollRepository,
      source,
    ),
    batch,
  };
}

describe('Payroll source sync', () => {
  it('pins source reference, revision and checksum, and reuses an identical batch', async () => {
    const result: PayrollSourceResult = {
      status: 'ok',
      sourceType: 'attendance_snapshot',
      sourceRef: 'attendance:app:snapshot:1',
      sourceRevision: '2',
      lines: [line],
    };
    const { service, repository, batch } = harness(result);
    expect(await service.syncFromSources(scope, period.id, 'sync-1')).toBe(
      batch,
    );
    expect(repository.insertBatch).toHaveBeenCalledWith(
      expect.anything(),
      scope,
      period.id,
      {
        sourceType: 'attendance_snapshot',
        sourceRef: result.sourceRef,
        sourceRevision: '2',
        checksum: batchChecksum([line]),
        lines: [line],
      },
    );
    expect(await service.syncFromSources(scope, period.id, 'sync-2')).toBe(
      batch,
    );
    expect(repository.insertBatch).toHaveBeenCalledTimes(1);
  });

  it('returns PAYROLL_SOURCE_EMPTY instead of persisting an empty batch', async () => {
    const { service, repository } = harness({
      status: 'ok',
      sourceType: 'employee_share',
      sourceRef: 'employee:app:local',
      sourceRevision: '1',
      lines: [],
    });
    await expect(
      service.syncFromSources(scope, period.id, 'sync-empty'),
    ).rejects.toMatchObject({
      response: { error: { code: 'PAYROLL_SOURCE_EMPTY' } },
    });
    expect(repository.insertBatch).not.toHaveBeenCalled();
  });

  it('passes a structured blocked reason to the client', async () => {
    const { service } = harness({
      status: 'blocked_source',
      reason: 'not_closed',
    });
    await expect(
      service.syncFromSources(scope, period.id, 'sync-blocked'),
    ).rejects.toMatchObject({
      response: {
        error: {
          code: 'PAYROLL_SOURCE_BLOCKED',
          reason: 'not_closed',
        },
      },
    });
  });
});

describe('Complete confirmed attendance input', () => {
  const sourceBatch = {
    id: '66666666-6666-4666-8666-666666666666',
    sourceType: 'attendance_snapshot',
    checksum: 'snapshot-checksum',
  };
  const rule = {
    status: 'approved',
    inputs: ['base_salary', 'work_days', 'standard_days'],
  };
  const input = {
    sourceBatchId: sourceBatch.id,
    ruleSetId: '77777777-7777-4777-8777-777777777777',
    supplements: [
      {
        employeeRecordId: line.employeeRecordId,
        values: {
          base_salary: '12000000',
          work_days: '5',
          standard_days: '22',
        },
      },
    ],
  };
  function setup() {
    const repository = {
      write: jest.fn(
        (
          _scope,
          _action,
          _key,
          _payload,
          _status,
          callback: (client: object) => Promise<unknown>,
        ) => callback({}),
      ),
      period: jest.fn().mockResolvedValue(period),
      ruleSet: jest.fn().mockResolvedValue(rule),
      batch: jest.fn().mockResolvedValue(sourceBatch),
      batchLines: jest.fn().mockResolvedValue([line]),
      matchingSourceBatch: jest.fn().mockResolvedValue(null),
      insertBatch: jest.fn().mockResolvedValue({ id: 'completed-batch' }),
    };
    return {
      repository,
      service: new PayrollService(repository as unknown as PayrollRepository, {
        load: jest.fn(),
      }),
    };
  }

  it('copies the trusted attendance line and pins its origin without changing minutes', async () => {
    const { repository, service } = setup();
    await service.completeSourceBatch(scope, period.id, 'complete-1', input);
    expect(repository.insertBatch).toHaveBeenCalledWith(
      expect.anything(),
      scope,
      period.id,
      expect.objectContaining({
        sourceType: 'manual',
        sourceRef: `completed-from:${sourceBatch.id}`,
        sourceRevision: sourceBatch.checksum,
        lines: [
          {
            ...line,
            values: { ...line.values, ...input.supplements[0].values },
          },
        ],
      }),
    );
  });

  it('rejects attempts to override source values or supply only some rule inputs', async () => {
    const { repository, service } = setup();
    await expect(
      service.completeSourceBatch(scope, period.id, 'bad', {
        ...input,
        supplements: [
          {
            employeeRecordId: line.employeeRecordId,
            values: { ...input.supplements[0].values, observed_minutes: '0' },
          },
        ],
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'INVALID_PAYROLL_INPUT' } },
    });
    await expect(
      service.completeSourceBatch(scope, period.id, 'incomplete', {
        ...input,
        supplements: [
          {
            employeeRecordId: line.employeeRecordId,
            values: { base_salary: '12000000' },
          },
        ],
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'INVALID_PAYROLL_INPUT' } },
    });
    expect(repository.insertBatch).not.toHaveBeenCalled();
  });

  it('rejects a different source type and unknown employees', async () => {
    const { repository, service } = setup();
    repository.batch.mockResolvedValueOnce({
      ...sourceBatch,
      sourceType: 'manual',
    });
    await expect(
      service.completeSourceBatch(scope, period.id, 'wrong-source', input),
    ).rejects.toMatchObject({
      response: { error: { code: 'PAYROLL_SOURCE_BLOCKED' } },
    });
    await expect(
      service.completeSourceBatch(scope, period.id, 'wrong-employee', {
        ...input,
        supplements: [
          {
            ...input.supplements[0],
            employeeRecordId: '88888888-8888-4888-8888-888888888888',
          },
        ],
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'INVALID_PAYROLL_INPUT' } },
    });
    expect(repository.insertBatch).not.toHaveBeenCalled();
  });

  it('validates decimal values and duplicate employees at the API boundary', () => {
    expect(() =>
      completeSourceInput({
        ...input,
        supplements: [
          { ...input.supplements[0], values: { base_salary: 'not a number' } },
        ],
      }),
    ).toThrow();
    expect(() =>
      completeSourceInput({
        ...input,
        supplements: [input.supplements[0], input.supplements[0]],
      }),
    ).toThrow();
    expect(() =>
      inputBatchInput({
        sourceType: 'manual',
        sourceRef: `completed-from:${sourceBatch.id}`,
        lines: [line],
      }),
    ).toThrow();
  });
});
