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
  Param,
  Post,
  Put,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import type { TenantContext } from '../identity/identity.types';
import { parseAppId } from '../identity/app-role.input';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { RequireRoles } from '../identity/roles.decorator';
import type {
  AiConversationDetail,
  AiConversationSummary,
  AskAiResponse,
  SuggestWorkflowInput,
  SuggestWorkflowResponse,
} from './ai-api.contract';
import { AiAskService } from './ai-ask.service';
import { AiSuggestionService } from './ai-suggestion.service';
import { AiEgressPolicyService } from './ai-egress-policy.service';
import type { AiTenantPolicyInput } from './ai-egress-policy.repository';
import { parseDraftVersion } from '../builder/normalize-draft.input';

@Controller('v1/apps')
@TenantScoped()
export class AiController {
  constructor(
    private readonly askService: AiAskService,
    private readonly suggestionService: AiSuggestionService,
    private readonly authorization: AppAuthorizationService,
    private readonly egressPolicy: AiEgressPolicyService,
  ) {}

  @Get(':appId/ai/policy')
  @RequireRoles('tenant_admin')
  getEgressPolicy(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    const applicationId = parseAppId(appId);
    return this.authorization
      .requireApplication(context.membership.tenant.id, applicationId)
      .then(() => this.egressPolicy.get(context.membership.tenant.id));
  }

  @Put(':appId/ai/policy')
  @RequireRoles('tenant_admin')
  @HttpCode(HttpStatus.OK)
  updateEgressPolicy(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    const payload = parseEgressPolicyBody(body);
    const applicationId = parseAppId(appId);
    return this.authorization
      .requireApplication(context.membership.tenant.id, applicationId)
      .then(() =>
        this.egressPolicy.update(
          context.membership.tenant.id,
          context.membership.id,
          payload,
        ),
      );
  }

  @Post(':appId/ai/ask')
  @HttpCode(HttpStatus.OK)
  ask(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ): Promise<AskAiResponse> {
    const payload = body as {
      question?: unknown;
      conversationId?: unknown;
    };
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (key) => key !== 'question' && key !== 'conversationId',
      ) ||
      Object.keys(body).length < 1 ||
      typeof payload.question !== 'string' ||
      (payload.conversationId !== undefined &&
        typeof payload.conversationId !== 'string')
    ) {
      throw new UnprocessableEntityException({
        error: { code: 'INVALID_INPUT', message: 'Only question is required.' },
      });
    }
    const conversationId = payload.conversationId;
    const args = [
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      payload.question,
    ] as const;
    return conversationId === undefined
      ? this.askService.ask(...args)
      : this.askService.ask(...args, conversationId);
  }

  @Post(':appId/ai/conversations')
  @HttpCode(HttpStatus.CREATED)
  createConversation(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ): Promise<AiConversationSummary> {
    if (
      body !== undefined &&
      (!body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).some((key) => key !== 'title') ||
        ((body as Record<string, unknown>).title !== undefined &&
          typeof (body as Record<string, unknown>).title !== 'string'))
    ) {
      throw new UnprocessableEntityException({
        error: { code: 'INVALID_INPUT', message: 'Only title is allowed.' },
      });
    }
    return this.askService.createConversation(
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      (body as { title?: string } | undefined)?.title,
    );
  }

  @Get(':appId/ai/conversations')
  listConversations(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<AiConversationSummary[]> {
    return this.askService.listConversations(
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
    );
  }

  @Get(':appId/ai/conversations/:conversationId')
  getConversation(
    @Param('appId') appId: string,
    @Param('conversationId') conversationId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<AiConversationDetail> {
    return this.askService.getConversation(
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      conversationId,
    );
  }

  @Post(':appId/drafts/:version/ai-suggestions')
  @HttpCode(HttpStatus.OK)
  suggest(
    @Param('appId') appId: string,
    @Param('version') version: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body?: unknown,
  ): Promise<SuggestWorkflowResponse> {
    const input = parseSuggestBody(body);
    const args = [
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      parseDraftVersion(version),
    ] as const;
    return input === undefined
      ? this.suggestionService.suggest(...args)
      : this.suggestionService.suggest(...args, input);
  }
}

function parseSuggestBody(body: unknown): SuggestWorkflowInput | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new UnprocessableEntityException({
      error: { code: 'INVALID_INPUT', message: 'Invalid Builder AI input.' },
    });
  }
  const value = body as Record<string, unknown>;
  const allowedKeys = new Set([
    'definition',
    'baseLockVersion',
    'baseSnapshotChecksum',
  ]);
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) {
      throw new UnprocessableEntityException({
        error: {
          code: 'INVALID_INPUT',
          message: `Property '/${key}' is not allowed.`,
        },
      });
    }
  }
  if (
    value.definition !== undefined &&
    (typeof value.definition !== 'object' ||
      value.definition === null ||
      Array.isArray(value.definition))
  ) {
    throw new UnprocessableEntityException({
      error: {
        code: 'INVALID_INPUT',
        message: 'definition must be an object.',
      },
    });
  }
  if (
    value.baseLockVersion !== undefined &&
    (!Number.isInteger(value.baseLockVersion) ||
      (value.baseLockVersion as number) < 0)
  ) {
    throw new UnprocessableEntityException({
      error: {
        code: 'INVALID_INPUT',
        message: 'baseLockVersion must be a non-negative integer.',
      },
    });
  }
  if (
    value.baseSnapshotChecksum !== undefined &&
    typeof value.baseSnapshotChecksum !== 'string'
  ) {
    throw new UnprocessableEntityException({
      error: {
        code: 'INVALID_INPUT',
        message: 'baseSnapshotChecksum must be a string.',
      },
    });
  }
  return {
    ...(value.definition !== undefined
      ? { definition: value.definition as Record<string, unknown> }
      : {}),
    ...(value.baseLockVersion !== undefined
      ? { baseLockVersion: value.baseLockVersion as number }
      : {}),
    ...(value.baseSnapshotChecksum !== undefined
      ? { baseSnapshotChecksum: value.baseSnapshotChecksum }
      : {}),
  };
}

function parseEgressPolicyBody(body: unknown): AiTenantPolicyInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new UnprocessableEntityException({
      error: { code: 'INVALID_INPUT', message: 'Invalid AI policy.' },
    });
  }
  const value = body as Record<string, unknown>;
  const allowedKeys = new Set([
    'enabled',
    'provider',
    'allowRuntimeData',
    'allowFiles',
    'allowPublishedConfig',
  ]);
  if (
    Object.keys(value).some((key) => !allowedKeys.has(key)) ||
    typeof value.enabled !== 'boolean' ||
    (value.provider !== 'cloudflare' && value.provider !== 'gemini') ||
    typeof value.allowRuntimeData !== 'boolean' ||
    typeof value.allowFiles !== 'boolean' ||
    typeof value.allowPublishedConfig !== 'boolean'
  ) {
    throw new UnprocessableEntityException({
      error: { code: 'INVALID_INPUT', message: 'Invalid AI policy.' },
    });
  }
  return {
    enabled: value.enabled,
    provider: value.provider,
    allowRuntimeData: value.allowRuntimeData,
    allowFiles: value.allowFiles,
    allowPublishedConfig: value.allowPublishedConfig,
  };
}
