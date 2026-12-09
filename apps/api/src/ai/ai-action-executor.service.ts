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
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import { AttendanceService } from '../attendance/attendance.service';
import { CrmService } from '../crm/crm.service';
import { EmployeesService } from '../employees/employees.service';
import type {
  CreateEmployeeBody,
  UpdateEmployeeBody,
} from '../employees/employees.input';
import type {
  CreateMaterialBody,
  UpdateMaterialNoteBody,
} from '../materials/materials.input';
import { parseCreatePurchaseRequestBody } from '../purchase-requests/purchase-requests.input';
import type { PeriodInput } from '../payroll/payroll.input';
import type {
  advanceInput,
  contactInput,
  customerInput,
  opportunityInput,
} from '../crm/crm.input';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { InventoryService } from '../inventory/inventory.service';
import { MaterialsService } from '../materials/materials.service';
import { PayrollService } from '../payroll/payroll.service';
import { PurchaseRequestsService } from '../purchase-requests/purchase-requests.service';
import { AI_CONFIG, type AiConfig } from './ai.config';
import { AiEgressPolicyService } from './ai-egress-policy.service';
import {
  AiActionProposalRepository,
  toAiActionProposalView,
  type AiActionProposal,
  type AiActionProposalView,
} from './ai-action-proposal.repository';
import { aiWriteToolDefinition, type AiWritePlan } from './ai-write-tools';
import { aiWriteDisabled } from './ai-action-planner.service';

function errorCodeOf(error: unknown): string {
  const response =
    error instanceof Error &&
    typeof (error as unknown as { getResponse?: unknown }).getResponse ===
      'function'
      ? (error as unknown as { getResponse(): unknown }).getResponse()
      : null;
  const nested =
    response && typeof response === 'object'
      ? (response as { error?: { code?: unknown } }).error
      : null;
  if (nested && typeof nested.code === 'string') return nested.code;
  if (error instanceof Error && error.message) return error.message;
  return 'AI_WRITE_FAILED';
}

function aiWriteUnavailable(domain: string): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'AI_WRITE_UNAVAILABLE',
      message: `The ${domain} module is not enabled in this deployment.`,
    },
  });
}

function resultId(result: unknown): string {
  const row = result as { id?: unknown };
  if (typeof row.id !== 'string') throw new Error('AI write returned no id');
  return row.id;
}

function resultVersion(result: unknown): number | null {
  const row = result as { lockVersion?: unknown; lock_version?: unknown };
  if (typeof row.lockVersion === 'number') return row.lockVersion;
  if (typeof row.lock_version === 'number') return row.lock_version;
  return null;
}

@Injectable()
export class AiActionExecutorService {
  constructor(
    @Inject(AI_CONFIG) private readonly config: AiConfig,
    private readonly authorization: AppAuthorizationService,
    private readonly egressPolicy: AiEgressPolicyService,
    private readonly proposals: AiActionProposalRepository,
    private readonly materials: MaterialsService,
    private readonly crm: CrmService,
    private readonly employees: EmployeesService,
    private readonly purchaseRequests: PurchaseRequestsService,
    private readonly inventory: InventoryService,
    // Attendance is optional (see planner): the attendance tool fails
    // with AI_WRITE_UNAVAILABLE when its module is disabled. Payroll
    // resolves via AiModule's PayrollModule import (PR #235).
    // NOTE: the explicit @Inject() is required — the `| null` union makes
    // TypeScript emit `Object` for design:paramtypes, so without it Nest
    // can never resolve these tokens and they stay null even when the
    // module is imported (verified live: payroll returned
    // AI_WRITE_UNAVAILABLE despite the PayrollModule import).
    @Optional()
    @Inject(AttendanceService)
    private readonly attendance: AttendanceService | null,
    @Optional()
    @Inject(PayrollService)
    private readonly payroll: PayrollService | null,
    private readonly audit: AuditService,
  ) {}

  private scope(tenantId: string, applicationId: string, membershipId: string) {
    return { tenantId, applicationId, membershipId };
  }

  private async recordAudit(
    tenantId: string,
    membershipId: string,
    action: string,
    proposal: AiActionProposal,
    result: 'success' | 'denied' | 'failed',
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    await this.audit.record({
      tenantId,
      actorMembershipId: membershipId,
      action,
      resourceType: 'ai_action_proposal',
      resourceId: proposal.id,
      result,
      metadata: {
        proposalId: proposal.id,
        tool: proposal.tool,
        domain: proposal.domain,
        operation: proposal.operation,
        targetId: proposal.targetId,
        status: proposal.status,
        ...extra,
      },
    });
  }

