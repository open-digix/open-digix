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

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { StoredFileRepository } from '../storage/stored-file.repository';
import { AiIndexRepository, type SearchChunk } from './ai-index.repository';
import type { AiScope } from './ai.types';

/** Owner-app policy adapter. A role/AI permission alone does not authorize a file. */
export class OwnSourceAccess {
  constructor(
    private readonly authorization: AppAuthorizationService,
    private readonly files: StoredFileRepository,
    private readonly index: AiIndexRepository,
  ) {}

  async canRead(scope: AiScope, chunk: SearchChunk): Promise<boolean> {
    if (!(await this.index.isCurrentOwnChunk(scope, chunk))) return false;
    if (chunk.kind === 'file') {
      if (!chunk.stored_file_id) return false;
      const file = await this.files.findReadableForApplication(
        scope.tenantId,
        chunk.stored_file_id,
        scope.applicationId,
        scope.applicationVersionId,
        scope.membershipId,
      );
      return file?.applicationId === scope.applicationId;
    }
    if (chunk.kind !== 'published_config') return false;
    try {
      // Published config reading is an explicit app policy, not ai.ask.
      await this.authorization.requirePermission(
        {
          tenantId: scope.tenantId,
          applicationId: scope.applicationId,
          membershipId: scope.membershipId,
        },
        'app.draft.read',
      );
      return true;
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      )
        return false;
      throw error;
    }
  }

  async title(scope: AiScope, chunk: SearchChunk): Promise<string | null> {
    if (chunk.kind === 'published_config') return 'Published configuration';
    if (!chunk.stored_file_id) return null;
    const file = await this.files.findReadableForApplication(
      scope.tenantId,
      chunk.stored_file_id,
      scope.applicationId,
      scope.applicationVersionId,
      scope.membershipId,
    );
    return file?.applicationId === scope.applicationId
      ? file.originalName
      : null;
  }
}
