/**
 * SECURITY UTILITIES
 * Funções centralizadas de segurança para Edge Functions.
 *
 * Este módulo é o owner compartilhado de CORS, headers, parsing, rate limit,
 * validação, respostas de erro e auditoria das funções Deno.
 *
 * REGRA: toda Edge Function deve reutilizar este módulo. Não crie CORS "*",
 * contadores paralelos ou respostas 5xx que exponham detalhes internos.
 */

import { fetchWithoutRedirect } from './url_validation.ts';

// ══════════════════════════════════════════════════════════════════════════
// CORS CONFIGURATION
// ══════════════════════════════════════════════════════════════════════════

function resolveAllowedOrigin(requestOrigin: string | null): string {
  const allowedOrigins = Deno.env.get('ALLOWED_ORIGINS') || '';

  if (!requestOrigin) {
    if (!allowedOrigins) {
      console.warn('[CORS] ALLOWED_ORIGINS não configurado; CORS ficará bloqueado');
    }
    const origins = allowedOrigins
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
    return origins[0] ?? 'null';
  }

  if (isOriginAllowed(requestOrigin)) return requestOrigin;
  console.warn(`[CORS] origem bloqueada: ${requestOrigin}`);
  return 'null';
}

export function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return false;

  const allowedOrigins = Deno.env.get('ALLOWED_ORIGINS') || '';
  if (!allowedOrigins) return false;

  return allowedOrigins
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .includes(origin);
}

export function getCorsHeaders(
  methods = 'POST, OPTIONS',
  req?: Request,
): Record<string, string> {
  const allowedOrigin = resolveAllowedOrigin(req?.headers.get('origin') ?? null);

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers':
      'authorization, apikey, content-type, x-client-info, stripe-signature',
    'Access-Control-Max-Age': '86400',
    ...(allowedOrigin !== 'null' ? { Vary: 'Origin' } : {}),
  };
}

// ══════════════════════════════════════════════════════════════════════════
// SECURITY HEADERS
// ══════════════════════════════════════════════════════════════════════════

export function getSecurityHeaders(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '0',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=(), usb=(), serial=(), bluetooth=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), interest-cohort=(), browsing-topics=()',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Cross-Origin-Resource-Policy': 'same-site',
  };
}

export function getAllSecurityHeaders(
  methods = 'POST, OPTIONS',
  req?: Request,
): Record<string, string> {
  return {
    ...getCorsHeaders(methods, req),
    ...getSecurityHeaders(),
    'Content-Type': 'application/json',
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  methods = 'POST, OPTIONS',
  req?: Request,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: getAllSecurityHeaders(methods, req),
  });
}

export function methodNotAllowedResponse(
  methods = 'POST, OPTIONS',
  req?: Request,
): Response {
  return jsonResponse({ error: 'Method not allowed' }, 405, methods, req);
}

export function requireHttpMethod(
  req: Request,
  allowedMethods: readonly string[],
  methods = `${allowedMethods.join(', ')}, OPTIONS`,
): Response | null {
  if (allowedMethods.includes(req.method)) return null;
  return methodNotAllowedResponse(methods, req);
}

export function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim();
}

