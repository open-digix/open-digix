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

import { setTimeout as delay } from 'node:timers/promises';
import { AiIndexRepository } from './ai-index.repository';
import { KnowledgeSourceReader } from './knowledge-source.reader';
import { AiUnavailableError, type EmbeddingAdapter } from './ai.types';
import { chunkText, textHash } from './chunk-text';
import type { AiConfig } from './ai.config';
import {
  isAiEgressDenied,
  type AiEgressPolicyService,
} from './ai-egress-policy.service';

export function indexPipeline(config: AiConfig): string {
  return `unicode-nfc-v1:${config.chunkCharacters}:${config.overlapCharacters}:${config.maxChunks}:${config.indexRevision}`;
}

export class AiIndexWorker {
  private readonly abort = new AbortController();
  private loop?: Promise<void>;
  private running = false;
  private current?: Promise<void>;
  private lastCleanupCheck = 0;

  constructor(
    private readonly repository: AiIndexRepository,
    private readonly reader: Pick<KnowledgeSourceReader, 'read'>,
    private readonly embedding: EmbeddingAdapter,
    private readonly config: AiConfig,
    private readonly egressPolicy?: AiEgressPolicyService,
  ) {}

  /** A single bounded iteration, also useful for tests/one-shot operation.
   * Delete jobs remain runnable when model inference is disabled.
   */
  async runOnce(): Promise<boolean> {
    if (this.abort.signal.aborted || this.running) return false;
    this.running = true;
    let finished!: () => void;
    this.current = new Promise<void>((resolve) => {
      finished = resolve;
    });
    try {
      const job = await this.repository.claim(
        this.config,
        indexPipeline(this.config),
      );
      if (!job) return false;
      try {
        if (job.kind === 'delete') {
          await this.repository.deleteRevoked(job);
          return true;
        }
        if (!this.config.enabled) {
          await this.repository.finishWithoutIndex(
            job,
            'queued',
            'AI_DISABLED',
          );
          return true;
        }
        const source = await this.repository.loadSource(job);
        if (!source) {
          await this.repository.finishWithoutIndex(
            job,
            'cancelled',
            'STALE_SOURCE',
          );
          return true;
        }
        const text = await this.reader.read(source, this.abort.signal);
        if (
          Buffer.byteLength(text) > this.config.maxSourceBytes ||
          textHash(text) !== job.content_hash
        ) {
          throw new AiUnavailableError('SOURCE_UNAVAILABLE');
        }
        await this.egressPolicy?.requireAllowed(job.tenant_id, [source.kind]);
        const chunks = chunkText(
          text,
          this.config.chunkCharacters,
          this.config.overlapCharacters,
          this.config.maxChunks,
        );
        if (!chunks.length) throw new AiUnavailableError('UNSUPPORTED_SOURCE');
        const vectors: number[][] = [];
        for (let i = 0; i < chunks.length; i += this.config.batchSize) {
          this.abort.signal.throwIfAborted();
          if (
            !(await this.repository.renew(job, this.config.leaseSeconds)) ||
            !(await this.repository.loadSource(job))
          ) {
            await this.repository.finishWithoutIndex(
              job,
              'cancelled',
              'STALE_SOURCE',
            );
            return true;
          }
          const batch = chunks.slice(i, i + this.config.batchSize);
          vectors.push(
            ...(await this.embedding.embed(
              batch.map((c) => c.text),
              this.abort.signal,
            )),
          );
        }
        this.abort.signal.throwIfAborted();
        if (!(await this.repository.complete(job, chunks, vectors)))
          await this.repository.finishWithoutIndex(
            job,
            'cancelled',
            'STALE_SOURCE',
          );
      } catch (error) {
        const egressDenied = isAiEgressDenied(error);
        const code = egressDenied
          ? 'AI_EGRESS_DENIED'
          : this.abort.signal.aborted
            ? 'WORKER_STOPPED'
            : error instanceof AiUnavailableError
              ? error.code
              : 'INDEX_FAILED';
        await this.repository.finishWithoutIndex(
          job,
          egressDenied
            ? 'queued'
            : job.attempts >= this.config.maxAttempts
              ? 'failed'
              : 'queued',
          code,
        );
      }
      return true;
    } finally {
      this.running = false;
      finished();
    }
  }

  start(): Promise<void> {
    this.loop ??= this.runLoop();
    return this.loop;
  }

  private async runLoop(): Promise<void> {
    while (!this.abort.signal.aborted) {
      try {
        if (Date.now() - this.lastCleanupCheck > 60000) {
          this.lastCleanupCheck = Date.now();
          if (await this.repository.overdueDeletionCount())
            console.error('AI_INDEX_CLEANUP_OVERDUE');
        }
        await this.runOnce();
      } catch {
        // Only metadata is observable; never print DB or model error payloads.
        console.error('AI_WORKER_ITERATION_FAILED');
      }
      try {
        await delay(this.config.pollMs, undefined, {
          signal: this.abort.signal,
        });
      } catch {
        break;
      }
    }
  }

  async stop(): Promise<void> {
    this.abort.abort();
    await this.current;
    await this.loop;
  }
}
