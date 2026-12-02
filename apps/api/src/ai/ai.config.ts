export const AI_CONFIG = Symbol('AI_CONFIG');

export interface AiConfig {
  enabled: boolean;
  embeddingUrl: string;
  inferenceUrl: string;
  embeddingModel: string;
  inferenceModel: string;
  dimensions: number;
  timeoutMs: number;
  maxSourceBytes: number;
  chunkCharacters: number;
  overlapCharacters: number;
  batchSize: number;
  leaseSeconds: number;
  maxAttempts: number;
  pollMs: number;
  indexRevision: string;
  maxChunks: number;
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

function internalUrl(raw: string, name: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Invalid ${name}`);
  }
  // Exact approved deployment origins, no user-supplied hosts, paths or redirects.
  // Deployment MUST additionally restrict network egress; hostname checks alone
  // cannot prevent a DNS/route change from sending data outside the network.
  const host = url.hostname;
  const internal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === 'ai-embedding' ||
    host === 'ai-inference';
  if (
    !internal ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error(`Invalid internal ${name}`);
  }
  return url.origin;
}

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  if (env.AI_ENABLED && !['true', 'false'].includes(env.AI_ENABLED))
    throw new Error('Invalid AI_ENABLED');
  const enabled = env.AI_ENABLED === 'true';
  if (
    enabled &&
    (env.AI_MODEL_APPROVED !== 'true' ||
      !env.AI_EMBEDDING_MODEL ||
      !env.AI_INFERENCE_MODEL ||
      !env.AI_EMBEDDING_DIMENSIONS)
  ) {
    throw new Error(
      'AI requires approved, revision-pinned models and dimensions',
    );
  }
  const chunkCharacters = integer(env, 'AI_CHUNK_CHARACTERS', 1200, 100, 8000);
  const overlapCharacters = integer(env, 'AI_CHUNK_OVERLAP', 150, 0, 2000);
  if (overlapCharacters >= chunkCharacters)
    throw new Error('AI_CHUNK_OVERLAP must be smaller than chunk size');
  const indexRevision = env.AI_INDEX_REVISION ?? '1';
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(indexRevision))
    throw new Error('Invalid AI_INDEX_REVISION');
  return {
    enabled,
    embeddingUrl: internalUrl(
      env.AI_EMBEDDING_URL ?? 'http://ai-embedding:8080',
      'AI_EMBEDDING_URL',
    ),
    inferenceUrl: internalUrl(
      env.AI_INFERENCE_URL ?? 'http://ai-inference:8080',
      'AI_INFERENCE_URL',
    ),
    embeddingModel: env.AI_EMBEDDING_MODEL ?? 'unconfigured',
    inferenceModel: env.AI_INFERENCE_MODEL ?? 'unconfigured',
    dimensions: integer(env, 'AI_EMBEDDING_DIMENSIONS', 384, 1, 4096),
    timeoutMs: integer(env, 'AI_TIMEOUT_MS', 30000, 100, 120000),
    maxSourceBytes: integer(env, 'AI_MAX_SOURCE_BYTES', 262144, 1024, 1048576),
    chunkCharacters,
    overlapCharacters,
    batchSize: integer(env, 'AI_EMBEDDING_BATCH_SIZE', 8, 1, 32),
    leaseSeconds: integer(env, 'AI_JOB_LEASE_SECONDS', 300, 5, 3600),
    maxAttempts: integer(env, 'AI_JOB_MAX_ATTEMPTS', 5, 1, 20),
    pollMs: integer(env, 'AI_POLL_MS', 2000, 100, 60000),
    indexRevision,
    maxChunks: integer(env, 'AI_MAX_CHUNKS', 512, 1, 2048),
  };
}
