/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { aiSourceGrantsMigration } from './ai-source-grants.migration';

describe('AI source grants migration', () => {
  it('adds a dedicated grant layer without replacing the B13a source schema', () => {
    expect(aiSourceGrantsMigration.id).toBe('0201_ai_source_grants');
    expect(aiSourceGrantsMigration.sql).toContain(
      'CREATE TABLE knowledge_source_grants',
    );
    expect(aiSourceGrantsMigration.sql).toContain(
      'knowledge_source_grants_source_fk',
    );
    expect(aiSourceGrantsMigration.sql).toContain(
      'knowledge_source_grants_target_version_fk',
    );
    expect(aiSourceGrantsMigration.sql).toContain(
      'knowledge_source_grants_share_fk',
    );
    expect(aiSourceGrantsMigration.sql).toContain(
      'knowledge_source_grants_revocation_consistent',
    );
    expect(aiSourceGrantsMigration.sql).not.toContain('DROP TABLE');
    expect(aiSourceGrantsMigration.sql).not.toContain(
      'CREATE TABLE knowledge_sources',
    );
  });
});