// Comparação de segredo em tempo constante: XOR sobre todos os
// bytes dos dois lados, sem saída antecipada — o === vazaria
// comprimento e prefixo por temporização.
function secretEquals(provided: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(provided);
  const b = encoder.encode(expected);
  let diff = a.length ^ b.length;
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function requireCronSecret(
  req: Request,
  methods = 'POST, OPTIONS',
): Response | null {
  const cronSecret = Deno.env.get('CRON_SECRET')?.trim() ?? '';
  if (!cronSecret) {
    console.error('[CronAuth] CRON_SECRET is not configured; request blocked');
    return jsonResponse(
      { error: 'Function misconfigured: CRON_SECRET not set' },
      500,
      methods,
      req,
    );
  }

  const cronHeader = req.headers.get('x-cron-secret') ?? '';
  const bearerToken = extractBearerToken(req);
  if (
    secretEquals(cronHeader, cronSecret) ||
    (bearerToken !== null && secretEquals(bearerToken, cronSecret))
  ) {
    return null;
  }

  return jsonResponse({ error: 'Unauthorized' }, 401, methods, req);
}

// ══════════════════════════════════════════════════════════════════════════
// BODY READING
// ══════════════════════════════════════════════════════════════════════════

const DEFAULT_JSON_BODY_LIMIT_BYTES = 64_000;

async function readBodyText(
  req: Request,
  options: { maxBytes?: number; methods?: string },
): Promise<{ ok: true; data: string } | { ok: false; response: Response }> {
  const maxBytes = options.maxBytes ?? DEFAULT_JSON_BODY_LIMIT_BYTES;
  const methods = options.methods ?? 'POST, OPTIONS';
  const contentLength = req.headers.get('content-length');

  if (contentLength) {
    const declaredBytes = Number(contentLength);
    if (!Number.isFinite(declaredBytes) || declaredBytes < 0) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Invalid Content-Length' }, 400, methods, req),
      };
    }
    if (declaredBytes > maxBytes) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Request body too large' }, 413, methods, req),
      };
    }
  }

  // Teto DURANTE o stream (fail-closed): sem Content-Length (chunked) ou
  // com declaração mentirosa, `req.text()` leria o corpo inteiro pra
  // memória antes de qualquer checagem. Lendo por chunks, o estouro
  // cancela o stream e responde 413 sem nunca materializar o corpo todo.
  if (!req.body) return { ok: true, data: '' };

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return {
        ok: false,
        response: jsonResponse(
          { error: 'Request body too large' },
          413,
          methods,
          req,
        ),
      };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, data: new TextDecoder().decode(merged) };
}

export async function readJsonBody<T = unknown>(
  req: Request,
  options: { maxBytes?: number; methods?: string } = {},
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const methods = options.methods ?? 'POST, OPTIONS';
  const contentType = req.headers.get('content-type') ?? '';
  const mediaType = contentType.split(';', 1)[0].trim().toLowerCase();
  const isJsonMediaType =
    mediaType === 'application/json' ||
    (mediaType.startsWith('application/') && mediaType.endsWith('+json'));

  if (!isJsonMediaType) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'Content-Type must be application/json' },
        415,
        methods,
        req,
      ),
    };
  }

  const body = await readBodyText(req, options);
  // === false (não !ok): estreita a união discriminada sem strictNullChecks.
  if (body.ok === false) return body;

  try {
    return { ok: true, data: JSON.parse(body.data) as T };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Invalid JSON body' }, 400, methods, req),
    };
  }
}

export async function readTextBody(
  req: Request,
  options: { maxBytes?: number; methods?: string } = {},
): Promise<{ ok: true; data: string } | { ok: false; response: Response }> {
  return readBodyText(req, options);
}

// ══════════════════════════════════════════════════════════════════════════
// RATE LIMITING
// ══════════════════════════════════════════════════════════════════════════

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const MAX_MEMORY_RATE_LIMIT_ENTRIES = 10_000;
const MAX_KV_COMMIT_ATTEMPTS = 5;
// Falha ao abrir/operar o KV nao e permanente na instancia: apos o
// cooldown tenta reabrir. Sem isso, uma falha transitoria condenava a
// instancia ao fallback em memoria ate reciclar.
const KV_RETRY_COOLDOWN_MS = 60_000;
const _memoryFallback = new Map<string, RateLimitEntry>();
let _kvPromise: Promise<Deno.Kv | null> | null = null;
let _kvRetryAt = 0;

function markKvUnavailable(): void {
  _kvPromise = null;
  _kvRetryAt = Date.now() + KV_RETRY_COOLDOWN_MS;
}

function evictMemoryRateLimitEntries(now: number): boolean {
  if (_memoryFallback.size < MAX_MEMORY_RATE_LIMIT_ENTRIES) return true;

  for (const [key, entry] of _memoryFallback) {
    if (!isUsableRateLimitEntry(entry, now)) _memoryFallback.delete(key);
  }

  // Nunca despejar uma janela ainda vigente para admitir uma chave nova:
  // quem inunda o fallback com identificadores novos resetaria o proprio
  // contador (e o de terceiros). Cheio de janelas vivas = fail-closed
  // para a chave nova, ate a primeira janela expirar.
  return _memoryFallback.size < MAX_MEMORY_RATE_LIMIT_ENTRIES;
}

function isUsableRateLimitEntry(
  entry: RateLimitEntry | null | undefined,
  now: number,
): entry is RateLimitEntry {
  return (
    !!entry &&
    Number.isSafeInteger(entry.count) &&
    entry.count > 0 &&
    Number.isFinite(entry.resetAt) &&
    entry.resetAt > now
  );
}

