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
  CreateBucketCommand,
  HeadBucketCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { StorageBucketInitializer } from './storage-bucket.initializer';
import type { StorageConfig } from './storage.config';

describe('StorageBucketInitializer', () => {
  const config = {
    bucket: 'digix-files',
    client: {},
  } as StorageConfig;
  let client: {
    send: jest.Mock<
      Promise<unknown>,
      [HeadBucketCommand | CreateBucketCommand]
    >;
  };
  let initializer: StorageBucketInitializer;

  beforeEach(() => {
    client = {
      send: jest.fn<
        Promise<unknown>,
        [HeadBucketCommand | CreateBucketCommand]
      >(),
    };
    initializer = new StorageBucketInitializer(
      client as unknown as S3Client,
      config,
    );
  });

  it('keeps an existing bucket unchanged', async () => {
    client.send.mockResolvedValueOnce({});

    await initializer.onApplicationBootstrap();

    expect(client.send).toHaveBeenCalledTimes(1);
    expect(client.send.mock.calls[0][0]).toBeInstanceOf(HeadBucketCommand);
    expect(client.send.mock.calls[0][0].input).toEqual({
      Bucket: 'digix-files',
    });
  });

  it.each([
    Object.assign(new Error('missing'), {
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    }),
    Object.assign(new Error('missing'), { name: 'NoSuchBucket' }),
  ])('creates the bucket when it is missing', async (missingError) => {
    client.send.mockRejectedValueOnce(missingError).mockResolvedValueOnce({});

    await initializer.onApplicationBootstrap();

    expect(client.send).toHaveBeenCalledTimes(2);
    expect(client.send.mock.calls[1][0]).toBeInstanceOf(CreateBucketCommand);
    expect(client.send.mock.calls[1][0].input).toEqual({
      Bucket: 'digix-files',
    });
  });

  it('does not hide access or connectivity failures', async () => {
    const accessDenied = Object.assign(new Error('denied'), {
      name: 'AccessDenied',
      $metadata: { httpStatusCode: 403 },
    });
    client.send.mockRejectedValueOnce(accessDenied);

    await expect(initializer.onApplicationBootstrap()).rejects.toBe(
      accessDenied,
    );
    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it('tolerates another instance creating the same owned bucket first', async () => {
    const alreadyOwned = Object.assign(new Error('already owned'), {
      name: 'BucketAlreadyOwnedByYou',
    });
    client.send
      .mockRejectedValueOnce(
        Object.assign(new Error('missing'), {
          name: 'NotFound',
          $metadata: { httpStatusCode: 404 },
        }),
      )
      .mockRejectedValueOnce(alreadyOwned);

    await expect(initializer.onApplicationBootstrap()).resolves.toBeUndefined();
  });

  it('does not hide bucket creation failures', async () => {
    const createFailure = new Error('create failed');
    client.send
      .mockRejectedValueOnce(
        Object.assign(new Error('missing'), {
          name: 'NotFound',
          $metadata: { httpStatusCode: 404 },
        }),
      )
      .mockRejectedValueOnce(createFailure);

    await expect(initializer.onApplicationBootstrap()).rejects.toBe(
      createFailure,
    );
  });
});
