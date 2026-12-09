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

import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import {
  parseCreateMaterialBody,
  parseMaterialId,
  parseUpdateMaterialNoteBody,
} from '../materials/materials.input';
import {
  advanceInput,
  contactInput,
  customerInput,
  opportunityInput,
  uuid as crmUuid,
} from '../crm/crm.input';
import {
  parseCreateEmployeeBody,
  parseEmployeeId,
} from '../employees/employees.input';
import {
  parseCreatePurchaseRequestBody,
  parsePurchaseRequestId,
} from '../purchase-requests/purchase-requests.input';
import { periodInput, computeInput } from '../payroll/payroll.input';

/**
 * Closed allowlist of AI write tools.
 *
 * The model may only choose a tool from this registry; anything else is
 * rejected before any proposal is stored. No tool is a public endpoint and
 * no tool runs SQL directly — every tool maps to one existing domain
 * service method, invoked by the executor after re-checks.
 *
 * Phases (plan section 8, decisions 2026-12-07):
 *  - Phase 1: materials.create, materials.update_note
 *  - Phase 2: customers.create, contacts.create, opportunities.create,
 *    opportunities.advance, employees.update (contact info only),
 *    purchase_requests.create_draft (draft only, never submit/approve),
 *    materials.soft_delete, customers.soft_delete (second approver)
 *  - Enter-as-unified-button (2026-12-07): employees.create (new
 *    employee only, allowlisted contact/identity fields; account
 *    linking, approver and status are forced server-side — Decision 7).
 *  - Phase 3: batch proposals (max 5, same domain + operation, create
 *    tools only) — handled at proposal level, not as a separate tool.
 *  - Phase 4: receipts.receive, attendance.create_request,
 *    payroll.create_period, payroll.compute_run (all second approver;
 *    AI only drafts/computes, a human submits/approves via the existing
 *    endpoints). No business_records write tool (Decision 9).
 */
export type AiWriteToolId =
  | 'materials.create'
  | 'materials.update_note'
  | 'materials.soft_delete'
  | 'customers.create'
  | 'customers.soft_delete'
  | 'contacts.create'
  | 'opportunities.create'
  | 'opportunities.advance'
  | 'employees.create'
  | 'employees.update'
  | 'employees.soft_delete'
  | 'purchase_requests.create_draft'
  | 'receipts.receive'
  | 'attendance.create_request'
  | 'payroll.create_period'
  | 'payroll.compute_run';

export type AiWriteDomain =
  | 'materials'
  | 'customers'
  | 'contacts'
  | 'opportunities'
  | 'employees'
  | 'purchase_requests'
  | 'receipts'
  | 'attendance'
  | 'payroll';

export type AiWriteOperation = 'create' | 'update' | 'delete' | 'receive';

/** A validated, server-side plan. `payload` holds only allowlisted fields. */
export interface AiWritePlan {
  readonly tool: AiWriteToolId;
  readonly domain: AiWriteDomain;
  readonly operation: AiWriteOperation;
  /** Null for create. */
  readonly targetId: string | null;
  readonly payload: Record<string, unknown>;
  /** Required for update/delete/receive, absent for create. */
  readonly expectedVersion: number | null;
}

export type AiWritePermission =
  | 'ai.write.create'
  | 'ai.write.update'
  | 'ai.write.delete'
  | 'ai.write.receive';

export interface AiWriteToolDefinition {
  readonly tool: AiWriteToolId;
  readonly domain: AiWriteDomain;
  readonly operation: AiWriteOperation;
  /** AI-side permission the confirmer must hold. */
  readonly aiPermission: AiWritePermission;
  /** Domain permission the confirmer must also hold (dual check). */
  readonly domainPermission: string;
  /** True when a second approver must approve before execution. */
  readonly requiresSecondApprover: boolean;
}

