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

import type { Pool } from 'pg';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import type { StorageObjectService } from '../storage/storage-object.service';
import {
  KnowledgeSourceReader,
  type IndexSource,
} from './knowledge-source.reader';

describe('KnowledgeSourceReader', () => {
  const pool = { query: jest.fn() };
  const auth = { requirePermission: jest.fn() };
  const objects = { getObject: jest.fn() };
  const source = {
    id: 'source',
    tenant_id: 'tenant',
    application_id: 'app',
    application_version_id: 'version',
    selected_by_membership_id: 'member',
    kind: 'file',
    auth_revision: 1,
  } as IndexSource;
  let reader: KnowledgeSourceReader;

  beforeEach(() => {
    jest.resetAllMocks();
    reader = new KnowledgeSourceReader(
      pool as unknown as Pool,
      auth as unknown as AppAuthorizationService,
      objects as unknown as StorageObjectService,
      1024,
    );
    pool.query.mockResolvedValue({
      rows: [
        {
          storage_key: 'internal-key',
          content_type: 'text/plain',
          size_bytes: '20',
        },
      ],
    });
  });

  function body(bytes: Uint8Array) {
    return {
      transformToWebStream: () =>
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
        }),
    };
  }

  it('reads bounded UTF-8 text only after permission and clean-file SQL checks', async () => {
    objects.getObject.mockResolvedValue({
      body: body(Buffer.from('Chính sách')),
    });
    expect(await reader.read(source)).toBe('Chính sách');
    expect(auth.requirePermission).toHaveBeenCalledWith(
      {
        tenantId: 'tenant',
        applicationId: 'app',
        membershipId: 'member',
      },
      'ai.sources.manage',
    );
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("f.scan_status = 'clean'"),
      ['tenant', 'app', 'source', 1],
    );
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining(
        'r.application_version_id = s.application_version_id',
      ),
      expect.any(Array),
    );
  });

  it('does not read object storage if file is unscanned/out of scope or access was revoked', async () => {
    pool.query.mockResolvedValue({ rows: [] });
    await expect(reader.read(source)).rejects.toMatchObject({
      code: 'SOURCE_UNAVAILABLE',
    });
    expect(objects.getObject).not.toHaveBeenCalled();
    auth.requirePermission.mockRejectedValue(new Error('access denied'));
    await expect(reader.read(source)).rejects.toThrow('access denied');
    expect(objects.getObject).not.toHaveBeenCalled();
  });

  it('rejects PDF rather than pretending binary data is text', async () => {
    pool.query.mockResolvedValue({
      rows: [
        {
          storage_key: 'internal-key',
          content_type: 'application/pdf',
          size_bytes: '20',
        },
      ],
    });
    await expect(reader.read(source)).rejects.toMatchObject({
      code: 'UNSUPPORTED_SOURCE',
    });
    expect(objects.getObject).not.toHaveBeenCalled();
  });

  it('enforces streaming size limits when object length is missing or incorrect', async () => {
    objects.getObject.mockResolvedValue({
      contentLength: 20,
      body: body(Buffer.alloc(1025)),
    });
    await expect(reader.read(source)).rejects.toMatchObject({
      code: 'UNSUPPORTED_SOURCE',
    });
  });

  it('rejects invalid UTF-8 and cancelled reads', async () => {
    objects.getObject.mockResolvedValue({ body: body(new Uint8Array([0xff])) });
    await expect(reader.read(source)).rejects.toThrow();
    await expect(reader.read(source, AbortSignal.abort())).rejects.toThrow();
  });
});
