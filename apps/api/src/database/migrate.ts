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

import { migrateDatabase } from './migration-runner';

void migrateDatabase()
  .then((result) => {
    const applied = result.applied.join(', ') || 'none';
    const skipped = result.skipped.join(', ') || 'none';
    console.log(`Database migrations applied: ${applied}`);
    console.log(`Database migrations skipped: ${skipped}`);
  })
  .catch((error: unknown) => {
    console.error('Database migration failed', error);
    process.exitCode = 1;
  });
