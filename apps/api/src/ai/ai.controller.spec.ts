import { UnprocessableEntityException } from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import { TENANT_CONTEXT_REQUIRED } from '../identity/tenant-context.decorator';
import { AiController } from './ai.controller';
import type { AiAskService } from './ai-ask.service';
import type { AiSuggestionService } from './ai-suggestion.service';

describe('AI HTTP scope', () => {
  const ask = jest
    .fn()
    .mockResolvedValue({ status: 'no_evidence', citations: [] });
  const suggest = jest
    .fn()
    .mockResolvedValue({ status: 'no_evidence', citations: [] });
  const controller = new AiController(
    { ask } as unknown as AiAskService,
    { suggest } as unknown as AiSuggestionService,
  );
  const appId = '22222222-2222-4222-8222-222222222222';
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

  it('binds draft version and scope from the path and context', async () => {
    await controller.suggest(appId, '2', context);
    expect(suggest).toHaveBeenCalledWith('verified-tenant', appId, 'member', 2);
  });
});
