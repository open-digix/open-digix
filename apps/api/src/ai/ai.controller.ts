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
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import type { TenantContext } from '../identity/identity.types';
import { parseAppId } from '../identity/app-role.input';
import type {
  AiConversationDetail,
  AiConversationSummary,
  AskAiResponse,
  SuggestWorkflowResponse,
} from './ai-api.contract';
import { AiAskService } from './ai-ask.service';
import { AiSuggestionService } from './ai-suggestion.service';
import { parseDraftVersion } from '../builder/normalize-draft.input';

@Controller('v1/apps')
@TenantScoped()
export class AiController {
  constructor(
    private readonly askService: AiAskService,
    private readonly suggestionService: AiSuggestionService,
  ) {}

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
    const conversationId = payload.conversationId as string | undefined;
    const args = [
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      payload.question as string,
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
      (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => key !== 'title') ||
        (body as Record<string, unknown>).title !== undefined &&
          typeof (body as Record<string, unknown>).title !== 'string')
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
  ): Promise<SuggestWorkflowResponse> {
    return this.suggestionService.suggest(
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      parseDraftVersion(version),
    );
  }
}
