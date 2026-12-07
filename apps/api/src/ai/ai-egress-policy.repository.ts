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

import type { Pool } from 'pg';

export interface AiTenantPolicy {
  readonly tenantId: string;
  readonly enabled: boolean;
  readonly provider: 'cloudflare' | 'gemini';
  readonly allowRuntimeData: boolean;
  readonly allowFiles: boolean;
  readonly allowPublishedConfig: boolean;
  readonly allowAiWrite: boolean;
  readonly allowAiWriteDomains: readonly string[];
  readonly allowAiWriteOperations: readonly string[];
  readonly updatedByMembershipId: string | null;
  readonly updatedAt: string;
}

export interface AiTenantPolicyInput {
  readonly enabled: boolean;
  readonly provider: 'cloudflare' | 'gemini';
  readonly allowRuntimeData: boolean;
  readonly allowFiles: boolean;
  readonly allowPublishedConfig: boolean;
  readonly allowAiWrite?: boolean;
  readonly allowAiWriteDomains?: readonly string[];
  readonly allowAiWriteOperations?: readonly string[];
}

interface PolicyRow {
  tenant_id: string;
  enabled: boolean;
  provider: 'cloudflare' | 'gemini';
  allow_runtime_data: boolean;
  allow_files: boolean;
  allow_published_config: boolean;
  allow_ai_write: boolean;
  allow_ai_write_domains: string[];
  allow_ai_write_operations: string[];
  updated_by_membership_id: string | null;
  updated_at: Date | string;
}

function mapPolicy(row: PolicyRow): AiTenantPolicy {
  return {
    tenantId: row.tenant_id,
    enabled: row.enabled,
    provider: row.provider,
    allowRuntimeData: row.allow_runtime_data,
    allowFiles: row.allow_files,
    allowPublishedConfig: row.allow_published_config,
    allowAiWrite: row.allow_ai_write,
    allowAiWriteDomains: row.allow_ai_write_domains ?? [],
    allowAiWriteOperations: row.allow_ai_write_operations ?? [],
    updatedByMembershipId: row.updated_by_membership_id,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export class AiEgressPolicyRepository {
  constructor(private readonly pool: Pool) {}

  async get(tenantId: string): Promise<AiTenantPolicy | null> {
    const result = await this.pool.query<PolicyRow>(
      `SELECT tenant_id, enabled, provider, allow_runtime_data,
              allow_files, allow_published_config, allow_ai_write,
              allow_ai_write_domains, allow_ai_write_operations,
              updated_by_membership_id, updated_at
       FROM ai_tenant_policies
       WHERE tenant_id = $1`,
      [tenantId],
    );
    return result.rows[0] ? mapPolicy(result.rows[0]) : null;
  }

  async upsert(
    tenantId: string,
    membershipId: string,
    input: AiTenantPolicyInput,
  ): Promise<AiTenantPolicy> {
    const result = await this.pool.query<PolicyRow>(
      `INSERT INTO ai_tenant_policies (
         tenant_id, enabled, provider, allow_runtime_data, allow_files,
         allow_published_config, allow_ai_write, allow_ai_write_domains,
         allow_ai_write_operations, updated_by_membership_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (tenant_id) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         provider = EXCLUDED.provider,
         allow_runtime_data = EXCLUDED.allow_runtime_data,
         allow_files = EXCLUDED.allow_files,
         allow_published_config = EXCLUDED.allow_published_config,
         allow_ai_write = EXCLUDED.allow_ai_write,
         allow_ai_write_domains = EXCLUDED.allow_ai_write_domains,
         allow_ai_write_operations = EXCLUDED.allow_ai_write_operations,
         updated_by_membership_id = EXCLUDED.updated_by_membership_id,
         updated_at = now()
       RETURNING tenant_id, enabled, provider, allow_runtime_data,
                 allow_files, allow_published_config, allow_ai_write,
                 allow_ai_write_domains, allow_ai_write_operations,
                 updated_by_membership_id, updated_at`,
      [
        tenantId,
        input.enabled,
        input.provider,
        input.allowRuntimeData,
        input.allowFiles,
        input.allowPublishedConfig,
        input.allowAiWrite ?? false,
        input.allowAiWriteDomains ?? [],
        input.allowAiWriteOperations ?? [],
        membershipId,
      ],
    );
    return mapPolicy(result.rows[0]);
  }

  async requeueEgressDenied(tenantId: string): Promise<void> {
    await this.pool.query(
      `UPDATE index_jobs
       SET status = 'queued', attempts = 0, available_at = now(),
           lease_until = NULL, lease_token = NULL, updated_at = now()
       WHERE tenant_id = $1
         AND status IN ('queued', 'failed')
         AND error_code = 'AI_EGRESS_DENIED'`,
      [tenantId],
    );
  }
}
