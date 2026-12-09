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
  aiWriteToolDefinition,
  buildAiWritePreview,
  computeAiWriteProposalChecksum,
  validateAiWriteBatch,
  validateAiWritePlan,
} from './ai-write-tools';

function planErrorCode(fn: () => unknown): string | null {
  try {
    fn();
  } catch (error) {
    const response = (error as { getResponse?: () => unknown }).getResponse?.();
    const nested =
      response && typeof response === 'object'
        ? (response as { error?: { code?: string } }).error
        : null;
    return nested?.code ?? null;
  }
  return null;
}

describe('AI write tool registry', () => {
  it('validates a materials.create plan and reuses domain limits', () => {
    const plan = validateAiWritePlan({
      tool: 'materials.create',
      payload: { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái', note: 'ghi chú' },
    });
    expect(plan.tool).toBe('materials.create');
    expect(plan.domain).toBe('materials');
    expect(plan.operation).toBe('create');
    expect(plan.targetId).toBeNull();
    expect(plan.expectedVersion).toBeNull();
    expect(plan.payload).toEqual({
      sku: 'SKU-1',
      name: 'Vật tư A',
      unit: 'cái',
      note: 'ghi chú',
    });
  });

  it('validates a materials.update_note plan with target and version', () => {
    const plan = validateAiWritePlan({
      tool: 'materials.update_note',
      targetId: '11111111-1111-1111-8111-111111111111',
      payload: { note: 'ghi chú mới' },
      expectedVersion: 3,
    });
    expect(plan.targetId).toBe('11111111-1111-1111-8111-111111111111');
    expect(plan.expectedVersion).toBe(3);
  });

  it('rejects unknown tools, extra fields and non-UUID targets', () => {
    expect(
      planErrorCode(() =>
        validateAiWritePlan({ tool: 'materials.delete', payload: {} }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    expect(() =>
      validateAiWritePlan({
        tool: 'materials.create',
        payload: { sku: 'S', name: 'N', unit: 'U', price: 10 },
      }),
    ).toThrow();
    expect(() =>
      validateAiWritePlan({
        tool: 'materials.update_note',
        targetId: 'not-a-uuid',
        payload: { note: 'x' },
        expectedVersion: 1,
      }),
    ).toThrow();
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'materials.update_note',
          targetId: '11111111-1111-1111-8111-111111111111',
          payload: { note: 'x' },
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
  });

  it('computes a stable, order-independent checksum', () => {
    const first = validateAiWritePlan({
      tool: 'materials.create',
      payload: { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái' },
    });
    const second = validateAiWritePlan({
      tool: 'materials.create',
      payload: { unit: 'cái', name: 'Vật tư A', sku: 'SKU-1' },
    });
    expect(computeAiWriteProposalChecksum(first)).toBe(
      computeAiWriteProposalChecksum(second),
    );
    expect(computeAiWriteProposalChecksum(first)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('builds a before/after preview for create and update_note', () => {
    const created = validateAiWritePlan({
      tool: 'materials.create',
      payload: { sku: 'SKU-1', name: 'Vật tư A', unit: 'cái' },
    });
    const createPreview = buildAiWritePreview(created, null);
    expect(createPreview.before).toBeNull();
    expect(createPreview.after).toEqual({
      sku: 'SKU-1',
      name: 'Vật tư A',
      unit: 'cái',
    });
    const updated = validateAiWritePlan({
      tool: 'materials.update_note',
      targetId: '11111111-1111-1111-8111-111111111111',
      payload: { note: 'mới' },
      expectedVersion: 2,
    });
    const before = {
      sku: 'SKU-1',
      name: 'Vật tư A',
      unit: 'cái',
      note: 'cũ',
    };
    const updatePreview = buildAiWritePreview(updated, before);
    expect(updatePreview.diff).toEqual([
      { field: 'note', before: 'cũ', after: 'mới' },
    ]);
  });

  it('validates Phase 2 CRM and employee plans, contact-only for employees', () => {
    const customer = validateAiWritePlan({
      tool: 'customers.create',
      payload: { customerCode: 'C01', name: 'Công ty A' },
    });
    expect(customer.domain).toBe('customers');
    const contact = validateAiWritePlan({
      tool: 'contacts.create',
      targetId: '22222222-2222-2222-8222-222222222222',
      payload: { name: 'Anh B', email: 'b@example.com' },
    });
    expect(contact.targetId).toBe('22222222-2222-2222-8222-222222222222');
    const opportunity = validateAiWritePlan({
      tool: 'opportunities.advance',
      targetId: '33333333-3333-3333-8333-333333333333',
      payload: { expectedStage: 'qualified' },
      expectedVersion: 2,
    });
    expect(opportunity.payload).toEqual({
      expectedStage: 'qualified',
      expectedVersion: 2,
    });
    const employee = validateAiWritePlan({
      tool: 'employees.update',
      targetId: '44444444-4444-4444-8444-444444444444',
      payload: { workEmail: 'a@example.com' },
      expectedVersion: 5,
    });
    expect(employee.payload).toEqual({
      workEmail: 'a@example.com',
      expectedVersion: 5,
    });
    // Salary / linked account / status are never valid employee fields.
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'employees.update',
          targetId: '44444444-4444-4444-8444-444444444444',
          payload: { employmentStatus: 'terminated' },
          expectedVersion: 5,
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'employees.update',
          targetId: '44444444-4444-4444-8444-444444444444',
          payload: {
            accountMembershipId: '55555555-5555-5555-8555-555555555555',
          },
          expectedVersion: 5,
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
  });

  it('validates an employees.create plan with forced safe defaults', () => {
    const plan = validateAiWritePlan({
      tool: 'employees.create',
      payload: {
        employeeCode: 'NV001',
        fullName: 'Nguyễn Văn A',
        workEmail: 'a@example.com',
        departmentRef: 'HR',
      },
    });
    expect(plan.tool).toBe('employees.create');
    expect(plan.domain).toBe('employees');
    expect(plan.operation).toBe('create');
    expect(plan.targetId).toBeNull();
    expect(plan.expectedVersion).toBeNull();
    // AI must never link accounts or set approver/status (Decision 7).
    // Create input has no account field at all; linking is separate.
    expect(plan.payload).not.toHaveProperty('accountMembershipId');
    expect(plan.payload.approverMembershipId).toBeNull();
    expect(plan.payload.employmentStatus).toBe('active');
    expect(plan.payload.effectiveTo).toBeNull();
    expect(typeof plan.payload.effectiveFrom).toBe('string');
    expect(plan.payload.employeeCode).toBe('NV001');
    expect(plan.payload.fullName).toBe('Nguyễn Văn A');
    expect(aiWriteToolDefinition('employees.create').domainPermission).toBe(
      'hr.employees.employees.create',
    );
    expect(
      aiWriteToolDefinition('employees.create').requiresSecondApprover,
    ).toBe(false);
    // Missing code or name is invalid.
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'employees.create',
          payload: { fullName: 'Nguyễn Văn A' },
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'employees.create',
          payload: { employeeCode: 'NV001' },
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    // Account linking / status are never valid AI fields for create.
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'employees.create',
          payload: {
            employeeCode: 'NV001',
            fullName: 'Nguyễn Văn A',
            employmentStatus: 'terminated',
          },
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'employees.create',
          payload: {
            employeeCode: 'NV001',
            fullName: 'Nguyễn Văn A',
            accountMembershipId: '55555555-5555-5555-8555-555555555555',
          },
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
  });

  it('validates purchase-request draft, receipt and payroll plans', () => {
    const draft = validateAiWritePlan({
      tool: 'purchase_requests.create_draft',
      payload: {
        lines: [
          {
            materialId: '11111111-1111-1111-8111-111111111111',
            quantity: 2,
          },
        ],
      },
    });
    expect(draft.tool).toBe('purchase_requests.create_draft');
    const receipt = validateAiWritePlan({
      tool: 'receipts.receive',
      targetId: '66666666-6666-6666-8666-666666666666',
      payload: {},
      expectedVersion: 4,
    });
    expect(aiWriteToolDefinition(receipt.tool).requiresSecondApprover).toBe(
      true,
    );
    const period = validateAiWritePlan({
      tool: 'payroll.create_period',
      payload: {
        code: 'P2026-12',
        name: 'Kỳ 12/2026',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
    });
    expect(period.domain).toBe('payroll');
    const run = validateAiWritePlan({
      tool: 'payroll.compute_run',
      targetId: '77777777-7777-7777-8777-777777777777',
      payload: {
        ruleSetId: '88888888-8888-8888-8888-888888888888',
        inputBatchId: '99999999-9999-4999-8999-999999999999',
      },
    });
    expect(run.targetId).toBe('77777777-7777-7777-8777-777777777777');
  });

  it('requires a second approver for soft-delete tools only', () => {
    expect(
      aiWriteToolDefinition('materials.soft_delete').requiresSecondApprover,
    ).toBe(true);
    expect(
      aiWriteToolDefinition('customers.soft_delete').requiresSecondApprover,
    ).toBe(true);
    expect(aiWriteToolDefinition('employees.soft_delete')).toMatchObject({
      aiPermission: 'ai.write.delete',
      domainPermission: 'hr.employees.employees.delete',
      requiresSecondApprover: true,
    });
    const employeeDelete = validateAiWritePlan({
      tool: 'employees.soft_delete',
      targetId: '11111111-1111-4111-8111-111111111111',
      payload: { reason: 'Đã nghỉ việc' },
      expectedVersion: 2,
    });
    expect(employeeDelete).toMatchObject({
      operation: 'delete',
      expectedVersion: 2,
      payload: { reason: 'Đã nghỉ việc' },
    });
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'employees.soft_delete',
          targetId: '11111111-1111-4111-8111-111111111111',
          payload: {},
          expectedVersion: 2,
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    expect(
      aiWriteToolDefinition('materials.create').requiresSecondApprover,
    ).toBe(false);
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'materials.soft_delete',
          targetId: '11111111-1111-1111-8111-111111111111',
          payload: {},
          expectedVersion: 2,
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
  });

  it('validates a Phase 3 batch of at most 5, same domain and operation', () => {
    const batch = validateAiWriteBatch([
      {
        tool: 'materials.create',
        payload: { sku: 'A', name: 'A', unit: 'cái' },
      },
      {
        tool: 'materials.create',
        payload: { sku: 'B', name: 'B', unit: 'cái' },
      },
    ]);
    expect(batch).toHaveLength(2);
    expect(
      planErrorCode(() =>
        validateAiWriteBatch([
          {
            tool: 'materials.create',
            payload: { sku: 'A', name: 'A', unit: 'cái' },
          },
          {
            tool: 'customers.create',
            payload: { customerCode: 'C', name: 'C' },
          },
        ]),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    expect(
      planErrorCode(() =>
        validateAiWriteBatch(
          Array.from({ length: 6 }, (_, i) => ({
            tool: 'materials.create',
            payload: { sku: `S${i}`, name: 'N', unit: 'cái' },
          })),
        ),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
    expect(
      planErrorCode(() =>
        validateAiWriteBatch([
          {
            tool: 'materials.soft_delete',
            targetId: '11111111-1111-1111-8111-111111111111',
            payload: { reason: 'x' },
            expectedVersion: 1,
          },
          {
            tool: 'materials.soft_delete',
            targetId: '22222222-2222-2222-8222-222222222222',
            payload: { reason: 'x' },
            expectedVersion: 1,
          },
        ]),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
  });

  it('rejects business_records and other invented tools', () => {
    expect(
      planErrorCode(() =>
        validateAiWritePlan({
          tool: 'business_records.create',
          payload: { data: {} },
        }),
      ),
    ).toBe('INVALID_AI_WRITE_PLAN');
  });
});
