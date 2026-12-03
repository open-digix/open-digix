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
});
