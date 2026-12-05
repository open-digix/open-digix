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

import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import type { StorageConfig } from './storage.config';
import { STORAGE_CONFIG } from './storage.constants';
import { FILE_SCANNER } from './storage.constants';
import type { FileScanner } from './clamav-scanner';
import { createStorageObjectKey } from './storage-object-key';
import { StorageObjectService } from './storage-object.service';
import {
  StoredFileRepository,
  type StoredFileMetadata,
} from './stored-file.repository';

export interface UploadPendingFileInput {
  tenantId: string;
  applicationId?: string;
  recordId?: string;
  originalName: string;
  contentType: string;
  body: Uint8Array;
  createdByMembershipId: string;
}

@Injectable()
export class StoredFileService {
  constructor(
    private readonly objectStorage: StorageObjectService,
    private readonly repository: StoredFileRepository,
    private readonly authorization: AppAuthorizationService,
    @Inject(STORAGE_CONFIG) private readonly config: StorageConfig,
    @Inject(FILE_SCANNER) private readonly scanner?: FileScanner,
  ) {}

  async uploadPending(
    input: UploadPendingFileInput,
  ): Promise<StoredFileMetadata> {
    const contentType = input.contentType.trim().toLowerCase();

    if (input.applicationId && input.recordId) {
      throw new BadRequestException({
        error: {
          code: 'FILE_SCOPE_CONFLICT',
          message: 'A file cannot target both an application and a record.',
        },
      });
    }

    if (input.body.byteLength === 0) {
      throw new BadRequestException({
        error: { code: 'EMPTY_FILE', message: 'File must not be empty.' },
      });
    }

    if (input.body.byteLength > this.config.upload.maxBytes) {
      throw new PayloadTooLargeException({
        error: {
          code: 'FILE_TOO_LARGE',
          message: `File must not exceed ${this.config.upload.maxBytes} bytes.`,
        },
      });
    }

    if (!this.config.upload.allowedContentTypes.includes(contentType)) {
      throw new UnsupportedMediaTypeException({
        error: {
          code: 'UNSUPPORTED_FILE_TYPE',
          message: 'File content type is not allowed.',
        },
      });
    }

    if (input.recordId) {
      const applicationId = await this.repository.findOwnedRecordApplication(
        input.tenantId,
        input.recordId,
        input.createdByMembershipId,
      );
      if (!applicationId) {
        throw new NotFoundException({
          error: { code: 'RECORD_NOT_FOUND', message: 'Record not found.' },
        });
      }
      try {
        await this.authorization.requireAppAccess({
          tenantId: input.tenantId,
          applicationId,
          membershipId: input.createdByMembershipId,
        });
      } catch (error) {
        if (
          error instanceof ForbiddenException ||
          error instanceof NotFoundException
        ) {
          throw new NotFoundException({
            error: { code: 'RECORD_NOT_FOUND', message: 'Record not found.' },
          });
        }
        throw error;
      }
    }

    if (input.applicationId && !input.recordId) {
      try {
        await this.authorization.requireAppAccess({
          tenantId: input.tenantId,
          applicationId: input.applicationId,
          membershipId: input.createdByMembershipId,
        });
      } catch (error) {
        if (
          error instanceof ForbiddenException ||
          error instanceof NotFoundException
        ) {
          throw new NotFoundException({
            error: {
              code: 'APPLICATION_NOT_FOUND',
              message: 'Application not found.',
            },
          });
        }
        throw error;
      }
    }

    const storageKey = createStorageObjectKey(input.tenantId);
    const checksumSha256 = createHash('sha256')
      .update(input.body)
      .digest('hex');

    await this.objectStorage.putObject({
      key: storageKey,
      body: input.body,
      contentType,
    });

    let metadata: StoredFileMetadata;
    try {
      metadata = await this.repository.createPending({
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        recordId: input.recordId,
        storageKey,
        originalName: input.originalName,
        contentType,
        sizeBytes: input.body.byteLength,
        checksumSha256,
        createdByMembershipId: input.createdByMembershipId,
      });
    } catch (databaseError) {
      try {
        await this.objectStorage.deleteObject(storageKey);
      } catch (cleanupError) {
        throw new AggregateError(
          [databaseError, cleanupError],
          'Failed to persist file metadata and roll back the uploaded object',
        );
      }

      throw databaseError;
    }
    // Once persisted, never delete the object without removing its metadata.
    // A failed scan or status update leaves it inaccessible (pending/failed).
    if (!this.scanner) return metadata;
    let status: 'clean' | 'rejected' | 'failed';
    try {
      status = await this.scanner.scan(input.body);
    } catch {
      status = 'failed';
    }
    await this.repository.setScanStatus(input.tenantId, metadata.id, status);
    return { ...metadata, scanStatus: status };
  }

  async listApplicationFiles(
    tenantId: string,
    applicationId: string,
  ): Promise<StoredFileMetadata[]> {
    return this.repository.listApplicationFiles(tenantId, applicationId);
  }
}
