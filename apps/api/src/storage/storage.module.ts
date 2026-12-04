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

import { Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { S3Client } from '@aws-sdk/client-s3';
import { StorageBucketInitializer } from './storage-bucket.initializer';
import { loadStorageConfig, type StorageConfig } from './storage.config';
import { S3_CLIENT, STORAGE_CONFIG } from './storage.constants';
import { StorageObjectService } from './storage-object.service';
import { StoredFileController } from './stored-file.controller';
import { StoredFileRepository } from './stored-file.repository';
import { StoredFileService } from './stored-file.service';
import { StoredFileUploadInterceptor } from './stored-file-upload.interceptor';
import { ClamavScanner } from './clamav-scanner';
import { loadScannerConfig } from './scanner.config';
import { FILE_SCANNER, SCANNER_CONFIG } from './storage.constants';
import { FileAccess } from './file-access.service';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [IdentityModule],
  controllers: [StoredFileController],
  providers: [
    { provide: SCANNER_CONFIG, useFactory: loadScannerConfig },
    { provide: FILE_SCANNER, useClass: ClamavScanner },
    FileAccess,
    {
      provide: STORAGE_CONFIG,
      useFactory: loadStorageConfig,
    },
    {
      provide: S3_CLIENT,
      inject: [STORAGE_CONFIG],
      useFactory: (config: StorageConfig) => new S3Client(config.client),
    },
    StorageBucketInitializer,
    StorageObjectService,
    StoredFileRepository,
    StoredFileService,
    StoredFileUploadInterceptor,
  ],
  exports: [
    S3_CLIENT,
    STORAGE_CONFIG,
    StorageObjectService,
    StoredFileRepository,
    StoredFileService,
    FileAccess,
  ],
})
export class StorageModule implements OnApplicationShutdown {
  constructor(@Inject(S3_CLIENT) private readonly client: S3Client) {}

  onApplicationShutdown(): void {
    this.client.destroy();
  }
}