  /**
   * Confirm + execute a proposal. Every check is re-run here, immediately
   * before the write: config, checksum, TTL, idempotency key, egress,
   * dual permission (ai.write.* + domain), quota and expectedVersion.
   * A proposal executes at most once: the status transition is
   * conditional, so a concurrent second confirm sees a non-proposed
   * proposal and stops.
   *
   * Tools that require a second approver stop at `pending_approval`
   * here; execution happens in `approve`, by a different member.
   */
  async confirm(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    proposalId: string,
    input: { proposalChecksum: string; idempotencyKey?: string },
  ): Promise<AiActionProposalView> {
    if (!this.config.writeEnabled) throw aiWriteDisabled();
    const proposal = await this.loadCreatorProposal(
      tenantId,
      applicationId,
      membershipId,
      proposalId,
    );
    this.checkChecksumAndTtl(proposal, input);
    const definition = aiWriteToolDefinition(proposal.tool);
    // The confirmer must hold the tool's ai.write.* permission and the
    // domain permission even before the proposal moves to pending_approval.
    await this.authorization.requirePermission(
      this.scope(tenantId, applicationId, membershipId),
      definition.aiPermission,
    );
    await this.authorization.requirePermission(
      this.scope(tenantId, applicationId, membershipId),
      definition.domainPermission,
    );
    if (definition.requiresSecondApprover) {
      const pending = await this.proposals.transition(
        tenantId,
        applicationId,
        proposal.id,
        ['proposed'],
        'pending_approval',
      );
      const view = toAiActionProposalView(
        pending ?? { ...proposal, status: 'pending_approval' },
      );
      await this.recordAudit(
        tenantId,
        membershipId,
        AuditAction.AI_WRITE_CONFIRM,
        view,
        AuditResult.SUCCESS,
        { status: 'pending_approval' },
      );
      return view;
    }
    return this.execute(tenantId, applicationId, membershipId, proposal, input);
  }

