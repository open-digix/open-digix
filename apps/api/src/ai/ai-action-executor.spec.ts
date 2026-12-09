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
import { AiActionExecutorService } from './ai-action-executor.service';
import { computeAiWriteProposalChecksum } from './ai-write-tools';
import type { AiActionProposal } from './ai-action-proposal.repository';

const TENANT = '10000000-0000-4000-8000-000000000001';
const APP = '20000000-0000-4000-8000-000000000002';
const MEMBER = '30000000-0000-4000-8000-000000000003';
const APPROVER = '40000000-0000-4000-8000-000000000004';
const MATERIAL_ID = '50000000-0000-4000-8000-000000000005';
const EMPLOYEE_ID = '70000000-0000-4000-8000-000000000007';

function proposal(overrides: Partial<AiActionProposal> = {}): AiActionProposal {
  const payload = { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái' };
  return {
    id: '60000000-0000-4000-8000-000000000006',
    tenantId: TENANT,
    applicationId: APP,
    membershipId: MEMBER,
    conversationId: null,
    tool: 'materials.create',
    domain: 'materials',
    operation: 'create',
    targetId: null,
    payload,
    batchItems: null,
    beforeSnapshot: null,
    expectedVersion: null,
    proposalChecksum: computeAiWriteProposalChecksum({
      tool: 'materials.create',
      targetId: null,
      payload,
      expectedVersion: null,
    }),
    idempotencyKey: 'key-1',
    status: 'proposed',
    approverMembershipId: null,
    approvedAt: null,
    rejectionReason: null,
    resultRecordId: null,
    resultVersion: null,
    errorCode: null,
    errorMessage: null,
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    executedAt: null,
    ...overrides,
  };
}

function setup() {
  const config = {
    writeEnabled: true,
    writeProposalTtlMinutes: 15,
    writeDailyQuotaTenant: 50,
    writeDailyQuotaUser: 10,
    writeUndoMinutes: 15,
    writeRestoreDays: 30,
  };
  const current = { value: proposal() };
  const authorization = {
    requirePermission: jest.fn().mockResolvedValue(undefined),
  };
  const egressPolicy = {
    requireAiWrite: jest.fn().mockResolvedValue(undefined),
  };
  const proposals = {
    get: jest.fn(() => Promise.resolve(current.value)),
    getById: jest.fn(() => Promise.resolve(current.value)),
    list: jest.fn(),
    create: jest.fn(),
    transition: jest.fn(
      (
        _tenant: string,
        _app: string,
        _id: string,
        _from: string[],
        to: string,
        patch: Record<string, unknown> = {},
      ) => {
        current.value = { ...current.value, status: to as never, ...patch };
        return Promise.resolve(current.value);
      },
    ),
    countExecutedToday: jest.fn(() => Promise.resolve(0)),
  };
  const materials = {
    get: jest.fn(() => Promise.resolve({ lockVersion: 3 })),
    create: jest.fn(() =>
      Promise.resolve({
        id: '70000000-0000-4000-8000-000000000007',
        lockVersion: 1,
      }),
    ),
    updateNote: jest.fn(() =>
      Promise.resolve({ id: MATERIAL_ID, lockVersion: 4 }),
    ),
    softDelete: jest.fn(() =>
      Promise.resolve({ id: MATERIAL_ID, lockVersion: 4 }),
    ),
    restore: jest.fn(() =>
      Promise.resolve({ id: MATERIAL_ID, lockVersion: 5 }),
    ),
  };
  const crm = {
    createCustomer: jest.fn(),
    softDeleteCustomer: jest.fn(),
    restoreCustomer: jest.fn(),
    createContact: jest.fn(),
    createOpportunity: jest.fn(),
    advance: jest.fn(),
  };
  const employees = {
    get: jest.fn(() => Promise.resolve({ id: EMPLOYEE_ID, lockVersion: 3 })),
    create: jest.fn(() =>
      Promise.resolve({
        id: '70000000-0000-4000-8000-000000000007',
        lockVersion: 1,
      }),
    ),
    update: jest.fn(),
    softDelete: jest.fn(() =>
      Promise.resolve({ id: EMPLOYEE_ID, lockVersion: 4 }),
    ),
    restore: jest.fn(() =>
      Promise.resolve({ id: EMPLOYEE_ID, lockVersion: 5 }),
    ),
  };
  const purchaseRequests = { create: jest.fn() };
  const inventory = { receive: jest.fn() };
  const attendance = { selfEmployeeRef: jest.fn(), createRequest: jest.fn() };
  const payroll = { createPeriod: jest.fn(), compute: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const executor = new AiActionExecutorService(
    config as never,
    authorization as never,
    egressPolicy as never,
    proposals as never,
    materials as never,
    crm as never,
    employees as never,
    purchaseRequests as never,
    inventory as never,
    attendance as never,
    payroll as never,
    audit as never,
  );
  return {
    config,
    current,
    authorization,
    egressPolicy,
    proposals,
    materials,
    crm,
    employees,
    audit,
    executor,
  };
}

describe('AiActionExecutorService', () => {
  it('confirms and executes a materials.create proposal exactly once', async () => {
    const { executor, materials, proposals, audit, current } = setup();
    const view = await executor.confirm(TENANT, APP, MEMBER, current.value.id, {
      proposalChecksum: current.value.proposalChecksum,
      idempotencyKey: 'key-1',
    });
    expect(view.status).toBe('executed');
    expect(view.resultRecordId).toBe('70000000-0000-4000-8000-000000000007');
    expect(materials.create).toHaveBeenCalledTimes(1);
    expect(materials.create).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'key-1',
        body: { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái' },
      }),
    );
    expect(proposals.transition).toHaveBeenCalledWith(
      TENANT,
      APP,
      current.value.id,
      ['proposed', 'pending_approval'],
      'executed',
      expect.objectContaining({
        resultRecordId: '70000000-0000-4000-8000-000000000007',
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ai.write.execute' }),
    );
  });

  it('confirms and executes an employees.create proposal via EmployeesService.create', async () => {
    const { executor, employees, current } = setup();
    const payload = {
      employeeCode: 'NV001',
      fullName: 'Nguyễn Văn A',
      workEmail: null,
      workPhone: null,
      departmentRef: null,
      positionRef: null,
      approverMembershipId: null,
      employmentStatus: 'active',
      effectiveFrom: '2026-12-07T00:00:00.000Z',
      effectiveTo: null,
    };
    current.value = proposal({
      tool: 'employees.create',
      domain: 'employees',
      operation: 'create',
      payload,
      proposalChecksum: computeAiWriteProposalChecksum({
        tool: 'employees.create',
        targetId: null,
        payload,
        expectedVersion: null,
      }),
    });
    const view = await executor.confirm(TENANT, APP, MEMBER, current.value.id, {
      proposalChecksum: current.value.proposalChecksum,
      idempotencyKey: 'key-1',
    });
    expect(view.status).toBe('executed');
    expect(employees.create).toHaveBeenCalledTimes(1);
    expect(employees.create).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'key-1', body: payload }),
    );
  });

  it('rejects a confirm with the wrong checksum and does not execute', async () => {
    const { executor, materials, current } = setup();
    await expect(
      executor.confirm(TENANT, APP, MEMBER, current.value.id, {
        proposalChecksum: '0'.repeat(64),
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_ACTION_CHECKSUM_MISMATCH' } },
    });
    expect(materials.create).not.toHaveBeenCalled();
  });

  it('rejects a confirm with a mismatched idempotency key', async () => {
    const { executor, materials, current } = setup();
    await expect(
      executor.confirm(TENANT, APP, MEMBER, current.value.id, {
        proposalChecksum: current.value.proposalChecksum,
        idempotencyKey: 'other-key',
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_ACTION_IDEMPOTENCY_MISMATCH' } },
    });
    expect(materials.create).not.toHaveBeenCalled();
  });

  it('marks an expired proposal as expired and does not execute', async () => {
    const { executor, materials, proposals, current } = setup();
    current.value = proposal({
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    await expect(
      executor.confirm(TENANT, APP, MEMBER, current.value.id, {
        proposalChecksum: current.value.proposalChecksum,
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_ACTION_EXPIRED' } },
    });
    expect(materials.create).not.toHaveBeenCalled();
    expect(proposals.transition).toHaveBeenCalledWith(
      TENANT,
      APP,
      current.value.id,
      ['proposed'],
      'expired',
    );
  });

  it('stops execution when the domain permission was revoked mid-flight', async () => {
    const { executor, materials, authorization, proposals, current } = setup();
    // The confirm step re-checks permissions first (calls 1-2); the
    // executor re-checks them again immediately before the write
    // (calls 3-4). Revocation between those two checks must stop the
    // write and mark the proposal failed.
    let calls = 0;
    authorization.requirePermission.mockImplementation(
      (_scope: unknown, permission: string) => {
        calls += 1;
        if (calls > 2 && permission === 'erp.materials.materials.create') {
          return Promise.reject(
            new ForbiddenException({
              error: { code: 'FORBIDDEN', message: 'revoked' },
            }),
          );
        }
        return Promise.resolve(undefined);
      },
    );
    await expect(
      executor.confirm(TENANT, APP, MEMBER, current.value.id, {
        proposalChecksum: current.value.proposalChecksum,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(materials.create).not.toHaveBeenCalled();
    expect(proposals.transition).toHaveBeenCalledWith(
      TENANT,
      APP,
      current.value.id,
      ['proposed', 'pending_approval'],
      'failed',
      expect.objectContaining({ errorCode: 'FORBIDDEN' }),
    );
  });

  it('stops execution when egress denies the write', async () => {
    const { executor, materials, egressPolicy, current } = setup();
    egressPolicy.requireAiWrite.mockRejectedValue(
      new ForbiddenException({
        error: { code: 'AI_EGRESS_DENIED', message: 'denied' },
      }),
    );
    await expect(
      executor.confirm(TENANT, APP, MEMBER, current.value.id, {
        proposalChecksum: current.value.proposalChecksum,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(materials.create).not.toHaveBeenCalled();
  });

  it('stops execution when the daily quota is reached', async () => {
    const { executor, materials, proposals, current } = setup();
    proposals.countExecutedToday.mockResolvedValue(50);
    await expect(
      executor.confirm(TENANT, APP, MEMBER, current.value.id, {
        proposalChecksum: current.value.proposalChecksum,
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_QUOTA_EXCEEDED' } },
    });
    expect(materials.create).not.toHaveBeenCalled();
  });

  it('fails with 409 when the material version moved between preview and confirm', async () => {
    const { executor, materials, current } = setup();
    current.value = proposal({
      tool: 'materials.update_note',
      domain: 'materials',
      operation: 'update',
      targetId: MATERIAL_ID,
      payload: { note: 'mới', expectedVersion: 3 },
      expectedVersion: 3,
      proposalChecksum: computeAiWriteProposalChecksum({
        tool: 'materials.update_note',
        targetId: MATERIAL_ID,
        payload: { note: 'mới', expectedVersion: 3 },
        expectedVersion: 3,
      }),
    });
    materials.get.mockResolvedValue({ lockVersion: 4 });
    await expect(
      executor.confirm(TENANT, APP, MEMBER, current.value.id, {
        proposalChecksum: current.value.proposalChecksum,
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'VERSION_CONFLICT' } },
    });
    expect(materials.updateNote).not.toHaveBeenCalled();
  });

  it('requires another approver before executing employee deletion, then supports restore', async () => {
    const { executor, employees, current } = setup();
    current.value = proposal({
      tool: 'employees.soft_delete',
      domain: 'employees',
      operation: 'delete',
      targetId: EMPLOYEE_ID,
      payload: { reason: 'Đã nghỉ việc' },
      expectedVersion: 3,
      proposalChecksum: computeAiWriteProposalChecksum({
        tool: 'employees.soft_delete',
        targetId: EMPLOYEE_ID,
        payload: { reason: 'Đã nghỉ việc' },
        expectedVersion: 3,
      }),
    });
    const pending = await executor.confirm(
      TENANT,
      APP,
      MEMBER,
      current.value.id,
      {
        proposalChecksum: current.value.proposalChecksum,
      },
    );
    expect(pending.status).toBe('pending_approval');
    expect(employees.softDelete).not.toHaveBeenCalled();
    const executed = await executor.approve(
      TENANT,
      APP,
      APPROVER,
      current.value.id,
    );
    expect(executed.status).toBe('executed');
    expect(employees.softDelete).toHaveBeenCalledWith(
      expect.objectContaining({
        employeeId: EMPLOYEE_ID,
        body: { reason: 'Đã nghỉ việc', expectedVersion: 3 },
      }),
    );
    await executor.restore(TENANT, APP, MEMBER, current.value.id);
    expect(employees.restore).toHaveBeenCalledWith(
      expect.objectContaining({
        employeeId: EMPLOYEE_ID,
      }),
    );
  });

  it('moves a soft-delete proposal to pending_approval instead of executing', async () => {
    const { executor, materials, current } = setup();
    current.value = proposal({
      tool: 'materials.soft_delete',
      domain: 'materials',
      operation: 'delete',
      targetId: MATERIAL_ID,
      payload: { reason: 'hết hạn', expectedVersion: 3 },
      expectedVersion: 3,
      proposalChecksum: computeAiWriteProposalChecksum({
        tool: 'materials.soft_delete',
        targetId: MATERIAL_ID,
        payload: { reason: 'hết hạn', expectedVersion: 3 },
        expectedVersion: 3,
      }),
    });
    const view = await executor.confirm(TENANT, APP, MEMBER, current.value.id, {
      proposalChecksum: current.value.proposalChecksum,
    });
    expect(view.status).toBe('pending_approval');
    expect(materials.softDelete).not.toHaveBeenCalled();
  });

  it('rejects self-approval and lets a different approver execute', async () => {
    const { executor, materials, current } = setup();
    current.value = proposal({
      tool: 'materials.soft_delete',
      domain: 'materials',
      operation: 'delete',
      targetId: MATERIAL_ID,
      payload: { reason: 'hết hạn', expectedVersion: 3 },
      expectedVersion: 3,
      status: 'pending_approval',
      proposalChecksum: computeAiWriteProposalChecksum({
        tool: 'materials.soft_delete',
        targetId: MATERIAL_ID,
        payload: { reason: 'hết hạn', expectedVersion: 3 },
        expectedVersion: 3,
      }),
    });
    await expect(
      executor.approve(TENANT, APP, MEMBER, current.value.id),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_ACTION_SELF_APPROVAL' } },
    });
    expect(materials.softDelete).not.toHaveBeenCalled();
    const view = await executor.approve(
      TENANT,
      APP,
      APPROVER,
      current.value.id,
    );
    expect(view.status).toBe('executed');
    expect(materials.softDelete).toHaveBeenCalledTimes(1);
  });

  it('lets a different approver reject a pending proposal', async () => {
    const { executor, current } = setup();
    current.value = proposal({ status: 'pending_approval' });
    const view = await executor.reject(
      TENANT,
      APP,
      APPROVER,
      current.value.id,
      'Không cần nữa',
    );
    expect(view.status).toBe('rejected');
    expect(view.rejectionReason).toBe('Không cần nữa');
  });

  it('executes a batch proposal sequentially with distinct keys', async () => {
    const { executor, materials, current } = setup();
    const second = {
      tool: 'materials.create',
      domain: 'materials',
      operation: 'create',
      targetId: null,
      payload: { sku: 'SKU-2', name: 'Vật tư B', unit: 'cái' },
      expectedVersion: null,
    };
    current.value = proposal({ batchItems: [second] as never });
    const view = await executor.confirm(TENANT, APP, MEMBER, current.value.id, {
      proposalChecksum: current.value.proposalChecksum,
    });
    expect(view.status).toBe('executed');
    expect(materials.create).toHaveBeenCalledTimes(2);
    expect(materials.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ idempotencyKey: 'key-1:0' }),
    );
    expect(materials.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ idempotencyKey: 'key-1:1' }),
    );
  });

  it('undoes an executed create within the window by soft-deleting it', async () => {
    const { executor, materials, current } = setup();
    current.value = proposal({
      status: 'executed',
      resultRecordId: MATERIAL_ID,
      resultVersion: 1,
      executedAt: new Date().toISOString(),
    });
    const view = await executor.restore(TENANT, APP, MEMBER, current.value.id);
    expect(view.status).toBe('restored');
    expect(materials.softDelete).toHaveBeenCalledWith(
      expect.objectContaining({
        materialId: MATERIAL_ID,
        idempotencyKey: `ai-action-restore:${current.value.id}`,
      }),
    );
  });

  it('refuses to undo an executed create after the 15-minute window', async () => {
    const { executor, current } = setup();
    current.value = proposal({
      status: 'executed',
      resultRecordId: MATERIAL_ID,
      resultVersion: 1,
      executedAt: new Date(Date.now() - 16 * 60_000).toISOString(),
    });
    await expect(
      executor.restore(TENANT, APP, MEMBER, current.value.id),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_ACTION_RESTORE_EXPIRED' } },
    });
  });
});