function isValidRateLimitPolicy(maxRequests: number, windowMs: number): boolean {
  return (
    Number.isSafeInteger(maxRequests) &&
    maxRequests > 0 &&
    Number.isSafeInteger(windowMs) &&
    windowMs > 0
  );
}

async function _getKv(): Promise<Deno.Kv | null> {
  if (_kvPromise) return await _kvPromise;
  if (Date.now() < _kvRetryAt) return null;

  _kvPromise = (async () => {
    try {
      return await Deno.openKv();
    } catch {
      console.warn(
        '[RateLimit] Deno KV indisponível; usando fallback local limitado',
      );
      return null;
    }
  })();

  const kv = await _kvPromise;
  // Nao cachear o null para sempre: limpa a promessa e agenda a proxima
  // tentativa apos o cooldown. Chamadores concorrentes ja receberam a
  // mesma promessa; quem chegar depois ve o cooldown.
  if (!kv) markKvUnavailable();
  return kv;
}

/**
 * Contador distribuído de janela fixa.
 *
 * O caminho Deno KV usa compare-and-set atômico. Se todas as tentativas de
 * commit perderem uma corrida, o limite falha fechado em vez de liberar uma
 * requisição sem contabilização. O Map é apenas fallback por instância e tem
 * limite de cardinalidade para impedir crescimento sem controle.
 */
export async function checkRateLimit(
  identifier: string,
  maxRequests = 100,
  windowMs = 60_000,
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const now = Date.now();

  // Politica invalida nunca vira janela de duracao zero (reset a cada
  // requisicao = sem limite) nem balde compartilhado sem dono: fecha.
  if (
    !isValidRateLimitPolicy(maxRequests, windowMs) ||
    typeof identifier !== 'string' ||
    identifier.trim().length === 0 ||
    identifier.length > 256
  ) {
    return { allowed: false, remaining: 0, resetAt: now + 60_000 };
  }

  const kv = await _getKv();

  if (kv) {
    try {
      return await checkRateLimitKv(kv, identifier, maxRequests, windowMs, now);
    } catch {
      // KV abriu mas a operacao (get/commit) falhou: sem este catch a
      // excecao subia ao handler como 500 nao declarado, sem 429 e sem
      // fallback. Cai para o contador em memoria desta requisicao e
      // marca o KV indisponivel ate o cooldown. Se o commit tiver
      // gravado antes de lancar, a contagem em memoria e conservadora
      // (fecha antes), nunca libera sem contabilizar.
      console.warn(
        '[RateLimit] Deno KV falhou na operacao; usando fallback local limitado',
      );
      markKvUnavailable();
    }
  }

  return checkRateLimitMemory(identifier, maxRequests, windowMs, now);
}

async function checkRateLimitKv(
  kv: Deno.Kv,
  identifier: string,
  maxRequests: number,
  windowMs: number,
  now: number,
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const kvKey = ['ratelimit', identifier];

  for (let attempt = 0; attempt < MAX_KV_COMMIT_ATTEMPTS; attempt += 1) {
    const current = await kv.get<RateLimitEntry>(kvKey);
    const entry = isUsableRateLimitEntry(current.value, now)
      ? current.value
      : null;

    if (entry && entry.count >= maxRequests) {
      return { allowed: false, remaining: 0, resetAt: entry.resetAt };
    }

    const nextEntry: RateLimitEntry = !entry
      ? { count: 1, resetAt: now + windowMs }
      : { count: entry.count + 1, resetAt: entry.resetAt };

    const commit = await kv
      .atomic()
      .check(current)
      .set(kvKey, nextEntry, {
        expireIn: Math.max(1, nextEntry.resetAt - now),
      })
      .commit();

    if (commit.ok) {
      return {
        allowed: nextEntry.count <= maxRequests,
        remaining: Math.max(0, maxRequests - nextEntry.count),
        resetAt: nextEntry.resetAt,
      };
    }
  }

  return { allowed: false, remaining: 0, resetAt: now + windowMs };
}