export const AI_WRITE_TOOLS: readonly AiWriteToolDefinition[] = [
  {
    tool: 'materials.create',
    domain: 'materials',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'erp.materials.materials.create',
    requiresSecondApprover: false,
  },
  {
    tool: 'materials.update_note',
    domain: 'materials',
    operation: 'update',
    aiPermission: 'ai.write.update',
    domainPermission: 'erp.materials.materials.update_note',
    requiresSecondApprover: false,
  },
  {
    tool: 'materials.soft_delete',
    domain: 'materials',
    operation: 'delete',
    aiPermission: 'ai.write.delete',
    domainPermission: 'erp.materials.materials.delete',
    requiresSecondApprover: true,
  },
  {
    tool: 'customers.create',
    domain: 'customers',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'crm.customers.customers.create',
    requiresSecondApprover: false,
  },
  {
    tool: 'customers.soft_delete',
    domain: 'customers',
    operation: 'delete',
    aiPermission: 'ai.write.delete',
    domainPermission: 'crm.customers.customers.delete',
    requiresSecondApprover: true,
  },
  {
    tool: 'contacts.create',
    domain: 'contacts',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'crm.customers.contacts.create_contact',
    requiresSecondApprover: false,
  },
  {
    tool: 'opportunities.create',
    domain: 'opportunities',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'crm.opportunities.opportunities.create',
    requiresSecondApprover: false,
  },
  {
    tool: 'opportunities.advance',
    domain: 'opportunities',
    operation: 'update',
    aiPermission: 'ai.write.update',
    domainPermission: 'crm.opportunities.opportunities.advance',
    requiresSecondApprover: false,
  },
  {
    tool: 'employees.create',
    domain: 'employees',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'hr.employees.employees.create',
    requiresSecondApprover: false,
  },
  {
    tool: 'employees.update',
    domain: 'employees',
    operation: 'update',
    aiPermission: 'ai.write.update',
    domainPermission: 'hr.employees.employees.update',
    requiresSecondApprover: false,
  },
  {
    tool: 'employees.soft_delete',
    domain: 'employees',
    operation: 'delete',
    aiPermission: 'ai.write.delete',
    domainPermission: 'hr.employees.employees.delete',
    requiresSecondApprover: true,
  },
  {
    tool: 'purchase_requests.create_draft',
    domain: 'purchase_requests',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'erp.purchase_requests.requests.create',
    requiresSecondApprover: false,
  },
  {
    tool: 'receipts.receive',
    domain: 'receipts',
    operation: 'receive',
    aiPermission: 'ai.write.receive',
    domainPermission: 'erp.inventory.receipts.receive',
    requiresSecondApprover: true,
  },
  {
    tool: 'attendance.create_request',
    domain: 'attendance',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'hr.attendance.requests.create_self',
    requiresSecondApprover: true,
  },
  {
    tool: 'payroll.create_period',
    domain: 'payroll',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'hr.payroll.periods.create',
    requiresSecondApprover: true,
  },
  {
    tool: 'payroll.compute_run',
    domain: 'payroll',
    operation: 'create',
    aiPermission: 'ai.write.create',
    domainPermission: 'hr.payroll.runs.compute',
    requiresSecondApprover: true,
  },
] as const;

export function aiWriteToolDefinition(
  tool: AiWriteToolId,
): AiWriteToolDefinition {
  const found = AI_WRITE_TOOLS.find((entry) => entry.tool === tool);
  if (!found) throw invalidPlan('tool');
  return found;
}

export function isAiWriteToolId(value: unknown): value is AiWriteToolId {
  return (
    typeof value === 'string' &&
    AI_WRITE_TOOLS.some((entry) => entry.tool === value)
  );
}

function invalidPlan(path: string): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'INVALID_AI_WRITE_PLAN',
      path,
      message: 'The AI write plan is not valid.',
    },
  });
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw invalidPlan(path);
  return value as Record<string, unknown>;
}

function requirePositiveVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw invalidPlan('expectedVersion');
  return value;
}

function requireUuid(value: unknown): string {
  if (typeof value !== 'string') throw invalidPlan('targetId');
  return crmUuid(value, 'targetId');
}

/** Canonical JSON: sorted keys, so the checksum is order-independent. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value))
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

/** SHA-256 of the canonical plan, used as proposalChecksum (Decision 4). */
export function computeAiWriteProposalChecksum(
  plan: Pick<AiWritePlan, 'tool' | 'targetId' | 'payload' | 'expectedVersion'>,
): string {
  return createHash('sha256')
    .update(
      stableStringify({
        tool: plan.tool,
        targetId: plan.targetId,
        payload: plan.payload,
        expectedVersion: plan.expectedVersion,
      }),
    )
    .digest('hex');
}

export interface AiWriteDiffEntry {
  readonly field: string;
  readonly before: unknown;
  readonly after: unknown;
}

export interface AiWritePreview {
  readonly before: Record<string, unknown> | null;
  readonly after: Record<string, unknown>;
  readonly diff: readonly AiWriteDiffEntry[];
}

/**
 * Before/after preview for the confirmation card. `before` is the live
 * record snapshot taken at proposal time (null for create); `after` is
 * what the record will look like if the proposal executes. Fields the
 * payload does not touch keep their before value.
 */
export function buildAiWritePreview(
  plan: AiWritePlan,
  before: Record<string, unknown> | null,
): AiWritePreview {
  const payload = { ...plan.payload };
  delete payload.expectedVersion;
  if (
    plan.tool === 'materials.soft_delete' ||
    plan.tool === 'customers.soft_delete' ||
    plan.tool === 'employees.soft_delete'
  ) {
    return {
      before: before ?? {},
      after: { ...(before ?? {}), deleted: true },
      diff: [
        {
          field: 'deleted',
          before: before?.deleted ?? false,
          after: true,
        },
      ],
    };
  }
  if (before === null) {
    return {
      before: null,
      after: payload,
      diff: Object.entries(payload).map(([field, value]) => ({
        field,
        before: null,
        after: value,
      })),
    };
  }
  const after = { ...before, ...payload };
  const diff = Object.entries(payload).map(([field, value]) => ({
    field,
    before: before[field] ?? null,
    after: value,
  }));
  return { before, after, diff };
}

