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

import { AiActionPlannerService } from './ai-action-planner.service';
import { AiWriteIntentService } from './ai-write-intent.service';
import { computeAiWriteProposalChecksum } from './ai-write-tools';

const TENANT = '10000000-0000-4000-8000-000000000001';
const APP = '20000000-0000-4000-8000-000000000002';
const MEMBER = '30000000-0000-4000-8000-000000000003';
const MATERIAL_ID = '40000000-0000-4000-8000-000000000004';
const EMPLOYEE_ID = '50000000-0000-4000-8000-000000000005';

function baseConfig(writeEnabled = true) {
  return {
    enabled: true,
    provider: 'cloudflare',
    apiKey: 'test-key',
    embeddingUrl: 'https://example.invalid/embed',
    inferenceUrl: 'https://example.invalid/chat',
    embeddingModel: 'bge-m3',
    inferenceModel: 'gemma-sea-lion',
    dimensions: 1024,
    timeoutMs: 5000,
    suggestionMaxTokens: 512,
    suggestionTimeoutMs: 5000,
    maxSourceBytes: 1000,
    chunkCharacters: 100,
    overlapCharacters: 10,
    batchSize: 1,
    leaseSeconds: 30,
    maxAttempts: 1,
    pollMs: 10,
    indexRevision: 1,
    maxChunks: 10,
    writeEnabled,
    writeProposalTtlMinutes: 15,
    writeDailyQuotaTenant: 50,
    writeDailyQuotaUser: 10,
    writeUndoMinutes: 15,
    writeRestoreDays: 30,
  };
}

