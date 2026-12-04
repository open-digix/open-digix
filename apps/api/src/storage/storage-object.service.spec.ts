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
  DeleteObjectCommand,
  type DeleteObjectCommandOutput,
  GetObjectCommand,
  type GetObjectCommandOutput,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import {
  StorageObjectService,
  type StorageObjectBody,
} from './storage-object.service';
import type { StorageConfig } from './storage.config';

describe('StorageObjectService', () => {
  type PutObjectResponse = { ETag?: string; VersionId?: string };
  type SendPutObject = (
    command: PutObjectCommand,
  ) => Promise<PutObjectResponse>;

  const config = {
    bucket: 'digix-files',
    client: {},
  } as StorageConfig;
  let send: jest.MockedFunction<SendPutObject>;
  let client: { send: SendPutObject };
  let service: StorageObjectService;

  beforeEach(() => {
    send = jest.fn((command: PutObjectCommand): Promise<PutObjectResponse> => {
      void command;
      return Promise.resolve({});
    });
    client = { send };
    service = new StorageObjectService(client as unknown as S3Client, config);
  });

  it('puts an object in the configured bucket', async () => {
    const body = new TextEncoder().encode('hello storage');
    send.mockResolvedValueOnce({
      ETag: '"etag-value"',
      VersionId: 'version-1',
    });

    await expect(
      service.putObject({
        key: 'tenants/tenant-1/files/file-1',
        body,
        contentType: 'text/plain',
      }),
    ).resolves.toEqual({
      key: 'tenants/tenant-1/files/file-1',
      etag: '"etag-value"',
      versionId: 'version-1',
    });

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
    expect(send.mock.calls[0][0].input).toEqual({
      Bucket: 'digix-files',
      Key: 'tenants/tenant-1/files/file-1',
      Body: body,
      ContentLength: body.byteLength,
      ContentType: 'text/plain',
    });
  });

  it('returns only the key when the storage omits optional metadata', async () => {
    send.mockResolvedValueOnce({});

    await expect(
      service.putObject({
        key: 'empty-file',
        body: new Uint8Array(),
        contentType: 'application/octet-stream',
      }),
    ).resolves.toEqual({
      key: 'empty-file',
      etag: undefined,
      versionId: undefined,
    });
  });

  it('does not hide storage upload failures', async () => {
    const uploadFailure = new Error('upload failed');
    send.mockRejectedValueOnce(uploadFailure);

    await expect(
      service.putObject({
        key: 'file-1',
        body: new Uint8Array([1]),
        contentType: 'application/octet-stream',
      }),
    ).rejects.toBe(uploadFailure);
  });
});

describe('StorageObjectService.getObject', () => {
  type SendGetObject = (
    command: GetObjectCommand,
  ) => Promise<GetObjectCommandOutput>;

  const config = {
    bucket: 'digix-files',
    client: {},
  } as StorageConfig;
  let send: jest.MockedFunction<SendGetObject>;
  let service: StorageObjectService;

  beforeEach(() => {
    send = jest.fn(
      (command: GetObjectCommand): Promise<GetObjectCommandOutput> => {
        void command;
        return Promise.resolve({ $metadata: {} });
      },
    );
    service = new StorageObjectService({ send } as unknown as S3Client, config);
  });

  it('gets an object stream and metadata from the configured bucket', async () => {
    const body = {} as StorageObjectBody;
    const lastModified = new Date('2026-11-13T00:00:00.000Z');
    send.mockResolvedValueOnce({
      $metadata: {},
      Body: body,
      ContentLength: 13,
      ContentType: 'text/plain',
      ETag: '"etag-value"',
      LastModified: lastModified,
      VersionId: 'version-1',
    });

    await expect(
      service.getObject('tenants/tenant-1/files/file-1'),
    ).resolves.toEqual({
      key: 'tenants/tenant-1/files/file-1',
      body,
      contentLength: 13,
      contentType: 'text/plain',
      etag: '"etag-value"',
      lastModified,
      versionId: 'version-1',
    });

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetObjectCommand);
    expect(send.mock.calls[0][0].input).toEqual({
      Bucket: 'digix-files',
      Key: 'tenants/tenant-1/files/file-1',
    });
  });

  it('rejects an incomplete storage response without a body', async () => {
    send.mockResolvedValueOnce({ $metadata: {} });

    await expect(service.getObject('file-1')).rejects.toThrow(
      'Object storage returned a response without a body',
    );
  });

  it('passes cancellation to S3 for a bounded AI source read', async () => {
    send.mockResolvedValueOnce({
      $metadata: {},
      Body: {} as StorageObjectBody,
    });
    const controller = new AbortController();
    await service.getObject('file-1', controller.signal);
    expect(send).toHaveBeenCalledWith(expect.any(GetObjectCommand), {
      abortSignal: controller.signal,
    });
  });

  it('does not hide storage download failures', async () => {
    const downloadFailure = new Error('download failed');
    send.mockRejectedValueOnce(downloadFailure);

    await expect(service.getObject('file-1')).rejects.toBe(downloadFailure);
  });
});

describe('StorageObjectService.deleteObject', () => {
  type SendDeleteObject = (
    command: DeleteObjectCommand,
  ) => Promise<DeleteObjectCommandOutput>;

  const config = {
    bucket: 'digix-files',
    client: {},
  } as StorageConfig;
  let send: jest.MockedFunction<SendDeleteObject>;
  let service: StorageObjectService;

  beforeEach(() => {
    send = jest.fn(
      (command: DeleteObjectCommand): Promise<DeleteObjectCommandOutput> => {
        void command;
        return Promise.resolve({ $metadata: {} });
      },
    );
    service = new StorageObjectService({ send } as unknown as S3Client, config);
  });

  it('deletes an object from the configured bucket', async () => {
    await expect(
      service.deleteObject('tenants/tenant-1/files/file-1'),
    ).resolves.toBeUndefined();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
    expect(send.mock.calls[0][0].input).toEqual({
      Bucket: 'digix-files',
      Key: 'tenants/tenant-1/files/file-1',
    });
  });

  it('does not hide storage deletion failures', async () => {
    const deletionFailure = new Error('delete failed');
    send.mockRejectedValueOnce(deletionFailure);

    await expect(service.deleteObject('file-1')).rejects.toBe(deletionFailure);
  });
});
