/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
