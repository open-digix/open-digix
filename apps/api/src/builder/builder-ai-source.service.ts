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

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { StoredFileService } from '../storage/stored-file.service';
import { StorageObjectService } from '../storage/storage-object.service';
import {
  BuilderAiSourceRepository,
  type BuilderAiSourceRecord,
} from './builder-ai-source.repository';

export interface BuilderAiActor {
  readonly tenantId: string;
  readonly membershipId: string;
}

export interface BuilderAiUploadedFile {
  readonly originalname: string;
  readonly mimetype: string;
  readonly buffer: Buffer;
}

export interface BuilderAiSourceResponse {
  readonly sourceId: string;
  readonly fileId: string;
  readonly originalName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly checksumSha256: string;
  readonly scanStatus: BuilderAiSourceRecord['scanStatus'];
  readonly status: BuilderAiSourceRecord['status'];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BuilderAiEvidence {
  readonly sourceId: string;
  readonly sourceVersion: number;
  readonly chunkRef: string;
  readonly title: string;
  readonly content: string;
}

@Injectable()
export class BuilderAiSourceService {
  constructor(
    private readonly authorization: AppAuthorizationService,
    private readonly repository: BuilderAiSourceRepository,
    private readonly storedFiles: StoredFileService,
    private readonly objects: StorageObjectService,
  ) {}

  async list(
    actor: BuilderAiActor,
    applicationId: string,
  ): Promise<BuilderAiSourceResponse[]> {
    await this.requireEditor(actor, applicationId);
    return (await this.repository.list(actor.tenantId, applicationId)).map(
      toResponse,
    );
  }

  async uploadFile(
    actor: BuilderAiActor,
    applicationId: string,
    file: BuilderAiUploadedFile,
  ): Promise<BuilderAiSourceResponse> {
    await this.requireEditor(actor, applicationId);
    const stored = await this.storedFiles.uploadPending({
      tenantId: actor.tenantId,
      applicationId,
      originalName: file.originalname,
      contentType: file.mimetype,
      body: file.buffer,
      createdByMembershipId: actor.membershipId,
    });
    const source = await this.repository.add(
      actor.tenantId,
      applicationId,
      stored.id,
      actor.membershipId,
    );
    if (!source) {
      throw new BadRequestException({
        error: {
          code: 'BUILDER_AI_FILE_SCOPE_INVALID',
          message: 'Tệp không thuộc ứng dụng hiện tại.',
        },
      });
    }
    return toResponse(source);
  }

  async addFile(
    actor: BuilderAiActor,
    applicationId: string,
    fileId: string,
  ): Promise<BuilderAiSourceResponse> {
    await this.requireEditor(actor, applicationId);
    const source = await this.repository.add(
      actor.tenantId,
      applicationId,
      fileId,
      actor.membershipId,
    );
    if (!source) {
      throw new NotFoundException({
        error: {
          code: 'BUILDER_AI_FILE_NOT_FOUND',
          message: 'Không tìm thấy tệp thuộc ứng dụng.',
        },
      });
    }
    return toResponse(source);
  }

  async revoke(
    actor: BuilderAiActor,
    applicationId: string,
    sourceId: string,
  ): Promise<{ sourceId: string; status: 'revoked' }> {
    await this.requireEditor(actor, applicationId);
    const changed = await this.repository.revoke(
      actor.tenantId,
      applicationId,
      sourceId,
    );
    if (!changed) {
      throw new NotFoundException({
        error: {
          code: 'BUILDER_AI_SOURCE_NOT_FOUND',
          message: 'Không tìm thấy nguồn AI Builder.',
        },
      });
    }
    return { sourceId, status: 'revoked' };
  }

  async readEvidence(
    tenantId: string,
    applicationId: string,
  ): Promise<BuilderAiEvidence[]> {
    const sources = await this.repository.listReadable(tenantId, applicationId);
    const evidence: BuilderAiEvidence[] = [];
    for (const source of sources.slice(0, 8)) {
      if (source.sizeBytes > 262144) continue;
      const object = await this.objects.getObject(source.storageKey);
      const bytes = await readObjectBytes(
        object.body.transformToWebStream() as ReadableStream<Uint8Array>,
        262144,
      );
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      evidence.push({
        sourceId: source.id,
        sourceVersion: 1,
        chunkRef: `${source.id}:1`,
        title: source.originalName,
        content,
      });
    }
    return evidence;
  }

  private requireEditor(actor: BuilderAiActor, applicationId: string) {
    return this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId,
        membershipId: actor.membershipId,
      },
      'app.draft.write',
    );
  }
}

function toResponse(source: BuilderAiSourceRecord): BuilderAiSourceResponse {
  return {
    sourceId: source.id,
    fileId: source.fileId,
    originalName: source.originalName,
    contentType: source.contentType,
    sizeBytes: source.sizeBytes,
    checksumSha256: source.checksumSha256,
    scanStatus: source.scanStatus,
    status: source.status,
    createdAt: source.createdAt.toISOString(),
    updatedAt: source.updatedAt.toISOString(),
  };
}

async function readObjectBytes(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = body.getReader();
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > maxBytes) {
        throw new BadRequestException({
          error: {
            code: 'BUILDER_AI_FILE_TOO_LARGE',
            message: 'Tệp nguồn AI Builder vượt quá giới hạn.',
          },
        });
      }
      chunks.push(next.value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}
