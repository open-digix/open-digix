/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { aiMaterialLinksMigration } from './ai-material-links.migration';

describe('AI material links migration', () => {
  it('enforces material and source scope without equating record IDs', () => {
    expect(aiMaterialLinksMigration.id).toBe('0202_ai_material_links');
    expect(aiMaterialLinksMigration.sql).toContain(
      'REFERENCES materials (tenant_id, application_id, application_version_id, id)',
    );
    expect(aiMaterialLinksMigration.sql).toContain(
      'REFERENCES knowledge_sources (tenant_id, application_id, application_version_id, id)',
    );
    expect(aiMaterialLinksMigration.sql).toContain(
      'knowledge_sources_tenant_app_version_id_unique',
    );
    expect(aiMaterialLinksMigration.sql).not.toContain('DROP TABLE');
  });
});