function checkRateLimitMemory(
  identifier: string,
  maxRequests: number,
  windowMs: number,
  now: number,
): { allowed: boolean; remaining: number; resetAt: number } {
  const key = `ratelimit:${identifier}`;
  const stored = _memoryFallback.get(key);
  const existing = isUsableRateLimitEntry(stored, now) ? stored : undefined;

  if (!existing) {
    if (!evictMemoryRateLimitEntries(now)) {
      let earliestResetAt = now + windowMs;
      for (const entry of _memoryFallback.values()) {
        if (entry.resetAt < earliestResetAt) earliestResetAt = entry.resetAt;
      }
      return { allowed: false, remaining: 0, resetAt: earliestResetAt };
    }
    const nextEntry = { count: 1, resetAt: now + windowMs };
    _memoryFallback.set(key, nextEntry);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      resetAt: nextEntry.resetAt,
    };
  }

  if (existing.count >= maxRequests) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    allowed: existing.count <= maxRequests,
    remaining: Math.max(0, maxRequests - existing.count),
    resetAt: existing.resetAt,
  };
}

function isValidIpv4Address(value: string): boolean {
  const octets = value.split('.');
  if (octets.length !== 4) return false;

  return octets.every((octet) => {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(octet)) return false;
    const numeric = Number(octet);
    return numeric >= 0 && numeric <= 255;
  });
}

