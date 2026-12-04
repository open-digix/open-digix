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
