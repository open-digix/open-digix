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

import { ForbiddenException } from '@nestjs/common';
import { AiEgressPolicyService } from './ai-egress-policy.service';
import type { AiEgressPolicyRepository } from './ai-egress-policy.repository';
import type { AiConfig } from './ai.config';

describe('AiEgressPolicyService', () => {
  const get = jest.fn();
  const upsert = jest.fn();
  const requeueEgressDenied = jest.fn();
  const config = { provider: 'cloudflare' } as AiConfig;
  let service: AiEgressPolicyService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AiEgressPolicyService(
      {
        get,
        upsert,
        requeueEgressDenied,
      } as unknown as AiEgressPolicyRepository,
      config,
    );
  });

  it('fails closed when the tenant has no policy', async () => {
    get.mockResolvedValue(null);
    await expect(service.requireEnabled('tenant')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('requires every evidence kind to be explicitly allowed', async () => {
    get.mockResolvedValue({
      tenantId: 'tenant',
      enabled: true,
      provider: 'cloudflare',
      allowRuntimeData: true,
      allowFiles: false,
      allowPublishedConfig: true,
      updatedByMembershipId: 'member',
      updatedAt: '2026-12-05T00:00:00.000Z',
    });
    await expect(
      service.requireAllowed('tenant', ['runtime_data', 'file']),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.requireAllowed('tenant', ['runtime_data', 'published_config']),
    ).resolves.toBeUndefined();
  });

  it('requeues jobs denied only because tenant egress was disabled', async () => {
    upsert.mockResolvedValue({ enabled: true });
    await service.update('tenant', 'member', {
      enabled: true,
      provider: 'cloudflare',
      allowRuntimeData: true,
      allowFiles: false,
      allowPublishedConfig: true,
    });
    expect(requeueEgressDenied).toHaveBeenCalledWith('tenant');
  });
});
