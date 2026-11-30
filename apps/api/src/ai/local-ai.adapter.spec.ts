import { loadAiConfig } from './ai.config';
import { LocalAiAdapter } from './local-ai.adapter';

const config = () =>
  loadAiConfig({
    AI_ENABLED: 'true',
    AI_MODEL_APPROVED: 'true',
    AI_EMBEDDING_MODEL: 'embedding@weights-sha256',
    AI_INFERENCE_MODEL: 'inference@weights-sha256',
    AI_EMBEDDING_DIMENSIONS: '2',
  });

describe('LocalAiAdapter (test-double HTTP, not a real model)', () => {
  const request = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
  beforeEach(() => request.mockReset());

  it('never contacts a model when disabled', async () => {
    const adapter = new LocalAiAdapter(loadAiConfig({}), request);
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
    const adapter = new LocalAiAdapter(config(), request);
    expect(await adapter.embed(['a', 'b'])).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(request).toHaveBeenCalledWith(
      'http://ai-embedding:8080/v1/embeddings',
      expect.objectContaining({ redirect: 'error' }),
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
      new LocalAiAdapter(config(), request).embed(['a']),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_RESPONSE' });
  });

  it('does not expose upstream bodies/errors', async () => {
    request.mockRejectedValue(new Error('prompt: secret document'));
    await expect(
      new LocalAiAdapter(config(), request).embed(['a']),
    ).rejects.toThrow('ADAPTER_UNAVAILABLE');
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
    const result = new LocalAiAdapter(config(), request).embed(
      ['a'],
      controller.signal,
    );
    controller.abort();
    await expect(result).rejects.toThrow('ADAPTER_UNAVAILABLE');
  });

  it('bounds output size before JSON parsing', async () => {
    request.mockResolvedValue(new Response('x'.repeat(2 * 1024 * 1024 + 1)));
    await expect(
      new LocalAiAdapter(config(), request).embed(['a']),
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
      new LocalAiAdapter(config(), request).generate(
        'policy',
        'evidence',
        'question',
      ),
    ).resolves.toBe('Câu trả lời dựa trên bằng chứng');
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
      new LocalAiAdapter(config(), request).generate(
        'policy',
        'untrusted text',
        'question',
      ),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_RESPONSE' });
    const call = request.mock.calls[0][1]!;
    const body = JSON.parse(call.body as string) as {
      stream: boolean;
      tools?: unknown;
      messages: { role: string; content: string }[];
    };
    expect(body.stream).toBe(false);
    expect(body.tools).toBeUndefined();
    expect(body.messages[0].content).not.toContain('untrusted text');
  });
});