function setup(writeEnabled = true) {
  const config = baseConfig(writeEnabled);
  const model = { generate: jest.fn() };
  const intent = new AiWriteIntentService();
  const authorization = {
    requirePermission: jest.fn().mockResolvedValue(undefined),
  };
  const egressPolicy = {
    requireAiWrite: jest.fn().mockResolvedValue(undefined),
  };
  const proposals = {
    create: jest.fn((input: Record<string, unknown>) =>
      Promise.resolve({
        id: '60000000-0000-4000-8000-000000000006',
        tenantId: TENANT,
        applicationId: APP,
        membershipId: MEMBER,
        conversationId: null,
        tool: (input.plan as { tool: string }).tool,
        domain: (input.plan as { domain: string }).domain,
        operation: (input.plan as { operation: string }).operation,
        targetId: (input.plan as { targetId: string | null }).targetId,
        payload: (input.plan as { payload: unknown }).payload,
        batchItems: input.batchItems ?? null,
        beforeSnapshot: input.beforeSnapshot ?? null,
        expectedVersion: (input.plan as { expectedVersion: number | null })
          .expectedVersion,
        proposalChecksum: input.proposalChecksum,
        idempotencyKey: input.idempotencyKey,
        status: 'proposed',
        approverMembershipId: null,
        approvedAt: null,
        rejectionReason: null,
        resultRecordId: null,
        resultVersion: null,
        errorCode: null,
        errorMessage: null,
        expiresAt: (input.expiresAt as Date).toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        executedAt: null,
      }),
    ),
    get: jest.fn(),
    getById: jest.fn(),
    list: jest.fn(),
  };
  const materials = {
    get: jest.fn(() =>
      Promise.resolve({
        id: MATERIAL_ID,
        sku: 'SKU-1',
        name: 'Vật tư A',
        unit: 'cái',
        note: 'cũ',
        lockVersion: 3,
      }),
    ),
    create: jest.fn(),
    updateNote: jest.fn(),
  };
  const crm = { customer: jest.fn(), opportunity: jest.fn() };
  const employees = {
    getByCode: jest.fn(() =>
      Promise.resolve({
        id: EMPLOYEE_ID,
        employeeCode: 'NV-TEST-02',
        lockVersion: 5,
      }),
    ),
    get: jest.fn((): Promise<Record<string, unknown>> =>
      Promise.resolve({
        id: EMPLOYEE_ID,
        employeeCode: 'NV-1',
        fullName: 'Nguyễn Văn A',
        workEmail: 'old@example.com',
        workPhone: '0900000000',
        departmentRef: null,
        positionRef: null,
        accountMembershipId: null,
        approverMembershipId: null,
        employmentStatus: 'active',
        effectiveFrom: '2026-01-01',
        effectiveTo: null,
        lockVersion: 5,
      }),
    ),
    update: jest.fn(),
  };
  const purchaseRequests = { get: jest.fn() };
  const inventory = {};
  const attendance = {};
  const payroll = {};
  const conversations = { addMessage: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const planner = new AiActionPlannerService(
    config as never,
    model as never,
    intent,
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
    conversations as never,
    audit as never,
  );
  return {
    config,
    model,
    authorization,
    egressPolicy,
    proposals,
    materials,
    crm,
    employees,
    conversations,
    audit,
    planner,
  };
}

describe('AiActionPlannerService', () => {
  it('persists the initial action request in its assistant conversation', async () => {
    const { planner, conversations } = setup();
    const question = 'Tạo nhân viên mã NV-NEW-01 tên Nguyễn Văn Mới';
    await planner.propose(TENANT, APP, MEMBER, {
      question,
      conversationId: '70000000-0000-4000-8000-000000000007',
      plan: {
        tool: 'employees.create',
        payload: {
          employeeCode: 'NV-NEW-01',
          fullName: 'Nguyễn Văn Mới',
        },
      },
    });
    expect(conversations.addMessage).toHaveBeenCalledTimes(2);
    expect(conversations.addMessage).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        conversationId: '70000000-0000-4000-8000-000000000007',
        role: 'user',
        content: question,
      }),
    );
    expect(conversations.addMessage).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        conversationId: '70000000-0000-4000-8000-000000000007',
        role: 'assistant',
        content: 'AI đề xuất employees.create',
      }),
    );
  });

  it('previews a validated employee delete without executing it', async () => {
    const { planner, employees } = setup();
    const view = await planner.propose(TENANT, APP, MEMBER, {
      plan: {
        tool: 'employees.soft_delete',
        targetId: EMPLOYEE_ID,
        payload: { reason: 'Đã nghỉ việc' },
        expectedVersion: 5,
      },
    });
    expect(view.preview.after).toMatchObject({
      employeeCode: 'NV-1',
      deleted: true,
    });
    expect(view.preview.diff).toContainEqual({
      field: 'deleted',
      before: false,
      after: true,
    });
    expect(employees.get).toHaveBeenCalledWith({
      tenantId: TENANT,
      applicationId: APP,
      employeeId: EMPLOYEE_ID,
    });
    expect(employees.update).not.toHaveBeenCalled();
  });

  it('proposes a contact update by employee code using the live id and version', async () => {
    const { planner, model, employees, authorization, proposals } = setup();
    model.generate.mockResolvedValue(
      JSON.stringify({
        tool: 'employees.update',
        employeeCode: 'NV-TEST-02',
        payload: { workPhone: '0909999999' },
      }),
    );
    const view = await planner.propose(TENANT, APP, MEMBER, {
      question: 'đổi số điện thoại của nhân viên NV-TEST-02 thành 0909999999',
    });
    expect(employees.getByCode).toHaveBeenCalledWith({
      tenantId: TENANT,
      applicationId: APP,
      employeeCode: 'NV-TEST-02',
      actorMembershipId: MEMBER,
    });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      { tenantId: TENANT, applicationId: APP, membershipId: MEMBER },
      'hr.employees.employees.update',
    );
    expect(view.targetId).toBe(EMPLOYEE_ID);
    expect(view.expectedVersion).toBe(5);
    expect(view.preview.diff).toContainEqual({
      field: 'workPhone',
      before: '0900000000',
      after: '0909999999',
    });
    expect(proposals.create).toHaveBeenCalledTimes(1);
    expect(employees.update).not.toHaveBeenCalled();
    expect(model.generate).not.toHaveBeenCalled();
  });

  it('resolves an employee code returned by the model for other wording', async () => {
    const { planner, model, employees } = setup();
    model.generate.mockResolvedValue(
      JSON.stringify({
        tool: 'employees.update',
        employeeCode: 'NV-TEST-02',
        payload: { workPhone: '0909999999' },
      }),
    );
    const view = await planner.propose(TENANT, APP, MEMBER, {
      question:
        'cập nhật số điện thoại của nhân viên NV-TEST-02 thành 0909999999',
    });
    expect(model.generate).toHaveBeenCalledTimes(1);
    expect(employees.getByCode).toHaveBeenCalledTimes(1);
    expect(view.targetId).toBe(EMPLOYEE_ID);
  });

  it('does not resolve an employee code absent from the question', async () => {
    const { planner, model, employees } = setup();
    model.generate.mockResolvedValue(
      JSON.stringify({
        tool: 'employees.update',
        employeeCode: 'NV-TEST-02',
        payload: { workPhone: '0909999999' },
      }),
    );
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        question: 'cập nhật số điện thoại của nhân viên thành 0909999999',
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_MISSING_FIELDS' } },
    });
    expect(employees.getByCode).not.toHaveBeenCalled();
  });

  it('does not look up a guessed substring or an unauthorized employee', async () => {
    const { planner, model, employees, authorization } = setup();
    model.generate.mockResolvedValue(
      JSON.stringify({
        tool: 'employees.update',
        employeeCode: 'NV-TEST-02',
        payload: { workPhone: '0909999999' },
      }),
    );
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        question:
          'cập nhật số điện thoại của nhân viên NV-TEST-020 thành 0909999999',
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_MISSING_FIELDS' } },
    });
    expect(employees.getByCode).not.toHaveBeenCalled();

    authorization.requirePermission.mockImplementation(
      (_scope: unknown, permission: string) =>
        permission === 'hr.employees.employees.update'
          ? Promise.reject(new Error('permission denied'))
          : Promise.resolve(),
    );
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        question:
          'cập nhật số điện thoại của nhân viên NV-TEST-02 thành 0909999999',
      }),
    ).rejects.toThrow('permission denied');
    expect(employees.getByCode).not.toHaveBeenCalled();
  });

  it('creates a materials.create proposal with checksum, TTL and audit', async () => {
    const { planner, proposals, audit, egressPolicy } = setup();
    const before = Date.now();
    const view = await planner.propose(TENANT, APP, MEMBER, {
      plan: {
        tool: 'materials.create',
        payload: { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái' },
      },
    });
    expect(view.tool).toBe('materials.create');
    expect(view.status).toBe('proposed');
    expect(view.proposalChecksum).toBe(
      computeAiWriteProposalChecksum({
        tool: 'materials.create',
        targetId: null,
        payload: { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái' },
        expectedVersion: null,
      }),
    );
    const expires = new Date(view.expiresAt).getTime();
    expect(expires - before).toBeGreaterThanOrEqual(14 * 60_000);
    expect(expires - before).toBeLessThanOrEqual(16 * 60_000);
    expect(egressPolicy.requireAiWrite).toHaveBeenCalledWith(
      TENANT,
      'materials',
      'create',
    );
    expect(proposals.create).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ai.write.propose' }),
    );
    expect(view.preview.before).toBeNull();
    expect(view.preview.after).toEqual({
      sku: 'SKU-1',
      name: 'Vật tư A',
      unit: 'cái',
    });
  });

  it('rejects a proposal when AI write is disabled', async () => {
    const { planner } = setup(false);
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        plan: {
          tool: 'materials.create',
          payload: { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái' },
        },
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_DISABLED' } },
    });
  });

  it('rejects a stale update_note plan whose version moved', async () => {
    const { planner } = setup();
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        plan: {
          tool: 'materials.update_note',
          targetId: MATERIAL_ID,
          payload: { note: 'mới' },
          expectedVersion: 99,
        },
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_STALE_PLAN' } },
    });
  });

  it('rejects an update_note plan with no change', async () => {
    const { planner } = setup();
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        plan: {
          tool: 'materials.update_note',
          targetId: MATERIAL_ID,
          payload: { note: 'cũ' },
          expectedVersion: 3,
        },
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_NO_CHANGE' } },
    });
  });

  it('merges employee contact fields onto the live record (Decision 7)', async () => {
    const { planner } = setup();
    const view = await planner.propose(TENANT, APP, MEMBER, {
      plan: {
        tool: 'employees.update',
        targetId: EMPLOYEE_ID,
        payload: { workEmail: 'new@example.com' },
        expectedVersion: 5,
      },
    });
    expect(view.payload).toEqual({
      employeeCode: 'NV-1',
      fullName: 'Nguyễn Văn A',
      workEmail: 'new@example.com',
      workPhone: '0900000000',
      departmentRef: null,
      positionRef: null,
      approverMembershipId: null,
      employmentStatus: 'active',
      effectiveFrom: '2026-01-01',
      effectiveTo: null,
      expectedVersion: 5,
    });
    expect(view.preview.diff).toContainEqual({
      field: 'workEmail',
      before: 'old@example.com',
      after: 'new@example.com',
    });
  });

  it('preserves assignment timestamps in a contact-only proposal', async () => {
    const { planner, employees } = setup();
    employees.get.mockImplementationOnce((): Promise<Record<string, unknown>> =>
      Promise.resolve({
        id: EMPLOYEE_ID,
        employeeCode: 'NV-1',
        fullName: 'Nguyễn Văn A',
        workEmail: 'old@example.com',
        workPhone: '0900000000',
        departmentRef: 'dept-1',
        positionRef: 'role-1',
        accountMembershipId: null,
        approverMembershipId: null,
        employmentStatus: 'active',
        effectiveFrom: new Date('2026-12-09T07:30:00.000Z'),
        effectiveTo: new Date('2027-01-01T08:00:00.000Z'),
        lockVersion: 5,
      }),
    );
    const view = await planner.propose(TENANT, APP, MEMBER, {
      plan: {
        tool: 'employees.update',
        targetId: EMPLOYEE_ID,
        payload: { workPhone: '0909999999' },
        expectedVersion: 5,
      },
    });
    expect(view.payload).toMatchObject({
      workPhone: '0909999999',
      effectiveFrom: '2026-12-09T07:30:00.000Z',
      effectiveTo: '2027-01-01T08:00:00.000Z',
    });
  });

  it('proposes an employees.create plan with forced safe defaults', async () => {
    const { planner } = setup();
    const view = await planner.propose(TENANT, APP, MEMBER, {
      plan: {
        tool: 'employees.create',
        payload: { employeeCode: 'NV001', fullName: 'Nguyễn Văn A' },
      },
    });
    expect(view.tool).toBe('employees.create');
    expect(view.domain).toBe('employees');
    expect(view.status).toBe('proposed');
    expect(view.payload).not.toHaveProperty('accountMembershipId');
    expect(view.payload.approverMembershipId).toBeNull();
    expect(view.payload.employmentStatus).toBe('active');
    expect(view.preview.after.employeeCode).toBe('NV001');
    expect(view.preview.diff).toContainEqual({
      field: 'fullName',
      before: null,
      after: 'Nguyễn Văn A',
    });
  });

  it('reports missing model values as AI_WRITE_MISSING_FIELDS, not unclear intent', async () => {
    const { planner, model } = setup();
    model.generate.mockResolvedValue(JSON.stringify({ tool: null }));
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        question: 'Thêm vật tư mới mã SKU-2 tên Vật tư B',
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_MISSING_FIELDS' } },
    });
  });

  it('builds a plan from a model answer for a write question', async () => {
    const { planner, model } = setup();
    model.generate.mockResolvedValue(
      JSON.stringify({
        tool: 'materials.create',
        payload: { sku: 'SKU-2', name: 'Vật tư B', unit: 'cái' },
      }),
    );
    const view = await planner.propose(TENANT, APP, MEMBER, {
      question: 'Thêm vật tư mới mã SKU-2 tên Vật tư B đơn vị cái',
    });
    expect(view.tool).toBe('materials.create');
    expect(model.generate).toHaveBeenCalledTimes(1);
  });

  it('rejects a read question as an unclear write intent', async () => {
    const { planner, model } = setup();
    await expect(
      planner.propose(TENANT, APP, MEMBER, {
        question: 'Vật tư SKU-1 còn bao nhiêu?',
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'AI_WRITE_INTENT_UNCLEAR' } },
    });
    expect(model.generate).not.toHaveBeenCalled();
  });
});
