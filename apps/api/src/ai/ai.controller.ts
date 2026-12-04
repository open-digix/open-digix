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
import type { AskAiResponse, SuggestWorkflowResponse } from './ai-api.contract';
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
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      typeof (body as Record<string, unknown>).question !== 'string'
    ) {
      throw new UnprocessableEntityException({
        error: { code: 'INVALID_INPUT', message: 'Only question is required.' },
      });
    }
    return this.askService.ask(
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      (body as { question: string }).question,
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