/** Batch (Phase 3): at most 5 single plans, same domain + operation. */
export const AI_WRITE_BATCH_MAX = 5;

export function validateAiWriteBatch(raw: unknown): AiWritePlan[] {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > AI_WRITE_BATCH_MAX)
    throw invalidPlan('batch');
  const plans = raw.map((item) => validateAiWritePlan(item));
  const first = plans[0];
  if (
    plans.some(
      (plan) =>
        plan.domain !== first.domain || plan.operation !== first.operation,
    )
  )
    throw invalidPlan('batch');
  if (plans.some((plan) => plan.operation === 'delete'))
    throw invalidPlan('batch');
  return plans;
}

/**
 * Validate a model-produced plan JSON against the closed tool registry.
 * Reuses the domain input parsers, so AI plans obey exactly the same
 * field limits as the normal HTTP endpoints. Unknown tools, unknown
 * fields and non-UUID target ids are rejected; nothing is defaulted.
 *
 * employees.update is the one exception to "payload is the service
 * body": the model only supplies contact fields (workEmail, workPhone).
 * The planner merges those onto the live record to build the full
 * UpdateEmployeeBody (Decision 7: contact info only — never salary,
 * linked account or status). The merged body is stored in the proposal
 * payload at planner time, not here. employees.create is similar: the
 * plan only carries allowlisted identity/contact fields; account,
 * approver, status and effective dates are forced here, never from
 * the model.
 */
