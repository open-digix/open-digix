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