function isValidIpv6Address(value: string): boolean {
  if (!value.includes(':') || value.includes('%')) return false;

  const parts = value.split('::');
  if (parts.length > 2) return false;
  const groups = parts.flatMap((part) => part.length > 0 ? part.split(':') : []);
  let groupCount = 0;

  for (const [index, group] of groups.entries()) {
    if (group.includes('.')) {
      if (index !== groups.length - 1 || !isValidIpv4Address(group)) return false;
      groupCount += 2;
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return false;
    groupCount += 1;
  }

  return parts.length === 2 ? groupCount < 8 : groupCount === 8;
}

function normalizeSingleIpAddress(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  if (!candidate || candidate.includes(',')) return null;
  if (isValidIpv4Address(candidate)) return candidate;
  if (isValidIpv6Address(candidate)) return candidate.toLowerCase();
  return null;
}

/**
 * Identidade de rede do cliente para rate limit, auditoria e Turnstile.
 *
 * Fronteira de confiança (docs/contracts/client-ip-trust-boundary.md):
 * somente `cf-connecting-ip` é aceito, porque é o header que a borda
 * Cloudflare sobrescreve com o IP do socket TCP antes de a requisição
 * chegar à função. `x-real-ip` e `x-forwarded-for` NÃO são fallback:
 * sem garantia documentada de que o gateway os sobrescreve, qualquer
 * cliente pode escrevê-los e girar o valor a cada requisição para
 * furar o rate limit por IP e forjar o IP de auditoria. O primeiro
 * item de `x-forwarded-for` é sempre texto do cliente (proxies só
 * anexam à direita) e o último é o proxy mais próximo, não o cliente.
 *
 * Ausente, múltiplo ou inválido => null (fail-closed): rate limit cai
 * no balde compartilhado 'unknown', auditoria grava null e Turnstile
 * vai sem remoteip. Nunca inventar identidade a partir de header que
 * o cliente controla. Apenas um IPv4/IPv6 validado alcança inet.
 */
export function getTrustedClientIp(req: Request): string | null {
  return normalizeSingleIpAddress(req.headers.get('cf-connecting-ip'));
}

function expandIpv6Groups(value: string): number[] | null {
  const [head, tail] = value.split('::');
  const parseSide = (side: string | undefined): number[] | null => {
    if (!side) return [];
    const groups: number[] = [];
    for (const part of side.split(':')) {
      if (part.includes('.')) {
        if (!isValidIpv4Address(part)) return null;
        const octets = part.split('.').map(Number);
        groups.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      } else {
        groups.push(Number.parseInt(part, 16));
      }
    }
    return groups;
  };
  const headGroups = parseSide(head);
  const tailGroups = parseSide(tail);
  if (!headGroups || !tailGroups) return null;
  if (tail === undefined) return headGroups.length === 8 ? headGroups : null;
  const missing = 8 - headGroups.length - tailGroups.length;
  if (missing < 1) return null;
  return [...headGroups, ...Array(missing).fill(0), ...tailGroups];
}

/**
 * Identidade do balde de perimetro. IPv4 vai inteiro; IPv6 vai agregado
 * no /64: o cliente residencial recebe um /64 inteiro e rotacionar o
 * endereco de host dentro dele nao pode criar baldes novos. IPv4-mapeado
 * (::ffff:a.b.c.d) volta a ser o IPv4, para a mesma origem nao ganhar
 * dois baldes conforme a representacao que o proxy entregar.
 */
function getRateLimitIdentifier(req: Request): string {
  const candidate = getTrustedClientIp(req);
  if (!candidate) return 'unknown';
  if (isValidIpv4Address(candidate)) return candidate;

  const groups = expandIpv6Groups(candidate);
  if (!groups) return 'unknown';
  const isV4Mapped =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (isV4Mapped) {
    return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join('.');
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

/**
 * Escopo do balde: a funcao chamada, derivada do caminho
 * (/functions/v1/<funcao>/...). Nenhum chamador precisa declarar nada e
 * nenhum valor do cliente entra no escopo alem do nome da funcao, que o
 * gateway ja resolveu para despachar a requisicao.
 */
export function resolveRateLimitScope(req: Request): string {
  let segments: string[] = [];
  try {
    segments = new URL(req.url).pathname.split('/').filter(Boolean);
  } catch {
    return 'edge';
  }
  const functionsIndex = segments.indexOf('functions');
  const candidate =
    functionsIndex >= 0 && segments[functionsIndex + 1] === 'v1'
      ? segments[functionsIndex + 2]
      : segments.at(-1);
  const scope = candidate?.toLowerCase() ?? '';
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(scope) ? scope : 'edge';
}

/**
 * Rate limit de perimetro compartilhado (modulo unico, baldes por funcao).
 *
 * Compartilhado e o modulo e a politica, nao um contador unico por IP:
 * os limiares declarados sao heterogeneos (login 8/min, webhook 600/min,
 * exportacao 5/h, exclusao de conta 3/24h) e um contador so faria a
 * primeira janela aberta ditar as demais -- 3 requisicoes genericas
 * trancariam a exclusao de conta por 24h, ou uma janela de 24h aberta
 * pela exclusao bloquearia o uso normal do IP depois de 60 contagens.
 * O balde e funcao + limite + janela + IP, entao cada limiar vale sobre
 * o trafego da propria funcao, na propria janela. Um teto global entre
 * funcoes, se um dia for desejado, e um segundo balde declarado a parte
 * (com evidencia de staging para NAT/webhook), nunca este contador.
 *
 * O identificador depende apenas do IP fornecido pela cadeia de proxies
 * confiavel. User-Agent e controlavel pelo cliente e nao participa da
 * chave, evitando que sua simples rotacao contorne o contador. Sem IP
 * valido, o balde 'unknown' e por funcao: anonimo nao ganha chave
 * propria, mas tambem nao tranca as outras funcoes.
 */
export async function rateLimitMiddleware(
  req: Request,
  maxRequests = 100,
  windowMs = 60_000,
  methods?: string,
): Promise<Response | null> {
  const identifier = getRateLimitIdentifier(req);
  const scope = resolveRateLimitScope(req);
  const bucket = `perimeter:${scope}:${maxRequests}:${windowMs}:${identifier}`;
  const responseMethods = methods ?? `${req.method}, OPTIONS`;
  const { allowed, remaining, resetAt } = await checkRateLimit(
    bucket,
    maxRequests,
    windowMs,
  );

  if (allowed) return null;

  const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  return new Response(
    JSON.stringify({ error: 'Rate limit exceeded', retryAfter }),
    {
      status: 429,
      headers: {
        ...getAllSecurityHeaders(responseMethods, req),
        'Retry-After': String(retryAfter),
        'X-RateLimit-Limit': String(
          isValidRateLimitPolicy(maxRequests, windowMs) ? maxRequests : 0,
        ),
        'X-RateLimit-Remaining': String(remaining),
        'X-RateLimit-Reset': String(Math.ceil(resetAt / 1000)),
      },
    },
  );
}

// ══════════════════════════════════════════════════════════════════════════
// INPUT VALIDATION
// ══════════════════════════════════════════════════════════════════════════

export function sanitizeString(input: unknown, maxLength = 1000): string {
  if (typeof input !== 'string') throw new Error('Input must be a string');

  let withoutControlChars = '';
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    const isControl = (code >= 0 && code <= 31) || code === 127;
    if (!isControl) withoutControlChars += input.charAt(index);
  }

  return withoutControlChars.trim().slice(0, maxLength);
}

/**
 * Formato canônico de UUID (decisão 2026-12-14, espelho de
 * `src/shared/utils/validation.ts`): hex hifenizado 8-4-4-4-12 de qualquer
 * versão/variante — o Postgres aceita e há IDs semeados fora de v1-v5 —,
 * rejeitando nil e max reservados, que não são IDs reais. Código novo
 * importa `isValidUUID`/`UUID_REGEX` daqui; não cola regex inline nova
 * (ratchet `tests/architecture/uuid-regex-variants-ratchet.test.ts`).
 */
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const MAX_UUID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

export function isValidUUID(uuid: unknown): uuid is string {
  if (typeof uuid !== 'string' || !UUID_REGEX.test(uuid)) return false;
  const normalized = uuid.toLowerCase();
  return normalized !== NIL_UUID && normalized !== MAX_UUID;
}

export function isValidEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export function validateSchema<T>(
  data: unknown,
  schema: Record<string, (value: unknown) => boolean>,
): { valid: boolean; errors: string[]; data?: T } {
  const errors: string[] = [];

  if (typeof data !== 'object' || data === null) {
    return { valid: false, errors: ['Data must be an object'] };
  }

  const obj = data as Record<string, unknown>;
  for (const [key, validator] of Object.entries(schema)) {
    if (!validator(Reflect.get(obj, key))) {
      errors.push(`Invalid value for field: ${key}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    data: errors.length === 0 ? (data as T) : undefined,
  };
}

// ══════════════════════════════════════════════════════════════════════════
// ERROR HANDLING
// ══════════════════════════════════════════════════════════════════════════

export function errorResponse(
  message: string,
  status = 500,
  logDetails?: unknown,
  req?: Request,
  methods = 'POST, OPTIONS',
): Response {
  if (logDetails) console.error('[Error]', message, logDetails);

  const clientMessage = status >= 500 ? 'Internal server error' : message;
  return new Response(JSON.stringify({ error: clientMessage }), {
    status,
    headers: getAllSecurityHeaders(methods, req),
  });
}

export async function safeHandler<T>(
  handler: () => Promise<T>,
  errorMessage = 'Operation failed',
): Promise<{ success: boolean; data?: T; error?: string }> {
  try {
    const data = await handler();
    return { success: true, data };
  } catch (error) {
    console.error('[SafeHandler]', errorMessage, error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════
// AUDIT LOGGING
// ══════════════════════════════════════════════════════════════════════════

export interface AuditLogEntry {
  timestamp: string;
  userId?: string;
  action: string;
  resource: string;
  status: 'success' | 'failure';
  details?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string;
}

export function auditLog(entry: AuditLogEntry): void {
  const logEntry = {
    ...entry,
    timestamp: entry.timestamp || new Date().toISOString(),
  };

  console.log('[AUDIT]', JSON.stringify(logEntry));

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return;

  // Authorization Bearer service_role e obrigatorio: so apikey autentica
  // como anon no PostgREST e a RLS de function_audit rejeita o insert.
  const persist = fetchWithoutRedirect(
    `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/function_audit`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        function_name: logEntry.resource,
        user_id: logEntry.userId ?? null,
        input: {
          action: logEntry.action,
          details: logEntry.details ?? null,
        },
        output: { status: logEntry.status },
        success: logEntry.status === 'success',
        ip_address: logEntry.ip ?? null,
        user_agent: logEntry.userAgent ?? null,
      }),
    },
    fetch,
    { timeoutMs: 5_000 },
  )
    .then((response) => {
      if (!response.ok) {
        console.error(
          `[AUDIT] Falha ao persistir no banco: HTTP ${response.status}`,
        );
      }
    })
    .catch((error) => {
      console.error('[AUDIT] Falha ao persistir no banco:', error);
    });

  // Sem waitUntil o isolate pode encerrar ao responder e a auditoria
  // some em silencio; registrar a promessa mantem a funcao viva ate o fim.
  // @ts-ignore EdgeRuntime is available in Supabase Edge Functions.
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(persist);
}

export function getAuditInfo(
  req: Request,
): Pick<AuditLogEntry, 'ip' | 'userAgent'> {
  return {
    ip: getTrustedClientIp(req),
    userAgent: req.headers.get('user-agent') || 'unknown',
  };
}
