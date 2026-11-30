import { loadAiConfig } from './ai.config';

describe('local-only AI config', () => {
  it('is off by default and requires approved revision-pinned models', () => {
    expect(loadAiConfig({}).enabled).toBe(false);
    expect(() => loadAiConfig({ AI_ENABLED: 'true' })).toThrow('approved');
  });

  it.each([
    'https://api.openai.com',
    'http://ai-embedding.evil.invalid',
    'http://user:secret@ai-embedding:8080',
    'http://ai-embedding:8080/redirect',
    'http://ai-embedding:8080?key=secret',
    'file:///tmp/model',
  ])('rejects non-internal or ambiguous URL %s', (url) => {
    expect(() => loadAiConfig({ AI_EMBEDDING_URL: url })).toThrow();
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
