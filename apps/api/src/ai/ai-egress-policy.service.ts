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

import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AiConfig } from './ai.config';
import type { AiWriteDomain, AiWriteOperation } from './ai-write-tools';
import {
  AiEgressPolicyRepository,
  type AiTenantPolicy,
  type AiTenantPolicyInput,
} from './ai-egress-policy.repository';

export type AiEgressKind = 'runtime_data' | 'file' | 'published_config';
export const AI_EGRESS_DENIED_CODE = 'AI_EGRESS_DENIED';

export function isAiEgressDenied(error: unknown): boolean {
  if (!(error instanceof ForbiddenException)) return false;
  const response = error.getResponse();
  if (!response || typeof response !== 'object') return false;
  const nested = (response as { error?: unknown }).error;
  return Boolean(
    nested &&
    typeof nested === 'object' &&
    (nested as { code?: unknown }).code === AI_EGRESS_DENIED_CODE,
  );
}

function egressDenied(): ForbiddenException {
  return new ForbiddenException({
    error: {
      code: AI_EGRESS_DENIED_CODE,
      message: 'Tenant AI egress policy does not allow this data.',
    },
  });
}

@Injectable()
export class AiEgressPolicyService {
  constructor(
    private readonly repository: AiEgressPolicyRepository,
    private readonly config: AiConfig,
  ) {}

  get(tenantId: string): Promise<AiTenantPolicy | null> {
    return this.repository.get(tenantId);
  }

  async update(
    tenantId: string,
    membershipId: string,
    input: AiTenantPolicyInput,
  ): Promise<AiTenantPolicy> {
    const policy = await this.repository.upsert(tenantId, membershipId, input);
    if (input.enabled) await this.repository.requeueEgressDenied(tenantId);
    return policy;
  }

  async requireEnabled(tenantId: string): Promise<AiTenantPolicy> {
    const policy = await this.repository.get(tenantId);
    if (
      !policy ||
      !policy.enabled ||
      policy.provider !== this.config.provider
    ) {
      throw egressDenied();
    }
    return policy;
  }

  /**
   * AI write egress gate (plan section 5.2). Fail-closed: the tenant
   * policy must enable AI write and allowlist the exact domain and
   * operation. The provider must match the AI config, as for read egress.
   */
  async requireAiWrite(
    tenantId: string,
    domain: AiWriteDomain,
    operation: AiWriteOperation,
  ): Promise<void> {
    const policy = await this.requireEnabled(tenantId);
    if (
      !policy.allowAiWrite ||
      !policy.allowAiWriteDomains.includes(domain) ||
      !policy.allowAiWriteOperations.includes(operation)
    ) {
      throw egressDenied();
    }
  }

  async requireAllowed(
    tenantId: string,
    kinds: readonly AiEgressKind[],
  ): Promise<void> {
    const policy = await this.requireEnabled(tenantId);
    const allowed = new Set<AiEgressKind>(
      [
        policy.allowRuntimeData ? 'runtime_data' : null,
        policy.allowFiles ? 'file' : null,
        policy.allowPublishedConfig ? 'published_config' : null,
      ].filter((kind): kind is AiEgressKind => kind !== null),
    );
    if (kinds.some((kind) => !allowed.has(kind))) throw egressDenied();
  }
}
