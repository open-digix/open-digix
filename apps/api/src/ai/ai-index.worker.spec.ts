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

import { AiIndexWorker } from './ai-index.worker';
import { AiIndexRepository, type IndexJob } from './ai-index.repository';
import { loadAiConfig } from './ai.config';
import { textHash } from './chunk-text';
import { AiUnavailableError, DenySharedSourceResolver } from './ai.types';

describe('AI index worker', () => {
  const config = loadAiConfig({
    AI_ENABLED: 'true',
    AI_PROVIDER: 'gemini',
    AI_PROVIDER_APPROVED: 'true',
    AI_API_KEY: 'synthetic-key',
    AI_EMBEDDING_MODEL: 'test@1',
    AI_INFERENCE_MODEL: 'test@1',
    AI_EMBEDDING_DIMENSIONS: '2',
  });
  const text = 'Chính sách đã được quản trị chọn.';
  const job = {
    id: 'job',
    kind: 'index',
    attempts: 1,
    content_hash: textHash(text),
  } as IndexJob;
  const repo = {
    claim: jest.fn(),
    loadSource: jest.fn(),
    renew: jest.fn(),
    complete: jest.fn(),
    finishWithoutIndex: jest.fn(),
    deleteRevoked: jest.fn(),
  };
  const reader = { read: jest.fn() };
  const embedding = {
    model: { id: 'test@1', dimensions: 2 },
    embed: jest.fn(),
  };
  let worker: AiIndexWorker;

  beforeEach(() => {
    jest.resetAllMocks();
    repo.claim.mockResolvedValue(job);
    repo.loadSource.mockResolvedValue({ id: 'source' });
    repo.renew.mockResolvedValue(true);
    repo.complete.mockResolvedValue(true);
    reader.read.mockResolvedValue(text);
    embedding.embed.mockResolvedValue([[1, 0]]);
    worker = new AiIndexWorker(
      repo as unknown as AiIndexRepository,
      reader,
      embedding,
      config,
    );
  });

  it('indexes a selected source in bounded batches', async () => {
    expect(await worker.runOnce()).toBe(true);
    expect(repo.complete).toHaveBeenCalledWith(job, expect.any(Array), [
      [1, 0],
    ]);
  });

  it('drops a source revoked before the next batch', async () => {
    repo.loadSource
      .mockResolvedValueOnce({ id: 'source' })
      .mockResolvedValueOnce(null);
    await worker.runOnce();
    expect(embedding.embed).not.toHaveBeenCalled();
    expect(repo.complete).not.toHaveBeenCalled();
    expect(repo.finishWithoutIndex).toHaveBeenCalledWith(
      job,
      'cancelled',
      'STALE_SOURCE',
    );
  });

  it('does not commit a changed source or a stolen lease', async () => {
    repo.complete.mockResolvedValue(false);
    await worker.runOnce();
    expect(repo.finishWithoutIndex).toHaveBeenCalledWith(
      job,
      'cancelled',
      'STALE_SOURCE',
    );
  });

  it('never persists arbitrary error payloads', async () => {
    embedding.embed.mockRejectedValue(new Error('secret upstream response'));
    await worker.runOnce();
    expect(repo.finishWithoutIndex).toHaveBeenCalledWith(
      job,
      'queued',
      'INDEX_FAILED',
    );
  });

  it('uses bounded retries', async () => {
    repo.claim.mockResolvedValue({ ...job, attempts: config.maxAttempts });
    reader.read.mockRejectedValue(new AiUnavailableError('SOURCE_UNAVAILABLE'));
    await worker.runOnce();
    expect(repo.finishWithoutIndex).toHaveBeenCalledWith(
      expect.any(Object),
      'failed',
      'SOURCE_UNAVAILABLE',
    );
  });

  it('deletes revoked chunks without consulting embedding', async () => {
    repo.claim.mockResolvedValue({ ...job, kind: 'delete' });
    await worker.runOnce();
    expect(repo.deleteRevoked).toHaveBeenCalled();
    expect(embedding.embed).not.toHaveBeenCalled();
  });

  it('aborts in-flight adapter work and releases the job on shutdown', async () => {
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    embedding.embed.mockImplementation(
      (_texts: string[], signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => reject(new Error('cancelled')),
            { once: true },
          );
          started();
        }),
    );
    const run = worker.runOnce();
    await ready;
    await worker.stop();
    await run;
    expect(repo.complete).not.toHaveBeenCalled();
    expect(repo.finishWithoutIndex).toHaveBeenCalledWith(
      job,
      'queued',
      'WORKER_STOPPED',
    );
    expect(await worker.runOnce()).toBe(false);
  });

  it('denies shared sources until B13c implements live policy', async () => {
    const resolver = new DenySharedSourceResolver();
    const scope = {
      tenantId: 'tenant',
      applicationId: 'app',
      applicationVersionId: 'version',
      membershipId: 'membership',
    };
    const references = [
      {
        sourceId: 'source-1',
        version: 1,
        authRevision: 1,
        ownerApplicationId: 'owner',
        policyStamp: 'stamp-1',
      },
      {
        sourceId: 'source-2',
        version: 1,
        authRevision: 1,
        ownerApplicationId: 'owner',
        policyStamp: 'stamp-2',
      },
    ];
    expect(
      await resolver.resolve(
        scope,
        references.map((ref) => ref.sourceId),
      ),
    ).toEqual([]);
    expect(await resolver.recheck(scope, references)).toEqual([]);
  });
});
