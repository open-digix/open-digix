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

import { ForbiddenException } from '@nestjs/common';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import type { StoredFileRepository } from '../storage/stored-file.repository';
import type { AiIndexRepository, SearchChunk } from './ai-index.repository';
import { OwnSourceAccess } from './own-source-access';

const scope = {
  tenantId: 'tenant',
  applicationId: 'app',
  applicationVersionId: 'version',
  membershipId: 'member',
};
const chunk: SearchChunk = {
  id: 'chunk',
  source_id: 'source',
  kind: 'file',
  stored_file_id: 'file',
  version: 1,
  auth_revision: 1,
  content: 'private',
  score: 1,
};

describe('owner source policy adapter', () => {
  const requirePermission = jest.fn();
  const findReadableForApplication = jest.fn();
  const isCurrentOwnChunk = jest.fn();
  const access = new OwnSourceAccess(
    { requirePermission } as unknown as AppAuthorizationService,
    { findReadableForApplication } as unknown as StoredFileRepository,
    { isCurrentOwnChunk } as unknown as AiIndexRepository,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    isCurrentOwnChunk.mockResolvedValue(true);
    findReadableForApplication.mockResolvedValue({
      applicationId: 'app',
      originalName: 'File',
    });
    requirePermission.mockResolvedValue({});
  });

  it('requires current version/role/source and requester-only file policy', async () => {
    expect(await access.canRead(scope, chunk)).toBe(true);
    expect(findReadableForApplication).toHaveBeenCalledWith(
      'tenant',
      'file',
      'app',
      'version',
      'member',
    );
    isCurrentOwnChunk.mockResolvedValueOnce(false);
    expect(await access.canRead(scope, chunk)).toBe(false);
    findReadableForApplication.mockResolvedValueOnce({
      applicationId: 'other-app',
    });
    expect(await access.canRead(scope, chunk)).toBe(false);
    findReadableForApplication.mockResolvedValueOnce(null);
    expect(await access.canRead(scope, chunk)).toBe(false);
  });

  it('requires published config read permission independently of ai.ask', async () => {
    const config = {
      ...chunk,
      kind: 'published_config' as const,
      stored_file_id: null,
    };
    expect(await access.canRead(scope, config)).toBe(true);
    expect(requirePermission).toHaveBeenCalledWith(
      {
        tenantId: 'tenant',
        applicationId: 'app',
        membershipId: 'member',
      },
      'app.draft.read',
    );
    requirePermission.mockRejectedValueOnce(new ForbiddenException());
    expect(await access.canRead(scope, config)).toBe(false);
    expect(
      await access.canRead(scope, {
        ...chunk,
        kind: 'file',
        stored_file_id: null,
      }),
    ).toBe(false);
  });
});
