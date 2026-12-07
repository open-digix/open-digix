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

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadAiConfig } from './ai.config';

describe('third-party AI config', () => {
  it('is off by default and requires explicit provider approval and credentials', () => {
    expect(loadAiConfig({}).enabled).toBe(false);
    expect(() => loadAiConfig({ AI_ENABLED: 'true' })).toThrow('approved');
    expect(() =>
      loadAiConfig({
        AI_ENABLED: 'true',
        AI_PROVIDER: 'gemini',
        AI_PROVIDER_APPROVED: 'true',
        AI_EMBEDDING_MODEL: 'embedding',
        AI_INFERENCE_MODEL: 'chat',
        AI_EMBEDDING_DIMENSIONS: '768',
      }),
    ).toThrow('credentials');
  });

  it.each(['AI_MODEL_APPROVED', 'AI_EMBEDDING_URL', 'AI_INFERENCE_URL'])(
    'rejects removed %s even when empty or false',
    (name) => {
      expect(() => loadAiConfig({ [name]: '' })).toThrow('Legacy');
      expect(() => loadAiConfig({ [name]: 'false' })).toThrow('Legacy');
    },
  );

  it('constructs only fixed Gemini or account-scoped Cloudflare endpoints', () => {
    const gemini = loadAiConfig({
      AI_PROVIDER: 'gemini',
      AI_API_KEY: 'synthetic-key',
    });
    expect(gemini.embeddingUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai',
    );
    const cloudflare = loadAiConfig({
      AI_PROVIDER: 'cloudflare',
      AI_CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
    });
    expect(cloudflare.inferenceUrl).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${'a'.repeat(32)}/ai/v1`,
    );
    expect(() =>
      loadAiConfig({
        AI_PROVIDER: 'cloudflare',
        AI_CLOUDFLARE_ACCOUNT_ID: 'a/../../evil',
      }),
    ).toThrow('AI_CLOUDFLARE_ACCOUNT_ID');
    expect(() => loadAiConfig({ AI_API_KEY: 'bad\r\nheader' })).toThrow(
      'AI_API_KEY',
    );
  });

  it('validates limits and chunk overlap even while disabled', () => {
    expect(() => loadAiConfig({ AI_EMBEDDING_DIMENSIONS: '0' })).toThrow();
    expect(() => loadAiConfig({ AI_TIMEOUT_MS: 'Infinity' })).toThrow();
    expect(() =>
      loadAiConfig({ AI_CHUNK_CHARACTERS: '100', AI_CHUNK_OVERLAP: '100' }),
    ).toThrow();
    expect(() => loadAiConfig({ AI_INDEX_REVISION: 'bad revision' })).toThrow();
  });

  it('uses a separate completion budget for Builder AI suggestions', () => {
    expect(loadAiConfig({}).suggestionMaxTokens).toBe(4096);
    expect(loadAiConfig({}).suggestionTimeoutMs).toBe(120000);
    expect(
      loadAiConfig({ AI_SUGGESTION_MAX_TOKENS: '8192' }).suggestionMaxTokens,
    ).toBe(8192);
    expect(() => loadAiConfig({ AI_SUGGESTION_MAX_TOKENS: '9000' })).toThrow(
      'AI_SUGGESTION_MAX_TOKENS',
    );
    expect(() => loadAiConfig({ AI_SUGGESTION_TIMEOUT_MS: '120001' })).toThrow(
      'AI_SUGGESTION_TIMEOUT_MS',
    );
  });

  it('requires explicit 1024 dimensions for Cloudflare bge-m3 when enabled', () => {
    const base = {
      AI_ENABLED: 'true',
      AI_PROVIDER: 'cloudflare',
      AI_PROVIDER_APPROVED: 'true',
      AI_API_KEY: 'synthetic-key',
      AI_CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
      AI_EMBEDDING_MODEL: '@cf/baai/bge-m3',
      AI_INFERENCE_MODEL: '@cf/aisingapore/gemma-sea-lion-v4-27b-it',
    };
    expect(() => loadAiConfig(base)).toThrow('dimensions');
    expect(() =>
      loadAiConfig({ ...base, AI_EMBEDDING_DIMENSIONS: '' }),
    ).toThrow('dimensions');
    expect(() =>
      loadAiConfig({ ...base, AI_EMBEDDING_DIMENSIONS: '384' }),
    ).toThrow('AI_EMBEDDING_DIMENSIONS');
    expect(
      loadAiConfig({ ...base, AI_EMBEDDING_DIMENSIONS: '1024' }).dimensions,
    ).toBe(1024);
    expect(loadAiConfig({ AI_EMBEDDING_DIMENSIONS: '' }).enabled).toBe(false);
  });

  it('keeps AI write off by default with the settled limits', () => {
    const config = loadAiConfig({});
    expect(config.writeEnabled).toBe(false);
    expect(config.writeProposalTtlMinutes).toBe(15);
    expect(config.writeDailyQuotaTenant).toBe(50);
    expect(config.writeDailyQuotaUser).toBe(10);
    expect(config.writeUndoMinutes).toBe(15);
    expect(config.writeRestoreDays).toBe(30);
    expect(loadAiConfig({ AI_WRITE_ENABLED: 'true' }).writeEnabled).toBe(true);
    expect(
      loadAiConfig({ AI_WRITE_PROPOSAL_TTL_MINUTES: '30' })
        .writeProposalTtlMinutes,
    ).toBe(30);
    expect(() => loadAiConfig({ AI_WRITE_ENABLED: 'yes' })).toThrow(
      'AI_WRITE_ENABLED',
    );
    expect(() => loadAiConfig({ AI_WRITE_DAILY_QUOTA_USER: '0' })).toThrow(
      'AI_WRITE_DAILY_QUOTA_USER',
    );
  });

  it('reads a Docker secret without requiring AI_API_KEY in environment', () => {
    const directory = mkdtempSync(join(tmpdir(), 'digix-ai-secret-'));
    try {
      const path = join(directory, 'key');
      writeFileSync(path, 'synthetic-key\n');
      expect(loadAiConfig({ AI_API_KEY_FILE: path }).apiKey).toBe(
        'synthetic-key',
      );
      expect(() =>
        loadAiConfig({ AI_API_KEY: 'other', AI_API_KEY_FILE: path }),
      ).toThrow('only one');
      expect(() =>
        loadAiConfig({ AI_API_KEY_FILE: join(directory, 'missing') }),
      ).toThrow('Cannot read AI_API_KEY_FILE');
    } finally {
      rmSync(directory, { recursive: true });
    }
  });
});
