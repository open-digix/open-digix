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

import { readFileSync } from 'node:fs';

export const AI_CONFIG = Symbol('AI_CONFIG');

export interface AiConfig {
  enabled: boolean;
  provider: 'gemini' | 'cloudflare' | 'none';
  apiKey: string;
  embeddingUrl: string;
  inferenceUrl: string;
  embeddingModel: string;
  inferenceModel: string;
  dimensions: number;
  timeoutMs: number;
  /** Maximum completion size for Builder AI's complete draft proposal. */
  suggestionMaxTokens: number;
  /** Builder AI may need longer for a complete multi-page draft response. */
  suggestionTimeoutMs: number;
  maxSourceBytes: number;
  chunkCharacters: number;
  overlapCharacters: number;
  batchSize: number;
  leaseSeconds: number;
  maxAttempts: number;
  pollMs: number;
  indexRevision: string;
  maxChunks: number;
  /** AI write is a separate, opt-in gate; off by default (Decision 10). */
  writeEnabled: boolean;
  /** Proposal lifetime in minutes (Decision 6: 15). */
  writeProposalTtlMinutes: number;
  /** Daily executed-proposal quota per tenant (Decision 5: 50). */
  writeDailyQuotaTenant: number;
  /** Daily executed-proposal quota per member (Decision 5: 10). */
  writeDailyQuotaUser: number;
  /** Undo window for create/update in minutes (Decision 6: 15). */
  writeUndoMinutes: number;
  /** Restore window for soft-deleted records in days (Decision 6: 30). */
  writeRestoreDays: number;
}

function integer(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = env[name] ?? String(fallback);
  if (!/^\d+$/.test(value)) throw new Error(`Invalid ${name}`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max)
    throw new Error(`Invalid ${name}`);
  return number;
}

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  if (env.AI_ENABLED && !['true', 'false'].includes(env.AI_ENABLED))
    throw new Error('Invalid AI_ENABLED');
  const enabled = env.AI_ENABLED === 'true';
  const provider = env.AI_PROVIDER ?? 'none';
  if (!['none', 'gemini', 'cloudflare'].includes(provider))
    throw new Error('Invalid AI_PROVIDER');
  // Fail closed even for empty legacy values: they must not be mistaken for
  // provider approval or a supported override of the fixed endpoints.
  if (
    env.AI_MODEL_APPROVED !== undefined ||
    env.AI_EMBEDDING_URL !== undefined ||
    env.AI_INFERENCE_URL !== undefined
  )
    throw new Error('Legacy AI configuration is not supported');
  if (env.AI_API_KEY_FILE && env.AI_API_KEY)
    throw new Error('Set only one of AI_API_KEY and AI_API_KEY_FILE');
  let apiKey = env.AI_API_KEY ?? '';
  if (env.AI_API_KEY_FILE) {
    try {
      // Docker secret files typically end with a single newline.
      apiKey = readFileSync(env.AI_API_KEY_FILE, 'utf8').replace(/\r?\n$/, '');
    } catch {
      throw new Error('Cannot read AI_API_KEY_FILE');
    }
  }
  if (apiKey && (!/^[\x21-\x7e]+$/.test(apiKey) || apiKey.length > 4096))
    throw new Error('Invalid AI_API_KEY');
  const accountId = env.AI_CLOUDFLARE_ACCOUNT_ID ?? '';
  if (provider === 'cloudflare' && !/^[a-fA-F0-9]{32}$/.test(accountId))
    throw new Error('Invalid AI_CLOUDFLARE_ACCOUNT_ID');
  if (
    enabled &&
    (provider === 'none' ||
      env.AI_PROVIDER_APPROVED !== 'true' ||
      !apiKey ||
      !env.AI_EMBEDDING_MODEL ||
      !env.AI_INFERENCE_MODEL ||
      !env.AI_EMBEDDING_DIMENSIONS)
  ) {
    throw new Error(
      'AI requires approved provider, credentials, models and dimensions',
    );
  }
  const baseUrl =
    provider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta/openai'
      : provider === 'cloudflare'
        ? `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`
        : '';
  const chunkCharacters = integer(env, 'AI_CHUNK_CHARACTERS', 1200, 100, 8000);
  const overlapCharacters = integer(env, 'AI_CHUNK_OVERLAP', 150, 0, 2000);
  if (overlapCharacters >= chunkCharacters)
    throw new Error('AI_CHUNK_OVERLAP must be smaller than chunk size');
  const indexRevision = env.AI_INDEX_REVISION ?? '1';
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(indexRevision))
    throw new Error('Invalid AI_INDEX_REVISION');
  const dimensions =
    !enabled && env.AI_EMBEDDING_DIMENSIONS === ''
      ? 384
      : integer(env, 'AI_EMBEDDING_DIMENSIONS', 384, 1, 4096);
  if (
    enabled &&
    provider === 'cloudflare' &&
    env.AI_EMBEDDING_MODEL === '@cf/baai/bge-m3' &&
    dimensions !== 1024
  )
    throw new Error('Invalid AI_EMBEDDING_DIMENSIONS for bge-m3');
  return {
    enabled,
    provider: provider as AiConfig['provider'],
    apiKey,
    embeddingUrl: baseUrl,
    inferenceUrl: baseUrl,
    embeddingModel: env.AI_EMBEDDING_MODEL ?? 'unconfigured',
    inferenceModel: env.AI_INFERENCE_MODEL ?? 'unconfigured',
    dimensions,
    timeoutMs: integer(env, 'AI_TIMEOUT_MS', 30000, 100, 120000),
    suggestionMaxTokens: integer(
      env,
      'AI_SUGGESTION_MAX_TOKENS',
      4096,
      1024,
      8192,
    ),
    suggestionTimeoutMs: integer(
      env,
      'AI_SUGGESTION_TIMEOUT_MS',
      120000,
      100,
      120000,
    ),
    maxSourceBytes: integer(env, 'AI_MAX_SOURCE_BYTES', 262144, 1024, 1048576),
    chunkCharacters,
    overlapCharacters,
    batchSize: integer(env, 'AI_EMBEDDING_BATCH_SIZE', 8, 1, 32),
    leaseSeconds: integer(env, 'AI_JOB_LEASE_SECONDS', 300, 5, 3600),
    maxAttempts: integer(env, 'AI_JOB_MAX_ATTEMPTS', 5, 1, 20),
    pollMs: integer(env, 'AI_POLL_MS', 2000, 100, 60000),
    indexRevision,
    maxChunks: integer(env, 'AI_MAX_CHUNKS', 512, 1, 2048),
    writeEnabled: booleanFlag(env, 'AI_WRITE_ENABLED'),
    writeProposalTtlMinutes: integer(
      env,
      'AI_WRITE_PROPOSAL_TTL_MINUTES',
      15,
      1,
      1440,
    ),
    writeDailyQuotaTenant: integer(
      env,
      'AI_WRITE_DAILY_QUOTA_TENANT',
      50,
      1,
      1000,
    ),
    writeDailyQuotaUser: integer(
      env,
      'AI_WRITE_DAILY_QUOTA_USER',
      10,
      1,
      100,
    ),
    writeUndoMinutes: integer(env, 'AI_WRITE_UNDO_MINUTES', 15, 1, 1440),
    writeRestoreDays: integer(env, 'AI_WRITE_RESTORE_DAYS', 30, 1, 90),
  };
}

function booleanFlag(env: NodeJS.ProcessEnv, name: string): boolean {
  const value = env[name];
  if (value !== undefined && !['true', 'false'].includes(value))
    throw new Error(`Invalid ${name}`);
  return value === 'true';
}
