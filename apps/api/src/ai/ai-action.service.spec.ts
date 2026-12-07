import {
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import type { AuditService } from '../audit/audit.service';
import type { CrmService } from '../crm/crm.service';
import type { AiEgressPolicyService } from './ai-egress-policy.service';
import type { ThirdPartyAiAdapter } from './third-party-ai.adapter';
import type { AiConfig } from './ai.config';
import { AiActionService } from './ai-action.service';

describe('AI action gateway', () => {
  const scope = {
    tenantId: 'tenant',
    applicationId: 'app',
    membershipId: 'member',
  };
  const auth = { requirePermission: jest.fn() };
  const crm = { createCustomer: jest.fn() };
  const model = { generate: jest.fn() };
  const policy = { requireAllowed: jest.fn() };
  const audit = { record: jest.fn() };
  const config = { enabled: true, apiKey: 'test-secret' };
  const service = new AiActionService(
    auth as unknown as AppAuthorizationService,
    crm as unknown as CrmService,
    model as unknown as ThirdPartyAiAdapter,
    policy as unknown as AiEgressPolicyService,
    audit as unknown as AuditService,
    config as AiConfig,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    model.generate.mockResolvedValue(
      '{"customerCode":"C01","name":"Công ty A"}',
    );
    crm.createCustomer.mockResolvedValue({ id: 'created' });
  });

  it('previews model data without writing and confirms via scoped CRM API only', async () => {
    const preview = await service.preview(scope, {
      instruction: 'Tạo khách hàng Công ty A mã C01',
    });
    expect(preview.input).toEqual({ customerCode: 'C01', name: 'Công ty A' });
    expect(crm.createCustomer).not.toHaveBeenCalled();
    await service.confirm(scope, { token: preview.token });
    expect(crm.createCustomer).toHaveBeenCalledWith(
      { tenantId: 'tenant', appId: 'app', membershipId: 'member' },
      expect.stringMatching(/^ai-action:/),
      preview.input,
    );
    expect(auth.requirePermission).toHaveBeenCalledWith(scope, 'ai.ask');
    expect(auth.requirePermission).toHaveBeenCalledWith(
      scope,
      'crm.customers.customers.create',
    );
    expect(policy.requireAllowed).toHaveBeenCalledWith('tenant', [
      'runtime_data',
    ]);
  });

  it('rejects cross-member use and token tampering', async () => {
    const preview = await service.preview(scope, {
      instruction: 'Tạo khách hàng A mã C01',
    });
    await expect(
      service.confirm(
        { ...scope, membershipId: 'other' },
        { token: preview.token },
      ),
    ).rejects.toThrow(UnprocessableEntityException);
    await expect(
      service.confirm(scope, { token: preview.token.slice(0, -2) + 'aa' }),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(crm.createCustomer).not.toHaveBeenCalled();
  });

  it('expires proposals and reuses the same CRM idempotency key on retry', async () => {
    const preview = await service.preview(scope, {
      instruction: 'Tạo khách hàng Công ty A mã C01',
    });
    await service.confirm(scope, { token: preview.token });
    await service.confirm(scope, { token: preview.token });
    const calls = crm.createCustomer.mock.calls as unknown[][];
    expect(calls[0][1]).toBe(calls[1][1]);
    jest.useFakeTimers();
    try {
      jest.setSystemTime(Date.now() + 5 * 60_000);
      await expect(
        service.confirm(scope, { token: preview.token }),
      ).rejects.toThrow(UnprocessableEntityException);
    } finally {
      jest.useRealTimers();
    }
    expect(crm.createCustomer).toHaveBeenCalledTimes(2);
  });

  it('fails closed on missing data and revoked permissions', async () => {
    model.generate.mockResolvedValue('{}');
    await expect(
      service.preview(scope, { instruction: 'Tạo khách hàng' }),
    ).rejects.toThrow();
    auth.requirePermission.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.confirm(scope, { token: 'anything' })).rejects.toThrow(
      ForbiddenException,
    );
    expect(crm.createCustomer).not.toHaveBeenCalled();
  });
});
