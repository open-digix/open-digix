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

import { Pool } from 'pg';
import { canonicalizeBuilderJson } from '../builder/builder-checksum';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { StorageObjectService } from '../storage/storage-object.service';
import { AiUnavailableError } from './ai.types';

export interface IndexSource {
  id: string;
  tenant_id: string;
  application_id: string;
  application_version_id: string;
  selected_by_membership_id: string;
  kind: 'file' | 'published_config';
  stored_file_id: string | null;
  version: number;
  content_hash: string;
  auth_revision: number;
}

/** No URL fetcher, filesystem reader or automatic discovery of business data. */
export class KnowledgeSourceReader {
  constructor(
    private readonly pool: Pool,
    private readonly authorization: AppAuthorizationService,
    private readonly objects: StorageObjectService,
    private readonly maxBytes: number,
    private readonly timeoutMs = 30000,
  ) {}

  async read(source: IndexSource, signal?: AbortSignal): Promise<string> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    signal?.throwIfAborted();
    await this.authorization.requirePermission(
      {
        tenantId: source.tenant_id,
        applicationId: source.application_id,
        membershipId: source.selected_by_membership_id,
      },
      'ai.sources.manage',
    );
    if (source.kind === 'published_config') {
      const result = await this.pool.query<{ definition: unknown }>(
        `SELECT v.definition FROM application_versions v
         JOIN knowledge_sources s ON s.tenant_id = v.tenant_id
           AND s.application_id = v.application_id
           AND s.application_version_id = v.id
         WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3
           AND s.auth_revision = $4 AND s.status <> 'revoked'
           AND v.status = 'published' AND v.version = s.version`,
        [
          source.tenant_id,
          source.application_id,
          source.id,
          source.auth_revision,
        ],
      );
      if (!result.rows[0]) throw new AiUnavailableError('SOURCE_UNAVAILABLE');
      const text = canonicalizeBuilderJson(result.rows[0].definition);
      if (Buffer.byteLength(text) > this.maxBytes)
        throw new AiUnavailableError('UNSUPPORTED_SOURCE');
      return text;
    }
    const result = await this.pool.query<{
      storage_key: string;
      content_type: string;
      size_bytes: string;
    }>(
      `SELECT f.storage_key, f.content_type, f.size_bytes::text
       FROM knowledge_sources s
       JOIN stored_files f ON f.tenant_id = s.tenant_id AND f.id = s.stored_file_id
       LEFT JOIN business_records r ON r.tenant_id = f.tenant_id AND r.id = f.record_id
       WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3
         AND s.auth_revision = $4 AND s.status <> 'revoked'
         AND f.scan_status = 'clean'
         AND (
           (f.application_id = s.application_id AND f.record_id IS NULL)
           OR (
             r.application_id = s.application_id
             AND r.application_version_id = s.application_version_id
             AND r.requester_membership_id = s.selected_by_membership_id
           )
         )`,
      [
        source.tenant_id,
        source.application_id,
        source.id,
        source.auth_revision,
      ],
    );
    const file = result.rows[0];
    if (!file) throw new AiUnavailableError('SOURCE_UNAVAILABLE');
    // Deliberately narrow first parser. Do not silently treat PDF/DOCX as text.
    if (
      file.content_type !== 'text/plain' ||
      Number(file.size_bytes) > this.maxBytes
    )
      throw new AiUnavailableError('UNSUPPORTED_SOURCE');
    const object = await this.objects.getObject(file.storage_key, signal);
    const buffers: Uint8Array[] = [];
    let size = 0;
    const stream =
      object.body.transformToWebStream() as ReadableStream<Uint8Array>;
    const reader = stream.getReader();
    const onAbort = () => {
      void reader.cancel();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    try {
      if ((object.contentLength ?? 0) > this.maxBytes)
        throw new AiUnavailableError('UNSUPPORTED_SOURCE');
      for (;;) {
        const next = await reader.read();
        signal?.throwIfAborted();
        if (next.done) break;
        const chunk = next.value;
        size += chunk.byteLength;
        if (size > this.maxBytes)
          throw new AiUnavailableError('UNSUPPORTED_SOURCE');
        buffers.push(chunk);
      }
      return new TextDecoder('utf-8', { fatal: true }).decode(
        Buffer.concat(buffers),
      );
    } finally {
      signal?.removeEventListener('abort', onAbort);
      await reader.cancel();
    }
  }
}