export function validateAiWritePlan(raw: unknown): AiWritePlan {
  const value = asRecord(raw, 'plan');
  if (
    Object.keys(value).some(
      (key) =>
        !['tool', 'targetId', 'payload', 'expectedVersion'].includes(key),
    )
  )
    throw invalidPlan('plan');
  const tool = value.tool;
  if (!isAiWriteToolId(tool)) throw invalidPlan('tool');
  const definition = aiWriteToolDefinition(tool);
  const payload = asRecord(value.payload, 'payload');

  switch (tool) {
    case 'materials.create': {
      if (value.targetId !== undefined && value.targetId !== null)
        throw invalidPlan('targetId');
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId: null,
        payload: parseCreateMaterialBody(payload) as unknown as Record<
          string,
          unknown
        >,
        expectedVersion: null,
      };
    }
    case 'materials.update_note': {
      const targetId = parseMaterialId(requireUuid(value.targetId));
      if (Object.keys(payload).some((key) => key !== 'note'))
        throw invalidPlan('payload');
      const expectedVersion = requirePositiveVersion(value.expectedVersion);
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId,
        payload: parseUpdateMaterialNoteBody({
          note: payload.note,
          expectedVersion,
        }) as unknown as Record<string, unknown>,
        expectedVersion,
      };
    }
    case 'materials.soft_delete':
    case 'customers.soft_delete':
    case 'employees.soft_delete': {
      const targetId =
        tool === 'employees.soft_delete'
          ? parseEmployeeId(requireUuid(value.targetId))
          : requireUuid(value.targetId);
      const expectedVersion = requirePositiveVersion(value.expectedVersion);
      if (Object.keys(payload).some((key) => key !== 'reason'))
        throw invalidPlan('payload');
      if (typeof payload.reason !== 'string' || !payload.reason.trim())
        throw invalidPlan('reason');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId,
        payload: { reason: payload.reason.trim(), expectedVersion },
        expectedVersion,
      };
    }
    case 'customers.create': {
      if (value.targetId !== undefined && value.targetId !== null)
        throw invalidPlan('targetId');
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId: null,
        payload: customerInput(payload),
        expectedVersion: null,
      };
    }
    case 'contacts.create': {
      const targetId = requireUuid(value.targetId);
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId,
        payload: contactInput(payload),
        expectedVersion: null,
      };
    }
    case 'opportunities.create': {
      if (value.targetId !== undefined && value.targetId !== null)
        throw invalidPlan('targetId');
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId: null,
        payload: opportunityInput(payload),
        expectedVersion: null,
      };
    }
    case 'opportunities.advance': {
      const targetId = requireUuid(value.targetId);
      const body = advanceInput({
        ...payload,
        expectedVersion: value.expectedVersion,
      });
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId,
        payload: body,
        expectedVersion: body.expectedVersion,
      };
    }
    case 'employees.create': {
      if (value.targetId !== undefined && value.targetId !== null)
        throw invalidPlan('targetId');
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      // Only identity/contact fields may come from the plan. Account
      // linking, approver and status are never AI-supplied (Decision 7):
      // they are forced here, and effectiveFrom is today. Create input
      // rejects accountMembershipId entirely; account linking is a
      // separate flow.
      if (
        Object.keys(payload).some(
          (key) =>
            ![
              'employeeCode',
              'fullName',
              'workEmail',
              'workPhone',
              'departmentRef',
              'positionRef',
            ].includes(key),
        )
      )
        throw invalidPlan('payload');
      if (
        typeof payload.employeeCode !== 'string' ||
        !payload.employeeCode.trim() ||
        typeof payload.fullName !== 'string' ||
        !payload.fullName.trim()
      )
        throw invalidPlan('payload');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId: null,
        payload: parseCreateEmployeeBody({
          ...payload,
          approverMembershipId: null,
          employmentStatus: 'active',
          effectiveFrom: new Date().toISOString(),
          effectiveTo: null,
        }) as unknown as Record<string, unknown>,
        expectedVersion: null,
      };
    }
    case 'employees.update': {
      const targetId = parseEmployeeId(requireUuid(value.targetId));
      const expectedVersion = requirePositiveVersion(value.expectedVersion);
      if (
        Object.keys(payload).some(
          (key) => key !== 'workEmail' && key !== 'workPhone',
        )
      )
        throw invalidPlan('payload');
      // Contact info only (Decision 7). Null clears the field, matching
      // the domain parser's nullable-string handling.
      const contact: Record<string, unknown> = {};
      if (payload.workEmail !== undefined) {
        if (
          payload.workEmail !== null &&
          (typeof payload.workEmail !== 'string' ||
            payload.workEmail.length > 320 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.workEmail))
        )
          throw invalidPlan('workEmail');
        contact.workEmail = payload.workEmail;
      }
      if (payload.workPhone !== undefined) {
        if (
          payload.workPhone !== null &&
          (typeof payload.workPhone !== 'string' ||
            payload.workPhone.length > 32)
        )
          throw invalidPlan('workPhone');
        contact.workPhone = payload.workPhone;
      }
      if (Object.keys(contact).length === 0) throw invalidPlan('payload');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId,
        payload: { ...contact, expectedVersion },
        expectedVersion,
      };
    }
    case 'purchase_requests.create_draft': {
      if (value.targetId !== undefined && value.targetId !== null)
        throw invalidPlan('targetId');
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId: null,
        payload: parseCreatePurchaseRequestBody(payload) as unknown as Record<
          string,
          unknown
        >,
        expectedVersion: null,
      };
    }
    case 'receipts.receive': {
      const targetId = parsePurchaseRequestId(requireUuid(value.targetId));
      const expectedVersion = requirePositiveVersion(value.expectedVersion);
      if (Object.keys(payload).length > 0) throw invalidPlan('payload');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId,
        payload: { expectedVersion },
        expectedVersion,
      };
    }
    case 'attendance.create_request': {
      if (value.targetId !== undefined && value.targetId !== null)
        throw invalidPlan('targetId');
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      if (
        Object.keys(payload).some(
          (key) => !['type', 'startsAt', 'endsAt', 'reason'].includes(key),
        )
      )
        throw invalidPlan('payload');
      if (
        payload.type !== 'correction' &&
        payload.type !== 'leave' &&
        payload.type !== 'overtime'
      )
        throw invalidPlan('type');
      for (const key of ['startsAt', 'endsAt'] as const) {
        if (
          typeof payload[key] !== 'string' ||
          !Number.isFinite(Date.parse(payload[key]))
        )
          throw invalidPlan(key);
      }
      if (
        typeof payload.reason !== 'string' ||
        !payload.reason.trim() ||
        payload.reason.length > 1000
      )
        throw invalidPlan('reason');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId: null,
        payload: {
          type: payload.type,
          startsAt: new Date(payload.startsAt as string).toISOString(),
          endsAt: new Date(payload.endsAt as string).toISOString(),
          reason: payload.reason.trim(),
        },
        expectedVersion: null,
      };
    }
    case 'payroll.create_period': {
      if (value.targetId !== undefined && value.targetId !== null)
        throw invalidPlan('targetId');
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId: null,
        payload: periodInput(payload) as unknown as Record<string, unknown>,
        expectedVersion: null,
      };
    }
    case 'payroll.compute_run': {
      // targetId is the payroll period id; payload is {ruleSetId, inputBatchId}.
      const targetId = requireUuid(value.targetId);
      if (value.expectedVersion !== undefined && value.expectedVersion !== null)
        throw invalidPlan('expectedVersion');
      return {
        tool,
        domain: definition.domain,
        operation: definition.operation,
        targetId,
        payload: computeInput(payload),
        expectedVersion: null,
      };
    }
  }
}
