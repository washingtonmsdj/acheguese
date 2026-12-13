/**
 * Fetch das chamadas do cliente Supabase DENTRO das Edge Functions
 * (onda 24): prazo declarado por construção, como a fábrica do cliente
 * web (ondas 21/23), mas server-side.
 *
 * Antes desta onda, os 66 `createClient` das functions (fora a fixture
 * de CI, que já tinha fetch limitado próprio) nasciam sem `global.fetch`:
 * valia o fetch cru do Deno, sem prazo nenhum — uma chamada PostgREST/
 * Auth/Storage pendurada queimava o relógio inteiro da function até a
 * plataforma matar, sem erro útil e sem liberar a execução.
 *
 * Desenho:
 * - Toda chamada ganha `AbortSignal.timeout` combinado com o signal do
 *   chamador via `AbortSignal.any` (mesmo desenho das ondas 17/20/21).
 * - Transferência de objeto do Storage (`/storage/v1/object/`, `render`
 *   e o endpoint resumable) move megabytes (media-assets, tryon) e ganha
 *   o teto de transferência; o resto (REST/Auth/RPC/Functions) é chamada
 *   curta e fica no teto comum, bem abaixo do relógio da plataforma.
 * - `withServerSupabaseFetch` é o ÚNICO caminho sancionado de montar as
 *   opções do cliente: ele injeta o fetch limitado preservando `auth`,
 *   `global.headers` e demais opções do chamador, e RECUSA options que
 *   já tragam `global.fetch` — fetch declarado à mão fora daqui é
 *   exatamente a classe que esta onda fecha (a exceção provada é a
 *   fixture de CI, que não usa este helper de propósito).
 */

export const SERVER_SUPABASE_FETCH_TIMEOUT_MS = 30_000;
export const SERVER_SUPABASE_STORAGE_TIMEOUT_MS = 120_000;

const STORAGE_TRANSFER_MARKERS = [
  "/storage/v1/object/",
  "/storage/v1/render/",
  "/storage/v1/upload/resumable",
] as const;

function resolveFetchInputUrl(input: unknown): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  if (typeof Request !== "undefined" && input instanceof Request) return input.url;
  return "";
}

export function isServerStorageTransferUrl(url: string): boolean {
  return STORAGE_TRANSFER_MARKERS.some((marker) => url.includes(marker));
}

function assertValidTimeoutMs(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive finite number of milliseconds`);
  }
}

export interface ServerSupabaseFetchOptions {
  timeoutMs?: number;
  storageTimeoutMs?: number;
  fetchFn?: typeof fetch;
}

export function createServerSupabaseFetch(
  options: ServerSupabaseFetchOptions = {},
): typeof fetch {
  const timeoutMs = options.timeoutMs ?? SERVER_SUPABASE_FETCH_TIMEOUT_MS;
  const storageTimeoutMs =
    options.storageTimeoutMs ?? SERVER_SUPABASE_STORAGE_TIMEOUT_MS;
  assertValidTimeoutMs(timeoutMs, "timeoutMs");
  assertValidTimeoutMs(storageTimeoutMs, "storageTimeoutMs");
  const baseFetch = options.fetchFn ?? fetch;

  const boundedFetch = (async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    const url = resolveFetchInputUrl(input);
    const limitMs = isServerStorageTransferUrl(url) ? storageTimeoutMs : timeoutMs;
    const callerSignal =
      init?.signal ??
      (typeof Request !== "undefined" && input instanceof Request
        ? input.signal
        : undefined);
    const signal = callerSignal
      ? AbortSignal.any([callerSignal, AbortSignal.timeout(limitMs)])
      : AbortSignal.timeout(limitMs);
    return baseFetch(input, { ...init, signal });
  }) as typeof fetch;

  return boundedFetch;
}

/** Instância padrão: prazo por construção para todo cliente server-side. */
export const serverSupabaseFetch: typeof fetch = createServerSupabaseFetch();

interface ServerSupabaseGlobalOptions {
  headers?: Record<string, string>;
  fetch?: typeof fetch;
  [key: string]: unknown;
}

interface ServerSupabaseClientOptions {
  global?: ServerSupabaseGlobalOptions;
  [key: string]: unknown;
}

/**
 * Devolve as opções do `createClient` com o fetch limitado injetado em
 * `global.fetch`, preservando o restante (auth, headers, realtime...).
 * Recusa options com `global.fetch` já declarado: quem precisa de um
 * fetch próprio prova o prazo dele na própria superfície (fixture de
 * CI) e não passa por aqui.
 */
export function withServerSupabaseFetch<T extends ServerSupabaseClientOptions>(
  options?: T,
): T & { global: { fetch: typeof fetch } } {
  if (options?.global?.fetch) {
    throw new Error(
      "global.fetch already declared: use the bounded server Supabase fetch or prove the custom fetch deadline at its own surface",
    );
  }
  return {
    ...(options ?? ({} as T)),
    global: {
      ...(options?.global ?? {}),
      fetch: serverSupabaseFetch,
    },
  } as T & { global: { fetch: typeof fetch } };
}
