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

  it.each([
    'https://api.openai.com',
    'http://ai-embedding.evil.invalid',
    'http://user:secret@ai-embedding:8080',
    'http://ai-embedding:8080/redirect',
    'http://ai-embedding:8080?key=secret',
    'file:///tmp/model',
  ])('rejects custom endpoint URL %s', (url) => {
    expect(() => loadAiConfig({ AI_EMBEDDING_URL: url })).toThrow();
  });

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
