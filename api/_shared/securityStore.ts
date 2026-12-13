type RateLimitResult = { allowed: boolean; retryAfterSeconds?: number };

type AuthBackoffState = {
  failCount: number;
  blockUntil: number;
};

const memoryRateLimitStore = new Map<string, { count: number; resetAt: number }>();
const memoryAuthBackoffStore = new Map<string, AuthBackoffState>();

const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
const redisEnabled = Boolean(redisUrl && redisToken);

const REDIS_TIMEOUT_MS = 5_000;
const REDIS_MAX_RESPONSE_BYTES = 64 * 1024;

/** URL do Redis vem de env: só HTTPS sem credencial embutida, senão fail-closed. */
function validatedRedisUrl(): string {
  let url: URL;
  try {
    url = new URL(redisUrl as string);
  } catch {
    throw new Error('Redis URL is invalid');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Redis URL must be https without embedded credentials');
  }
  return url.toString();
}

/**
 * Lê o corpo da resposta com o teto aplicado DURANTE o stream: Content-Length
 * declarado acima do teto recusa antes de ler, e o estouro em corpo chunked
 * cancela o stream sem materializar o corpo inteiro (mesma classe fechada nas
 * Edge Functions na onda 12 — a leitura integral lia tudo e só comparava
 * depois). Decode UTF-8 só no fim, sobre o buffer mesclado: caractere
 * multibyte fatiado entre chunks decodifica certo e a contagem é em bytes.
 */
async function readResponseTextBounded(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('Redis response exceeds size limit');
  }
  if (!response.body) {
    return '';
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Redis response exceeds size limit');
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function redisCommand<T = unknown>(command: (string | number)[]): Promise<T> {
  if (!redisEnabled) {
    throw new Error('Redis is not configured');
  }
  // Token no header: redirect recusado (nunca empurra o Bearer para outro
  // host), timeout curto e teto de corpo — upstream lento/comprometido não
  // pendura a rota nem estoura memória.
  const response = await fetch(validatedRedisUrl(), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${redisToken as string}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!response.ok) {
    throw new Error(`Redis command failed with status ${response.status}`);
  }
  const text = await readResponseTextBounded(response, REDIS_MAX_RESPONSE_BYTES);
  let payload: { result?: T; error?: string };
  try {
    payload = JSON.parse(text) as { result?: T; error?: string };
  } catch {
    throw new Error('Redis response is not valid JSON');
  }
  if (payload.error) {
    throw new Error(`Redis command error: ${payload.error}`);
  }
  return payload.result as T;
}

function memoryCheckRateLimit(key: string, maxRequests: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const current = memoryRateLimitStore.get(key);
  if (!current || current.resetAt <= now) {
    memoryRateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }
  if (current.count >= maxRequests) {
    const retryAfterSeconds = Math.ceil((current.resetAt - now) / 1000);
    return { allowed: false, retryAfterSeconds };
  }
  current.count += 1;
  memoryRateLimitStore.set(key, current);
  return { allowed: true };
}

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult> {
  if (!redisEnabled) {
    return memoryCheckRateLimit(key, maxRequests, windowMs);
  }

  const namespacedKey = `security:ratelimit:${key}`;
  const count = Number(await redisCommand<number>(['INCR', namespacedKey]));
  const ttlMs = Number(await redisCommand<number>(['PTTL', namespacedKey]));

  if (count === 1 || ttlMs < 0) {
    await redisCommand(['PEXPIRE', namespacedKey, windowMs]);
  }

  if (count > maxRequests) {
    const effectiveTtlMs = ttlMs > 0 ? ttlMs : windowMs;
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(effectiveTtlMs / 1000),
    };
  }

  return { allowed: true };
}

function memoryGetAuthBackoffRemainingMs(principalKey: string): number {
  const now = Date.now();
  const entry = memoryAuthBackoffStore.get(principalKey);
  if (!entry) return 0;
  return Math.max(0, entry.blockUntil - now);
}

export async function getAuthBackoffRemainingMs(principalKey: string): Promise<number> {
  if (!redisEnabled) {
    return memoryGetAuthBackoffRemainingMs(principalKey);
  }
  const key = `security:authbackoff:${principalKey}`;
  const blockUntilValue = await redisCommand<string | null>(['HGET', key, 'block_until']);
  const blockUntil = Number(blockUntilValue ?? 0);
  if (!Number.isFinite(blockUntil) || blockUntil <= 0) return 0;
  return Math.max(0, blockUntil - Date.now());
}

export async function registerAuthFailure(
  principalKey: string,
  baseMs: number,
  maxMs: number,
): Promise<number> {
  if (!redisEnabled) {
    const now = Date.now();
    const previous = memoryAuthBackoffStore.get(principalKey);
    const failCount = previous ? previous.failCount + 1 : 1;
    const exponent = Math.min(failCount - 1, 10);
    const blockMs = Math.min(baseMs * 2 ** exponent, maxMs);
    memoryAuthBackoffStore.set(principalKey, { failCount, blockUntil: now + blockMs });
    return blockMs;
  }

  const key = `security:authbackoff:${principalKey}`;
  const failCount = Number(await redisCommand<number>(['HINCRBY', key, 'fail_count', 1]));
  const exponent = Math.min(failCount - 1, 10);
  const blockMs = Math.min(baseMs * 2 ** exponent, maxMs);
  const blockUntil = Date.now() + blockMs;

  await redisCommand(['HSET', key, 'block_until', blockUntil]);
  await redisCommand(['PEXPIRE', key, maxMs]);
  return blockMs;
}

export async function clearAuthFailures(principalKey: string): Promise<void> {
  if (!redisEnabled) {
    memoryAuthBackoffStore.delete(principalKey);
    return;
  }
  const key = `security:authbackoff:${principalKey}`;
  await redisCommand(['DEL', key]);
}

