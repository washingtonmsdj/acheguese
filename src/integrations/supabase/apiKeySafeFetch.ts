type FetchLike = typeof fetch;

function isNewFormatSupabaseApiKey(apiKey: string): boolean {
  return (
    apiKey.startsWith("sb_publishable_") ||
    apiKey.startsWith("sb_secret_")
  );
}

function mergeRequestHeaders(
  input: RequestInfo | URL,
  init?: RequestInit,
): Headers {
  const headers = new Headers();

  if (typeof Request !== "undefined" && input instanceof Request) {
    input.headers.forEach((value, key) => headers.set(key, value));
  }

  new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
  return headers;
}

/**
 * Prazo máximo de uma chamada comum feita pelo cliente Supabase do
 * navegador: PostgREST, Auth e Functions passam todos pelo fetch global do
 * createClient, que é esta fábrica. O objetivo é desligar a chamada
 * pendurada — upstream que aceita a conexão e nunca responde —, não limitar
 * transferência saudável: 120s é folga de sobra para respostas JSON e
 * continua sendo um teto finito e declarado, em vez do teto implícito da
 * plataforma.
 */
export const SUPABASE_CLIENT_FETCH_TIMEOUT_MS = 120_000;

/**
 * Prazo das transferências de objeto do Storage (upload, download e
 * entrega de imagem transformada): são os fluxos de mídia de longa duração
 * do cliente — movem até 10 MB por chamada (teto dos buckets, onda 15) e
 * NÃO têm implementação chunked/resumable no app (todo upload é uma
 * chamada única via MediaService). Nos 120s comuns, um upload legítimo de
 * 10 MB precisaria de ~700 kbps sustentados de uplink; abaixo disso o
 * prazo do cliente abortava a transferência saudável (a ressalva que a
 * onda 21 declarou). 600s cobre 10 MB a ~140 kbps e segue finito e
 * declarado: chamada de Storage pendurada também desliga, só no teto
 * certo pro tamanho que ela move.
 */
export const SUPABASE_STORAGE_TRANSFER_TIMEOUT_MS = 600_000;

function resolveRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  if (typeof Request !== "undefined" && input instanceof Request) {
    return input.url;
  }
  return "";
}

/**
 * Transferência de mídia do Storage = objeto (upload/download, inclusive
 * as variantes pública/assinada), imagem transformada (render) e o
 * endpoint resumable — que o app não usa hoje, mas que, se um dia for
 * adotado, nasce com o prazo de transferência por construção.
 */
function isStorageMediaTransfer(input: RequestInfo | URL): boolean {
  const url = resolveRequestUrl(input);
  return (
    url.includes("/storage/v1/object/") ||
    url.includes("/storage/v1/render/") ||
    url.includes("/storage/v1/upload/resumable")
  );
}

function resolveCallerSignal(
  input: RequestInfo | URL,
  init?: RequestInit,
): AbortSignal | undefined {
  if (init?.signal) return init.signal;
  if (typeof Request !== "undefined" && input instanceof Request) {
    return input.signal;
  }
  return undefined;
}

function withDeadline(
  callerSignal: AbortSignal | undefined,
  timeoutMs: number,
): AbortSignal {
  const deadline = AbortSignal.timeout(timeoutMs);
  return callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
}

/**
 * New-format Supabase API keys are application credentials, not JWTs.
 *
 * Older supabase-js releases can copy the API key into Authorization as a
 * Bearer fallback before a user session exists. Supabase requires new-format
 * keys to travel on the apikey header instead.
 *
 * This adapter removes only that exact API-key Bearer fallback. Real user JWTs,
 * legacy JWT API keys and unrelated Authorization headers are preserved.
 *
 * Every call also gets a deadline by construction (see
 * SUPABASE_CLIENT_FETCH_TIMEOUT_MS), for both key formats: the caller's own
 * signal, when present, keeps working alongside the deadline. Storage media
 * transfers get the longer declared deadline instead
 * (SUPABASE_STORAGE_TRANSFER_TIMEOUT_MS) — see isStorageMediaTransfer.
 */
export function createSupabaseApiKeySafeFetch(
  apiKey: string,
  baseFetch: FetchLike = fetch,
  timeoutMs: number = SUPABASE_CLIENT_FETCH_TIMEOUT_MS,
  storageTimeoutMs: number = SUPABASE_STORAGE_TRANSFER_TIMEOUT_MS,
): FetchLike {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(
      "Prazo do fetch do cliente Supabase inválido: esperado um número positivo de milissegundos.",
    );
  }
  if (!Number.isFinite(storageTimeoutMs) || storageTimeoutMs <= 0) {
    throw new Error(
      "Prazo de transferência do Storage do cliente Supabase inválido: esperado um número positivo de milissegundos.",
    );
  }

  const stripBearerFallback = isNewFormatSupabaseApiKey(apiKey);

  return async (input, init) => {
    const deadlineMs = isStorageMediaTransfer(input)
      ? storageTimeoutMs
      : timeoutMs;
    const signal = withDeadline(resolveCallerSignal(input, init), deadlineMs);

    if (!stripBearerFallback) {
      return baseFetch(input, { ...init, signal });
    }

    const headers = mergeRequestHeaders(input, init);

    if (headers.get("Authorization") === `Bearer ${apiKey}`) {
      headers.delete("Authorization");
    }

    return baseFetch(input, { ...init, headers, signal });
  };
}
