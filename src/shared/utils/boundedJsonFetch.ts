/**
 * Fetch JSON de serviços externos (geocoding, CEP, geo-IP) sem confiar na
 * resposta: sem credenciais, sem seguir redirect (um 30x de um provedor
 * comprometido não leva o cliente — nem a chave anon/apikey dos headers —
 * para outra origem), timeout próprio e corpo lido por stream com teto.
 * Antes os providers chamavam `fetch(...).json()` cru: corpo gigante ia
 * inteiro para a memória e redirect era seguido por padrão.
 */

export const MAX_EXTERNAL_JSON_BYTES = 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;

export class BoundedJsonFetchError extends Error {
  readonly code: "too_large" | "invalid_json" | "unexpected_content_type";

  constructor(
    code: BoundedJsonFetchError["code"],
    message: string,
  ) {
    super(message);
    this.name = "BoundedJsonFetchError";
    this.code = code;
  }
}

export interface BoundedJsonResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
}

export interface BoundedJsonFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  fetchImpl?: typeof fetch;
  /** Sinal do chamador (ex.: cancelamento de tela), combinado com o timeout. */
  signal?: AbortSignal;
}

export interface BoundedTextResponse {
  ok: boolean;
  status: number;
  text: string | null;
}

async function readBoundedBody(
  url: string,
  options: BoundedJsonFetchOptions,
  acceptContentType: (contentType: string) => boolean,
  kindLabel: string,
): Promise<BoundedTextResponse> {
  const {
    headers,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = MAX_EXTERNAL_JSON_BYTES,
    fetchImpl = fetch,
    signal,
  } = options;

  const response = await fetchImpl(url, {
    headers,
    credentials: "omit",
    redirect: "error",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, status: response.status, text: null };
  }

  const contentType = (response.headers.get("content-type") ?? "")
    .split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (!acceptContentType(contentType ?? "")) {
    await response.body.cancel().catch(() => undefined);
    throw new BoundedJsonFetchError(
      "unexpected_content_type",
      `Resposta ${kindLabel} inesperada de ${new URL(url).host}: ${contentType || "sem content-type"}`,
    );
  }

  const text = await readBoundedResponseText(
    response,
    maxBytes,
    new URL(url).host,
  );

  return { ok: true, status: response.status, text };
}

/**
 * Lê o corpo de uma Response já obtida por stream com teto de bytes —
 * Content-Length declarado acima do teto recusa antes de ler e o estouro
 * durante o stream cancela a leitura. Uma implementação só: é o mesmo
 * núcleo do fetch limitado acima, reutilizado por quem recebe a Response
 * de um POST próprio (ex.: função de auth) e não pode usar o fetch GET
 * daqui. Estouro lança BoundedJsonFetchError("too_large").
 */
export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
  hostLabel = "origem",
): Promise<string> {
  if (!response.body) return "";

  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body.cancel().catch(() => undefined);
    throw new BoundedJsonFetchError(
      "too_large",
      `Resposta de ${hostLabel} excede ${maxBytes} bytes`,
    );
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BoundedJsonFetchError(
        "too_large",
        `Resposta de ${hostLabel} excede ${maxBytes} bytes`,
      );
    }
    chunks.push(value);
  }

  return new TextDecoder().decode(
    chunks.length === 1
      ? chunks[0]
      : (() => {
          const merged = new Uint8Array(total);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          return merged;
        })(),
  );
}

export async function fetchJsonBounded<T>(
  url: string,
  options: BoundedJsonFetchOptions = {},
): Promise<BoundedJsonResponse<T>> {
  const { text, ...rest } = await readBoundedBody(
    url,
    options,
    (contentType) =>
      contentType === "application/json" ||
      contentType === "text/json" ||
      contentType.endsWith("+json"),
    "não-JSON",
  );

  if (!rest.ok || text === null) {
    return { ok: false, status: rest.status, data: null };
  }

  try {
    return { ok: true, status: rest.status, data: JSON.parse(text) as T };
  } catch {
    throw new BoundedJsonFetchError(
      "invalid_json",
      `Resposta JSON inválida de ${new URL(url).host}`,
    );
  }
}

/**
 * Variante texto do fetch limitado — mesma disciplina (sem credenciais,
 * sem redirect, timeout, teto por stream), para APIs que respondem
 * `text/plain` (ex.: HIBP range). Content-type fora de `text/*` é recusado.
 */
export async function fetchTextBounded(
  url: string,
  options: BoundedJsonFetchOptions = {},
): Promise<BoundedTextResponse> {
  return readBoundedBody(
    url,
    options,
    (contentType) => contentType.startsWith("text/"),
    "não-texto",
  );
}
