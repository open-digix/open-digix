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

import { loadAiConfig } from './ai.config';
import { ThirdPartyAiAdapter } from './third-party-ai.adapter';

const config = () =>
  loadAiConfig({
    AI_ENABLED: 'true',
    AI_PROVIDER: 'gemini',
    AI_PROVIDER_APPROVED: 'true',
    AI_API_KEY: 'synthetic-key',
    AI_EMBEDDING_MODEL: 'embedding@weights-sha256',
    AI_INFERENCE_MODEL: 'inference@weights-sha256',
    AI_EMBEDDING_DIMENSIONS: '2',
  });

describe('ThirdPartyAiAdapter (test-double HTTP, not a real provider)', () => {
  const request = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
  beforeEach(() => request.mockReset());

  it('never contacts a model when disabled', async () => {
    const adapter = new ThirdPartyAiAdapter(loadAiConfig({}), request);
    await expect(adapter.embed(['private text'])).rejects.toMatchObject({
      code: 'AI_DISABLED',
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('orders vectors by response index and forbids redirects', async () => {
    request.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { index: 1, embedding: [0, 1] },
            { index: 0, embedding: [1, 0] },
          ],
        }),
      ),
    );
    const adapter = new ThirdPartyAiAdapter(config(), request);
    expect(await adapter.embed(['a', 'b'])).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(request).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/openai/embeddings',
      expect.objectContaining({
        redirect: 'error',
        headers: expect.objectContaining({
          Authorization: 'Bearer synthetic-key',
        }) as unknown,
      }) as unknown,
    );
  });

  it('uses only the selected Cloudflare account endpoint and bearer token', async () => {
    request.mockResolvedValue(
      new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 0] }] })),
    );
    const adapter = new ThirdPartyAiAdapter(
      loadAiConfig({
        AI_ENABLED: 'true',
        AI_PROVIDER: 'cloudflare',
        AI_PROVIDER_APPROVED: 'true',
        AI_API_KEY: 'synthetic-token',
        AI_CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
        AI_EMBEDDING_MODEL: '@cf/example/embedding',
        AI_INFERENCE_MODEL: '@cf/example/chat',
        AI_EMBEDDING_DIMENSIONS: '2',
      }),
      request,
    );
    await adapter.embed(['synthetic text']);
    expect(request).toHaveBeenCalledWith(
      `https://api.cloudflare.com/client/v4/accounts/${'a'.repeat(32)}/ai/v1/embeddings`,
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer synthetic-token',
        }) as unknown,
        redirect: 'error',
      }),
    );
  });

  it.each([
    { data: [{ index: 0, embedding: [1] }] },
    { data: [{ index: 0, embedding: [0, 0] }] },
    { data: [{ index: 1, embedding: [1, 1] }] },
    { data: [{ index: 0, embedding: ['secret', 1] }] },
    null,
  ])('fails closed for malformed vectors', async (response) => {
    request.mockResolvedValue(new Response(JSON.stringify(response)));
    await expect(
      new ThirdPartyAiAdapter(config(), request).embed(['a']),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_RESPONSE' });
  });

  it('does not expose upstream bodies/errors', async () => {
    request.mockRejectedValue(new Error('prompt: secret document'));
    await expect(
      new ThirdPartyAiAdapter(config(), request).embed(['a']),
    ).rejects.toThrow('ADAPTER_UNAVAILABLE');
  });

  it('maps provider rate limiting to a retryable outage', async () => {
    request.mockResolvedValue(
      new Response(JSON.stringify({ error: 'rate limited' }), { status: 429 }),
    );
    await expect(
      new ThirdPartyAiAdapter(config(), request).generate(
        'policy',
        'evidence',
        'question',
      ),
    ).rejects.toMatchObject({ code: 'ADAPTER_UNAVAILABLE' });
  });

  it('aborts a request that exceeds the configured timeout', async () => {
    request.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener(
            'abort',
            () => reject(new Error('upstream body')),
            { once: true },
          );
        }),
    );
    const adapter = new ThirdPartyAiAdapter(
      loadAiConfig({
        ...process.env,
        AI_ENABLED: 'true',
        AI_PROVIDER: 'gemini',
        AI_PROVIDER_APPROVED: 'true',
        AI_API_KEY: 'synthetic-key',
        AI_EMBEDDING_MODEL: 'embedding@weights-sha256',
        AI_INFERENCE_MODEL: 'inference@weights-sha256',
        AI_EMBEDDING_DIMENSIONS: '2',
        AI_TIMEOUT_MS: '100',
      }),
      request,
    );
    await expect(adapter.embed(['a'])).rejects.toMatchObject({
      code: 'ADAPTER_UNAVAILABLE',
    });
  });

  it('forwards cancellation without leaking a partial response', async () => {
    request.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener(
            'abort',
            () => reject(new Error('private upstream body')),
            { once: true },
          );
        }),
    );
    const controller = new AbortController();
    const result = new ThirdPartyAiAdapter(config(), request).embed(
      ['a'],
      controller.signal,
    );
    controller.abort();
    await expect(result).rejects.toThrow('ADAPTER_UNAVAILABLE');
  });

  it('bounds output size before JSON parsing', async () => {
    request.mockResolvedValue(new Response('x'.repeat(2 * 1024 * 1024 + 1)));
    await expect(
      new ThirdPartyAiAdapter(config(), request).embed(['a']),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_RESPONSE' });
  });

  it('returns a non-streamed inference result with no tool actions', async () => {
    request.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            { message: { content: 'Câu trả lời dựa trên bằng chứng' } },
          ],
        }),
      ),
    );
    await expect(
      new ThirdPartyAiAdapter(config(), request).generate(
        'policy',
        'evidence',
        'question',
      ),
    ).resolves.toBe('Câu trả lời dựa trên bằng chứng');
    expect(request.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
  });

  it('allows Builder AI to request a larger structured completion', async () => {
    request.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"suggestion":{}}' } }],
        }),
      ),
    );
    await new ThirdPartyAiAdapter(config(), request).generate(
      'policy',
      'evidence',
      'question',
      undefined,
      { maxTokens: 4096 },
    );
    const body = JSON.parse(request.mock.calls[0][1]!.body as string) as {
      max_tokens: number;
    };
    expect(body.max_tokens).toBe(4096);
  });

  it('does not grant model tool execution and does not stream', async () => {
    request.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'answer',
                tool_calls: [{ function: 'publish' }],
              },
            },
          ],
        }),
      ),
    );
    await expect(
      new ThirdPartyAiAdapter(config(), request).generate(
        'policy',
        'untrusted text',
        'question',
      ),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_RESPONSE' });
    const call = request.mock.calls[0][1]!;
    const body = JSON.parse(call.body as string) as {
      stream: boolean;
      temperature: number;
      tools?: unknown;
      messages: { role: string; content: string }[];
    };
    expect(body.stream).toBe(false);
    expect(body.temperature).toBe(0);
    expect(body.tools).toBeUndefined();
    expect(body.messages[0].content).not.toContain('untrusted text');
  });
});
