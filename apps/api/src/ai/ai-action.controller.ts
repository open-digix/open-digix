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
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import type { TenantContext } from '../identity/identity.types';
import { parseAppId } from '../identity/app-role.input';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { AiActionExecutorService } from './ai-action-executor.service';
import { AiActionPlannerService } from './ai-action-planner.service';
import type { AiActionProposalView } from './ai-action-proposal.repository';

function actor(context: TenantContext) {
  return {
    tenantId: context.membership.tenant.id,
    membershipId: context.membership.id,
  };
}

/**
 * AI write actions. Confirmation is a button press carrying proposalId +
 * proposalChecksum (+ idempotencyKey) — never free chat text (Decision 4).
 * The executor re-checks permissions, egress, quota and version; the
 * route guard only gates the propose step, because the confirm step
 * needs the proposal's own tool to know which ai.write.* permission
 * applies. Approve/reject are second-approver only (Decision 3).
 *
 * This replaces the gateway branch's token-based preview/confirm for
 * CRM customer creation: proposals are now DB-backed, TTL 15 minutes,
 * and go through the same planner/executor as every other tool.
 */
@Controller('v1/apps')
@TenantScoped()
export class AiActionController {
  constructor(
    private readonly planner: AiActionPlannerService,
    private readonly executor: AiActionExecutorService,
  ) {}

  @Post(':appId/ai/actions')
  @RequireAppPermission('ai.write.propose')
  @HttpCode(HttpStatus.CREATED)
  propose(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ): Promise<AiActionProposalView> {
    const payload = parseProposeBody(body);
    const { tenantId, membershipId } = actor(context);
    return this.planner.propose(
      tenantId,
      parseAppId(appId),
      membershipId,
      payload,
    );
  }

  @Get(':appId/ai/actions')
  @RequireAppPermission('ai.write.propose')
  list(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<AiActionProposalView[]> {
    const { tenantId, membershipId } = actor(context);
    return this.planner.list(tenantId, parseAppId(appId), membershipId);
  }

  @Get(':appId/ai/actions/:proposalId')
  async get(
    @Param('appId') appId: string,
    @Param('proposalId') proposalId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<AiActionProposalView> {
    const { tenantId, membershipId } = actor(context);
    // Creator read needs ai.write.propose; a second approver without it
    // may still read a pending proposal via ai.write.approve.
    let proposal: AiActionProposalView | null = null;
    try {
      proposal = await this.planner.get(
        tenantId,
        parseAppId(appId),
        membershipId,
        proposalId,
      );
    } catch {
      proposal = null;
    }
    if (!proposal) {
      proposal = await this.planner.getForApproval(
        tenantId,
        parseAppId(appId),
        membershipId,
        proposalId,
      );
    }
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

  @Post(':appId/ai/actions/:proposalId/confirm')
  @HttpCode(HttpStatus.OK)
  confirm(
    @Param('appId') appId: string,
    @Param('proposalId') proposalId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ): Promise<AiActionProposalView> {
    const payload = parseConfirmBody(body);
    const { tenantId, membershipId } = actor(context);
    return this.executor.confirm(
      tenantId,
      parseAppId(appId),
      membershipId,
      proposalId,
      payload,
    );
  }

  @Post(':appId/ai/actions/:proposalId/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Param('appId') appId: string,
    @Param('proposalId') proposalId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<AiActionProposalView> {
    const { tenantId, membershipId } = actor(context);
    return this.executor.cancel(
      tenantId,
      parseAppId(appId),
      membershipId,
      proposalId,
    );
  }

  @Post(':appId/ai/actions/:proposalId/approve')
  @RequireAppPermission('ai.write.approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @Param('appId') appId: string,
    @Param('proposalId') proposalId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<AiActionProposalView> {
    const { tenantId, membershipId } = actor(context);
    return this.executor.approve(
      tenantId,
      parseAppId(appId),
      membershipId,
      proposalId,
    );
  }

  @Post(':appId/ai/actions/:proposalId/reject')
  @RequireAppPermission('ai.write.approve')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('appId') appId: string,
    @Param('proposalId') proposalId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ): Promise<AiActionProposalView> {
    const { tenantId, membershipId } = actor(context);
    const reason = parseReasonBody(body);
    return this.executor.reject(
      tenantId,
      parseAppId(appId),
      membershipId,
      proposalId,
      reason,
    );
  }

  @Post(':appId/ai/actions/:proposalId/restore')
  @RequireAppPermission('ai.write.restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Param('appId') appId: string,
    @Param('proposalId') proposalId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<AiActionProposalView> {
    const { tenantId, membershipId } = actor(context);
    return this.executor.restore(
      tenantId,
      parseAppId(appId),
      membershipId,
      proposalId,
    );
  }
}

function parseProposeBody(body: unknown): {
  question?: string;
  plan?: unknown;
  batch?: unknown;
  conversationId?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw invalidBody();
  const value = body as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) =>
        key !== 'question' &&
        key !== 'plan' &&
        key !== 'batch' &&
        key !== 'conversationId',
    )
  )
    throw invalidBody();
  if (value.question !== undefined && typeof value.question !== 'string')
    throw invalidBody();
  if (
    value.conversationId !== undefined &&
    typeof value.conversationId !== 'string'
  )
    throw invalidBody();
  if (
    value.question === undefined &&
    value.plan === undefined &&
    value.batch === undefined
  )
    throw invalidBody();
  return {
    ...(typeof value.question === 'string'
      ? { question: value.question }
      : {}),
    ...(value.plan !== undefined ? { plan: value.plan } : {}),
    ...(value.batch !== undefined ? { batch: value.batch } : {}),
    ...(typeof value.conversationId === 'string'
      ? { conversationId: value.conversationId }
      : {}),
  };
}

function parseConfirmBody(body: unknown): {
  proposalChecksum: string;
  idempotencyKey?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw invalidBody();
  const value = body as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) => key !== 'proposalChecksum' && key !== 'idempotencyKey',
    ) ||
    typeof value.proposalChecksum !== 'string' ||
    !value.proposalChecksum ||
    (value.idempotencyKey !== undefined &&
      typeof value.idempotencyKey !== 'string')
  )
    throw invalidBody();
  return {
    proposalChecksum: value.proposalChecksum,
    ...(typeof value.idempotencyKey === 'string'
      ? { idempotencyKey: value.idempotencyKey }
      : {}),
  };
}

function parseReasonBody(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw invalidBody();
  const value = body as Record<string, unknown>;
  if (
    Object.keys(value).some((key) => key !== 'reason') ||
    typeof value.reason !== 'string' ||
    !value.reason.trim()
  )
    throw invalidBody();
  return value.reason.trim();
}

function invalidBody(): UnprocessableEntityException {
  return new UnprocessableEntityException({
    error: { code: 'INVALID_INPUT', message: 'Invalid AI action body.' },
  });
}
