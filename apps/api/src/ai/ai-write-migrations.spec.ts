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

import { aiActionProposalsMigration } from './ai-action-proposals.migration';
import { aiWriteEgressMigration } from './ai-write-egress.migration';
import { aiWriteSoftDeleteMigration } from './ai-write-soft-delete.migration';

describe('AI write migrations', () => {
  it('registers migrations 0206, 0207 and 0208 in order', () => {
    expect(aiWriteEgressMigration.id).toBe('0206_ai_write_egress');
    expect(aiActionProposalsMigration.id).toBe('0207_ai_action_proposals');
    expect(aiWriteSoftDeleteMigration.id).toBe('0208_ai_write_soft_delete');
  });

  it('adds fail-closed AI write egress flags to ai_tenant_policies', () => {
    expect(aiWriteEgressMigration.sql).toContain('allow_ai_write');
    expect(aiWriteEgressMigration.sql).toContain('allow_ai_write_domains');
    expect(aiWriteEgressMigration.sql).toContain('allow_ai_write_operations');
    expect(aiWriteEgressMigration.sql).toContain('DEFAULT false');
    expect(aiWriteEgressMigration.sql).toContain("DEFAULT '{}'");
  });

  it('creates the proposals table with every settled status', () => {
    for (const status of [
      'proposed',
      'confirmed',
      'pending_approval',
      'executed',
      'rejected',
      'cancelled',
      'expired',
      'failed',
      'revoked',
      'restored',
    ]) {
      expect(aiActionProposalsMigration.sql).toContain(`'${status}'`);
    }
    expect(aiActionProposalsMigration.sql).toContain('proposal_checksum');
    expect(aiActionProposalsMigration.sql).toContain('idempotency_key');
    expect(aiActionProposalsMigration.sql).toContain('batch_items');
    expect(aiActionProposalsMigration.sql).toContain(
      'UNIQUE (tenant_id, application_id, tool, idempotency_key)',
    );
  });

  it('adds soft-delete columns and indexes to materials and customers', () => {
    expect(aiWriteSoftDeleteMigration.sql).toContain('deleted_at');
    expect(aiWriteSoftDeleteMigration.sql).toContain(
      'deleted_by_membership_id',
    );
    expect(aiWriteSoftDeleteMigration.sql).toContain('ALTER TABLE materials');
    expect(aiWriteSoftDeleteMigration.sql).toContain('ALTER TABLE customers');
    expect(aiWriteSoftDeleteMigration.sql).not.toContain('DROP TABLE');
    expect(aiWriteSoftDeleteMigration.sql).not.toContain('DELETE FROM');
  });
});
