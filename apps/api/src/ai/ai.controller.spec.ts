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

import { UnprocessableEntityException } from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import { TENANT_CONTEXT_REQUIRED } from '../identity/tenant-context.decorator';
import { REQUIRED_ROLES } from '../identity/roles.decorator';
import { AiController } from './ai.controller';
import type { AiAskService } from './ai-ask.service';
import type { AiSuggestionService } from './ai-suggestion.service';
import type { AiEgressPolicyService } from './ai-egress-policy.service';

describe('AI HTTP scope', () => {
  const ask = jest
    .fn()
    .mockResolvedValue({ status: 'no_evidence', citations: [] });
  const suggest = jest
    .fn()
    .mockResolvedValue({ status: 'no_evidence', citations: [] });
  const createConversation = jest.fn();
  const listConversations = jest.fn();
  const getConversation = jest.fn();
  const appId = '22222222-2222-4222-8222-222222222222';
  const requireApplication = jest.fn().mockResolvedValue({
    id: appId,
    status: 'draft',
  });
  const egressPolicy = { get: jest.fn(), update: jest.fn() };
  const controller = new AiController(
    {
      ask,
      createConversation,
      listConversations,
      getConversation,
    } as unknown as AiAskService,
    { suggest } as unknown as AiSuggestionService,
    { requireApplication } as unknown as AppAuthorizationService,
    egressPolicy as unknown as AiEgressPolicyService,
  );
  const context = {
    membership: {
      id: 'member',
      tenant: { id: 'verified-tenant' },
    },
  } as TenantContext;

  beforeEach(() => jest.clearAllMocks());

  it('requires verified tenant context on every AI route', () => {
    expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, AiController)).toBe(
      true,
    );
  });

  it('limits tenant-wide egress policy changes to tenant admins', () => {
    for (const method of ['getEgressPolicy', 'updateEgressPolicy'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        AiController.prototype,
        method,
      );
      expect(
        Reflect.getMetadata(REQUIRED_ROLES, descriptor?.value as object),
      ).toEqual(['tenant_admin']);
    }
  });

  it('takes tenant and member only from verified context', async () => {
    await controller.ask(appId, context, { question: 'Why?' });
    expect(ask).toHaveBeenCalledWith(
      'verified-tenant',
      appId,
      'member',
      'Why?',
    );
    expect(() =>
      controller.ask(appId, context, {
        question: 'Why?',
        tenantId: 'other',
      }),
    ).toThrow(UnprocessableEntityException);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('lets a tenant admin manage policy without an app role permission', async () => {
    await controller.getEgressPolicy(appId, context);
    await controller.updateEgressPolicy(appId, context, {
      enabled: true,
      provider: 'cloudflare',
      allowRuntimeData: true,
      allowFiles: false,
      allowPublishedConfig: true,
    });

    expect(requireApplication).toHaveBeenNthCalledWith(
      1,
      'verified-tenant',
      appId,
    );
    expect(requireApplication).toHaveBeenNthCalledWith(
      2,
      'verified-tenant',
      appId,
    );
    expect(egressPolicy.get).toHaveBeenCalledWith('verified-tenant');
    expect(egressPolicy.update).toHaveBeenCalledWith(
      'verified-tenant',
      'member',
      {
        enabled: true,
        provider: 'cloudflare',
        allowRuntimeData: true,
        allowFiles: false,
        allowPublishedConfig: true,
      },
    );
  });

  it('passes a conversation id only when the client supplies one', async () => {
    await controller.ask(appId, context, {
      question: 'Why?',
      conversationId: '33333333-3333-4333-8333-333333333333',
    });
    expect(ask).toHaveBeenCalledWith(
      'verified-tenant',
      appId,
      'member',
      'Why?',
      '33333333-3333-4333-8333-333333333333',
    );
  });

  it('rejects non-string conversation ids', () => {
    expect(() =>
      controller.ask(appId, context, {
        question: 'Why?',
        conversationId: 123,
      }),
    ).toThrow(UnprocessableEntityException);
  });

  it('binds draft version and scope from the path and context', async () => {
    await controller.suggest(appId, '2', context);
    expect(suggest).toHaveBeenCalledWith('verified-tenant', appId, 'member', 2);
  });

  it('passes an unsaved draft snapshot to the suggestion service', async () => {
    const input = {
      definition: { appId, tenantId: 'verified-tenant', version: 2 },
      baseLockVersion: 4,
      baseSnapshotChecksum: 'a'.repeat(64),
    };

    await controller.suggest(appId, '2', context, input);

    expect(suggest).toHaveBeenCalledWith(
      'verified-tenant',
      appId,
      'member',
      2,
      input,
    );
  });

  it('rejects unsupported unsaved Builder AI input', () => {
    expect(() =>
      controller.suggest(appId, '2', context, {
        definition: {},
        unsupported: true,
      }),
    ).toThrow(UnprocessableEntityException);
  });
});