  /**
   * Second approver: must differ from the proposal creator (Decision 3),
   * hold ai.write.approve + the domain permission, and approve the exact
   * proposal that was previewed. Execution re-runs every executor check.
   */
  async approve(
    tenantId: string,
    applicationId: string,
    approverMembershipId: string,
    proposalId: string,
  ): Promise<AiActionProposalView> {
    if (!this.config.writeEnabled) throw aiWriteDisabled();
    const proposal = await this.loadAnyProposal(
      tenantId,
      applicationId,
      proposalId,
    );
    if (proposal.status !== 'pending_approval') {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_NOT_PENDING_APPROVAL',
          message: 'The proposal is not waiting for approval.',
        },
      });
    }
    if (proposal.membershipId === approverMembershipId) {
      throw new ForbiddenException({
        error: {
          code: 'AI_ACTION_SELF_APPROVAL',
          message: 'The proposal creator cannot approve their own action.',
        },
      });
    }
    const definition = aiWriteToolDefinition(proposal.tool);
    await this.authorization.requirePermission(
      this.scope(tenantId, applicationId, approverMembershipId),
      'ai.write.approve',
    );
    await this.authorization.requirePermission(
      this.scope(tenantId, applicationId, approverMembershipId),
      definition.domainPermission,
    );
    const view = await this.execute(
      tenantId,
      applicationId,
      proposal.membershipId,
      proposal,
      { proposalChecksum: proposal.proposalChecksum },
      approverMembershipId,
    );
    return view;
  }

  async reject(
    tenantId: string,
    applicationId: string,
    approverMembershipId: string,
    proposalId: string,
    reason: string,
  ): Promise<AiActionProposalView> {
    const proposal = await this.loadAnyProposal(
      tenantId,
      applicationId,
      proposalId,
    );
    if (proposal.status !== 'pending_approval') {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_NOT_PENDING_APPROVAL',
          message: 'The proposal is not waiting for approval.',
        },
      });
    }
    if (proposal.membershipId === approverMembershipId) {
      throw new ForbiddenException({
        error: {
          code: 'AI_ACTION_SELF_APPROVAL',
          message: 'The proposal creator cannot reject their own action.',
        },
      });
    }
    const rejected = await this.proposals.transition(
      tenantId,
      applicationId,
      proposal.id,
      ['pending_approval'],
      'rejected',
      { approverMembershipId, rejectionReason: reason },
    );
    const view = toAiActionProposalView(
      rejected ?? { ...proposal, status: 'rejected' },
    );
    await this.recordAudit(
      tenantId,
      approverMembershipId,
      AuditAction.AI_WRITE_REJECT,
      view,
      AuditResult.SUCCESS,
      { reason },
    );
    return view;
  }

  async cancel(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    proposalId: string,
  ): Promise<AiActionProposalView> {
    const proposal = await this.loadCreatorProposal(
      tenantId,
      applicationId,
      membershipId,
      proposalId,
    );
    if (
      proposal.status !== 'proposed' &&
      proposal.status !== 'pending_approval'
    ) {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_NOT_PROPOSED',
          message: `The proposal is ${proposal.status} and cannot be cancelled.`,
        },
      });
    }
    const cancelled = await this.proposals.transition(
      tenantId,
      applicationId,
      proposal.id,
      ['proposed', 'pending_approval'],
      'cancelled',
    );
    const view = toAiActionProposalView(
      cancelled ?? { ...proposal, status: 'cancelled' },
    );
    await this.recordAudit(
      tenantId,
      membershipId,
      AuditAction.AI_WRITE_CANCEL,
      view,
      AuditResult.SUCCESS,
    );
    return view;
  }

  /**
   * Undo / restore (Decision 6): create/update within 15 minutes of
   * execution, soft-delete restore within 30 days. Restore is itself a
   * confirmed action on the executed proposal, audited separately.
   */
  async restore(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    proposalId: string,
  ): Promise<AiActionProposalView> {
    if (!this.config.writeEnabled) throw aiWriteDisabled();
    const proposal = await this.loadCreatorProposal(
      tenantId,
      applicationId,
      membershipId,
      proposalId,
    );
    if (proposal.status !== 'executed') {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_NOT_EXECUTED',
          message: 'Only an executed proposal can be restored.',
        },
      });
    }
    const executedAt = new Date(
      proposal.executedAt ?? proposal.updatedAt,
    ).getTime();
    const ageMs = Date.now() - executedAt;
    const isDelete = proposal.operation === 'delete';
    const windowMs = isDelete
      ? this.config.writeRestoreDays * 24 * 60 * 60_000
      : this.config.writeUndoMinutes * 60_000;
    if (ageMs > windowMs) {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_RESTORE_EXPIRED',
          message: isDelete
            ? 'The 30-day restore window has passed.'
            : 'The 15-minute undo window has passed.',
        },
      });
    }
    await this.authorization.requirePermission(
      this.scope(tenantId, applicationId, membershipId),
      'ai.write.restore',
    );
    const idempotencyKey = `ai-action-restore:${proposal.id}`;
    const recordId = proposal.resultRecordId as string;
    const version = proposal.resultVersion ?? 1;
    switch (proposal.tool) {
      case 'materials.create':
      case 'customers.create': {
        // Undo a create by soft-deleting the record just created.
        if (proposal.tool === 'materials.create') {
          await this.materials.softDelete({
            tenantId,
            applicationId,
            actorMembershipId: membershipId,
            materialId: recordId,
            idempotencyKey,
            expectedVersion: version,
            reason: 'AI write undo',
          });
        } else {
          await this.crm.softDeleteCustomer(
            { tenantId, appId: applicationId, membershipId },
            recordId,
            idempotencyKey,
            { reason: 'AI write undo', expectedVersion: version },
          );
        }
        break;
      }
      case 'materials.update_note': {
        const before = proposal.beforeSnapshot;
        if (!before || typeof before.note !== 'string') {
          throw new BadRequestException({
            error: {
              code: 'AI_WRITE_RESTORE_UNSUPPORTED',
              message: 'No before snapshot is available to restore.',
            },
          });
        }
        await this.materials.updateNote({
          tenantId,
          applicationId,
          actorMembershipId: membershipId,
          materialId: proposal.targetId as string,
          idempotencyKey,
          body: { note: before.note, expectedVersion: version },
        });
        break;
      }
      case 'employees.update': {
        const before = proposal.beforeSnapshot;
        if (!before) {
          throw new BadRequestException({
            error: {
              code: 'AI_WRITE_RESTORE_UNSUPPORTED',
              message: 'No before snapshot is available to restore.',
            },
          });
        }
        await this.employees.update({
          tenantId,
          applicationId,
          actorMembershipId: membershipId,
          employeeId: proposal.targetId as string,
          idempotencyKey,
          body: {
            ...(before as unknown as UpdateEmployeeBody),
            expectedVersion: version,
          },
        });
        break;
      }
      case 'materials.soft_delete':
      case 'customers.soft_delete': {
        if (proposal.tool === 'materials.soft_delete') {
          await this.materials.restore({
            tenantId,
            applicationId,
            actorMembershipId: membershipId,
            materialId: proposal.targetId as string,
            idempotencyKey,
          });
        } else {
          await this.crm.restoreCustomer(
            { tenantId, appId: applicationId, membershipId },
            proposal.targetId as string,
            idempotencyKey,
          );
        }
        break;
      }
      case 'employees.soft_delete': {
        await this.employees.restore({
          tenantId,
          applicationId,
          actorMembershipId: membershipId,
          employeeId: proposal.targetId as string,
          idempotencyKey,
        });
        break;
      }
      default:
        throw new BadRequestException({
          error: {
            code: 'AI_WRITE_RESTORE_UNSUPPORTED',
            message: `Restore is not supported for ${proposal.tool}.`,
          },
        });
    }
    const restored = await this.proposals.transition(
      tenantId,
      applicationId,
      proposal.id,
      ['executed'],
      'restored',
    );
    const view = toAiActionProposalView(
      restored ?? { ...proposal, status: 'restored' },
    );
    await this.recordAudit(
      tenantId,
      membershipId,
      AuditAction.AI_WRITE_RESTORE,
      view,
      AuditResult.SUCCESS,
    );
    return view;
  }

  private async execute(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    proposal: AiActionProposal,
    input: { proposalChecksum: string; idempotencyKey?: string },
    approverMembershipId?: string,
  ): Promise<AiActionProposalView> {
    if (
      proposal.status !== 'proposed' &&
      proposal.status !== 'pending_approval'
    ) {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_NOT_PROPOSED',
          message: `The proposal is ${proposal.status} and cannot be confirmed.`,
        },
      });
    }
    if (
      input.idempotencyKey !== undefined &&
      input.idempotencyKey !== proposal.idempotencyKey
    ) {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_IDEMPOTENCY_MISMATCH',
          message: 'The idempotency key does not match the proposal.',
        },
      });
    }
    const plans = this.plansOf(proposal);
    const definition = aiWriteToolDefinition(proposal.tool);
    try {
      await this.egressPolicy.requireAiWrite(
        tenantId,
        definition.domain,
        definition.operation,
      );
      // Dual permission, re-checked immediately before execution.
      await this.authorization.requirePermission(
        this.scope(tenantId, applicationId, membershipId),
        definition.aiPermission,
      );
      await this.authorization.requirePermission(
        this.scope(tenantId, applicationId, membershipId),
        definition.domainPermission,
      );
      await this.requireQuota(tenantId, membershipId, plans.length);
      const results: unknown[] = [];
      for (let index = 0; index < plans.length; index += 1) {
        const plan = plans[index];
        const key =
          plans.length === 1
            ? proposal.idempotencyKey
            : `${proposal.idempotencyKey}:${index}`;
        results.push(
          await this.executeSingle(
            tenantId,
            applicationId,
            membershipId,
            plan,
            key,
          ),
        );
      }
      const first = results[0];
      const executed = await this.proposals.transition(
        tenantId,
        applicationId,
        proposal.id,
        ['proposed', 'pending_approval'],
        'executed',
        {
          resultRecordId: resultId(first),
          resultVersion: resultVersion(first),
          executedAt: new Date(),
          ...(approverMembershipId ? { approverMembershipId } : {}),
        },
      );
      const view = toAiActionProposalView(
        executed ?? {
          ...proposal,
          status: 'executed',
          resultRecordId: resultId(first),
          resultVersion: resultVersion(first),
          executedAt: new Date().toISOString(),
        },
      );
      await this.recordAudit(
        tenantId,
        approverMembershipId ?? membershipId,
        AuditAction.AI_WRITE_EXECUTE,
        view,
        AuditResult.SUCCESS,
        { resultRecordId: resultId(first) },
      );
      return view;
    } catch (error) {
      const code = errorCodeOf(error);
      await this.proposals.transition(
        tenantId,
        applicationId,
        proposal.id,
        ['proposed', 'pending_approval'],
        'failed',
        { errorCode: code, errorMessage: code },
      );
      const failed = {
        ...proposal,
        status: 'failed' as const,
        errorCode: code,
      };
      await this.recordAudit(
        tenantId,
        approverMembershipId ?? membershipId,
        AuditAction.AI_WRITE_FAILED,
        failed,
        AuditResult.FAILED,
        { errorCode: code },
      );
      throw error;
    }
  }

  private plansOf(proposal: AiActionProposal): AiWritePlan[] {
    const first: AiWritePlan = {
      tool: proposal.tool,
      domain: proposal.domain as AiWritePlan['domain'],
      operation: proposal.operation as AiWritePlan['operation'],
      targetId: proposal.targetId,
      payload: proposal.payload,
      expectedVersion: proposal.expectedVersion,
    };
    return proposal.batchItems ? [first, ...proposal.batchItems] : [first];
  }

  private async requireQuota(
    tenantId: string,
    membershipId: string,
    count: number,
  ): Promise<void> {
    const [tenantCount, userCount] = await Promise.all([
      this.proposals.countExecutedToday(tenantId, null),
      this.proposals.countExecutedToday(tenantId, membershipId),
    ]);
    if (
      tenantCount + count > this.config.writeDailyQuotaTenant ||
      userCount + count > this.config.writeDailyQuotaUser
    ) {
      throw new ForbiddenException({
        error: {
          code: 'AI_WRITE_QUOTA_EXCEEDED',
          message: 'The daily AI write quota has been reached.',
        },
      });
    }
  }

  private async executeSingle(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    plan: AiWritePlan,
    idempotencyKey: string,
  ): Promise<unknown> {
    const scope = { tenantId, appId: applicationId, membershipId };
    const actor = { tenantId, applicationId, actorMembershipId: membershipId };
    switch (plan.tool) {
      case 'materials.create':
        return this.materials.create({
          ...actor,
          idempotencyKey,
          body: plan.payload as unknown as CreateMaterialBody,
        });
      case 'materials.update_note': {
        // Re-read the current version first so a stale proposal fails
        // with 409 instead of overwriting someone else's edit.
        const current = await this.materials.get({
          tenantId,
          applicationId,
          materialId: plan.targetId as string,
        });
        if (
          plan.expectedVersion !== null &&
          current.lockVersion !== plan.expectedVersion
        ) {
          throw new ConflictException({
            error: {
              code: 'VERSION_CONFLICT',
              message: 'The material changed since the proposal was previewed.',
            },
          });
        }
        return this.materials.updateNote({
          ...actor,
          materialId: plan.targetId as string,
          idempotencyKey,
          body: plan.payload as unknown as UpdateMaterialNoteBody,
        });
      }
      case 'materials.soft_delete':
        return this.materials.softDelete({
          ...actor,
          materialId: plan.targetId as string,
          idempotencyKey,
          expectedVersion: plan.expectedVersion as number,
          reason: String((plan.payload as { reason: string }).reason),
        });
      case 'customers.create':
        return this.crm.createCustomer(
          scope,
          idempotencyKey,
          plan.payload as unknown as ReturnType<typeof customerInput>,
        );
      case 'customers.soft_delete':
        return this.crm.softDeleteCustomer(
          scope,
          plan.targetId as string,
          idempotencyKey,
          plan.payload as { reason: string; expectedVersion: number },
        );
      case 'contacts.create':
        return this.crm.createContact(
          scope,
          plan.targetId as string,
          idempotencyKey,
          plan.payload as unknown as ReturnType<typeof contactInput>,
        );
      case 'opportunities.create':
        return this.crm.createOpportunity(
          scope,
          idempotencyKey,
          plan.payload as unknown as ReturnType<typeof opportunityInput>,
        );
      case 'opportunities.advance':
        return this.crm.advance(
          scope,
          plan.targetId as string,
          idempotencyKey,
          plan.payload as unknown as ReturnType<typeof advanceInput>,
        );
      case 'employees.create':
        return this.employees.create({
          ...actor,
          idempotencyKey,
          body: plan.payload as unknown as CreateEmployeeBody,
        });
      case 'employees.update':
        return this.employees.update({
          ...actor,
          employeeId: plan.targetId as string,
          idempotencyKey,
          body: plan.payload as unknown as UpdateEmployeeBody,
        });
      case 'employees.soft_delete':
        return this.employees.softDelete({
          ...actor,
          employeeId: plan.targetId as string,
          idempotencyKey,
          body: {
            expectedVersion: plan.expectedVersion as number,
            reason: String((plan.payload as { reason: string }).reason),
          },
        });
      case 'purchase_requests.create_draft':
        // PurchaseRequestsService.create creates the request in `draft`;
        // submit/approve/reject are never AI tools (Decision 8).
        return this.purchaseRequests.create({
          ...actor,
          idempotencyKey,
          body: plan.payload as unknown as ReturnType<
            typeof parseCreatePurchaseRequestBody
          >,
        });
      case 'receipts.receive':
        return this.inventory.receive({
          ...actor,
          idempotencyKey,
          requestId: plan.targetId as string,
          expectedVersion: plan.expectedVersion as number,
        });
      case 'attendance.create_request': {
        if (!this.attendance) throw aiWriteUnavailable('attendance');
        const self = await this.attendance.selfEmployeeRef({
          tenantId,
          applicationId,
          actorMembershipId: membershipId,
        });
        if (!self) {
          throw new NotFoundException({
            error: {
              code: 'AI_WRITE_NO_EVIDENCE',
              message: 'No employee record is linked to this member.',
            },
          });
        }
        return this.attendance.createRequest(
          { tenantId, applicationId, actorMembershipId: membershipId },
          {
            employee: self,
            ...(plan.payload as {
              type: 'correction' | 'leave' | 'overtime';
              startsAt: string;
              endsAt: string;
              reason: string;
            }),
          },
        );
      }
      case 'payroll.create_period':
        if (!this.payroll) throw aiWriteUnavailable('payroll');
        return this.payroll.createPeriod(
          scope,
          idempotencyKey,
          plan.payload as unknown as PeriodInput,
        );
      case 'payroll.compute_run':
        if (!this.payroll) throw aiWriteUnavailable('payroll');
        return this.payroll.compute(
          scope,
          plan.targetId as string,
          idempotencyKey,
          plan.payload as unknown as {
            ruleSetId: string;
            inputBatchId: string;
          },
        );
    }
  }

  private async loadCreatorProposal(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    proposalId: string,
  ): Promise<AiActionProposal> {
    const proposal = await this.proposals.get(
      tenantId,
      applicationId,
      membershipId,
      proposalId,
    );
    if (!proposal) {
      throw new NotFoundException({
        error: {
          code: 'AI_ACTION_NOT_FOUND',
          message: 'The AI action proposal was not found.',
        },
      });
    }
    return proposal;
  }

  private async loadAnyProposal(
    tenantId: string,
    applicationId: string,
    proposalId: string,
  ): Promise<AiActionProposal> {
    const proposal = await this.proposals.getById(
      tenantId,
      applicationId,
      proposalId,
    );
    if (!proposal) {
      throw new NotFoundException({
        error: {
          code: 'AI_ACTION_NOT_FOUND',
          message: 'The AI action proposal was not found.',
        },
      });
    }
    return proposal;
  }

  private checkChecksumAndTtl(
    proposal: AiActionProposal,
    input: { proposalChecksum: string; idempotencyKey?: string },
  ): void {
    if (proposal.status !== 'proposed') {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_NOT_PROPOSED',
          message: `The proposal is ${proposal.status} and cannot be confirmed.`,
        },
      });
    }
    if (new Date(proposal.expiresAt).getTime() <= Date.now()) {
      void this.proposals.transition(
        proposal.tenantId,
        proposal.applicationId,
        proposal.id,
        ['proposed'],
        'expired',
      );
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_EXPIRED',
          message: 'The proposal expired; create a new one.',
        },
      });
    }
    if (input.proposalChecksum !== proposal.proposalChecksum) {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_CHECKSUM_MISMATCH',
          message: 'The proposal changed since it was previewed.',
        },
      });
    }
    if (
      input.idempotencyKey !== undefined &&
      input.idempotencyKey !== proposal.idempotencyKey
    ) {
      throw new ConflictException({
        error: {
          code: 'AI_ACTION_IDEMPOTENCY_MISMATCH',
          message: 'The idempotency key does not match the proposal.',
        },
      });
    }
  }
}
