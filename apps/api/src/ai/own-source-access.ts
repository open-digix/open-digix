/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
