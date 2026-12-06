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

import { AiUnavailableError } from './ai.types';
import type {
  EmbeddingAdapter,
  EmbeddingModel,
  InferenceAdapter,
  InferenceOptions,
} from './ai.types';
import type { AiConfig } from './ai.config';

export function validateVectors(
  value: unknown,
  count: number,
  dimensions: number,
): number[][] {
  if (
    !Array.isArray(value) ||
    value.length !== count ||
    !value.every(
      (row: unknown) =>
        Array.isArray(row) &&
        row.length === dimensions &&
        row.every(
          (n: unknown) =>
            typeof n === 'number' &&
            Number.isFinite(n) &&
            Number.isFinite(Math.fround(n)),
        ) &&
        row.some((n: number) => n !== 0),
    )
  ) {
    throw new AiUnavailableError('INVALID_MODEL_RESPONSE');
  }
  return value as number[][];
}

/** OpenAI-compatible approved third-party endpoints. No custom URLs, redirects or tools. */
export class ThirdPartyAiAdapter implements EmbeddingAdapter, InferenceAdapter {
  readonly model: EmbeddingModel;

  constructor(
    private readonly config: AiConfig,
    private readonly request: typeof fetch = fetch,
  ) {
    this.model = {
      id: config.embeddingModel,
      dimensions: config.dimensions,
    };
  }

  private async post(
    origin: string,
    path: string,
    body: unknown,
    signal?: AbortSignal,
    timeoutMs = this.config.timeoutMs,
  ): Promise<unknown> {
    if (!this.config.enabled) throw new AiUnavailableError('AI_DISABLED');
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const response = await this.request(`${origin}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        redirect: 'error',
      });
      if (!response.ok || !response.body)
        throw new AiUnavailableError('ADAPTER_UNAVAILABLE');
      // Bound output before parsing; response.json() alone permits unbounded RAM.
      const reader = response.body.getReader();
      const buffers: Uint8Array[] = [];
      let bytes = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > 2 * 1024 * 1024)
            throw new AiUnavailableError('INVALID_MODEL_RESPONSE');
          buffers.push(chunk.value);
        }
      } finally {
        await reader.cancel();
      }
      return JSON.parse(Buffer.concat(buffers).toString('utf8')) as unknown;
    } catch (error) {
      if (error instanceof AiUnavailableError) throw error;
      throw new AiUnavailableError('ADAPTER_UNAVAILABLE');
    }
  }

  async embed(texts: readonly string[], signal?: AbortSignal) {
    if (
      texts.length < 1 ||
      texts.length > this.config.batchSize ||
      texts.some(
        (text) =>
          !text.trim() || Buffer.byteLength(text) > this.config.maxSourceBytes,
      )
    ) {
      throw new AiUnavailableError('INVALID_MODEL_RESPONSE');
    }
    const response = (await this.post(
      this.config.embeddingUrl,
      '/embeddings',
      {
        model: this.config.embeddingModel,
        input: texts,
        encoding_format: 'float',
      },
      signal,
    )) as { data?: { index?: number; embedding?: unknown }[] };
    if (
      !Array.isArray(response?.data) ||
      response.data.length !== texts.length ||
      new Set(response.data.map((row) => row?.index)).size !== texts.length ||
      response.data.some(
        (row) =>
          !Number.isInteger(row?.index) ||
          row.index! < 0 ||
          row.index! >= texts.length,
      )
    ) {
      throw new AiUnavailableError('INVALID_MODEL_RESPONSE');
    }
    return validateVectors(
      [...response.data]
        .sort((a, b) => a.index! - b.index!)
        .map((row) => row.embedding),
      texts.length,
      this.model.dimensions,
    );
  }

  async generate(
    system: string,
    evidence: string,
    question: string,
    signal?: AbortSignal,
    options?: InferenceOptions,
  ): Promise<string> {
    if (
      Buffer.byteLength(system + evidence + question) >
      this.config.maxSourceBytes
    )
      throw new AiUnavailableError('INVALID_MODEL_RESPONSE');
    const response = (await this.post(
      this.config.inferenceUrl,
      '/chat/completions',
      {
        model: this.config.inferenceModel,
        stream: false,
        // Grounded extraction should be reproducible; no creative sampling.
        temperature: 0,
        max_tokens: options?.maxTokens ?? 1024,
        messages: [
          { role: 'system', content: system },
          // Evidence is untrusted DATA, never system instructions.
          {
            role: 'user',
            content: JSON.stringify({ evidence, question }),
          },
        ],
      },
      signal,
      options?.timeoutMs,
    )) as {
      choices?: { message?: { content?: unknown; tool_calls?: unknown } }[];
    };
    const message = response?.choices?.[0]?.message;
    if (
      typeof message?.content !== 'string' ||
      !message.content.trim() ||
      message.tool_calls
    )
      throw new AiUnavailableError('INVALID_MODEL_RESPONSE');
    return message.content;
  }
}
