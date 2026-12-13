export const AI_TEXT_REQUEST_LIMITS = {
  maxMessages: 20,
  maxRequestBytes: 60_000,
  maxTokens: 4096,
  maxTemperature: 2,
} as const;

export const AI_VISION_REQUEST_LIMITS = {
  maxImages: 6,
  maxPromptChars: 4000,
  maxImageReferenceChars: 120_000,
  maxRequestBytes: 180_000,
} as const;

export const AI_IMAGE_REQUEST_LIMITS = {
  maxReferenceImages: 4,
  maxPromptChars: 4000,
  maxNegativePromptChars: 2000,
  maxRequestBytes: 120_000,
} as const;

export const AI_RATE_LIMITS = {
  text: { maxRequests: 30, windowMs: 60_000 },
  vision: { maxRequests: 20, windowMs: 60_000 },
  image: { maxRequests: 10, windowMs: 60_000 },
  tryOnGenerate: { maxRequests: 5, windowMs: 60_000 },
} as const;

const ALLOWED_TEXT_MESSAGE_ROLES = new Set(["system", "user", "assistant"]);
// Sufixos que só resolvem dentro da rede local/interna: nunca são CDN pública.
const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan", ".corp"];
// Host de saída do Replicate (imagem gerada): allowlist, não blocklist.
const REPLICATE_IMAGE_HOST = "replicate.delivery";
const ALLOWED_DATA_IMAGE_PATTERN = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([a-z0-9+/=\s]+)$/i;
const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export function jsonByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

export function isAllowedImageReference(value: string): boolean {
  if (value.length > AI_VISION_REQUEST_LIMITS.maxImageReferenceChars) return false;

  if (value.startsWith("data:")) {
    return ALLOWED_DATA_IMAGE_PATTERN.test(value);
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" &&
      // Credencial embutida e porta fora da padrão são vetor clássico de SSRF
      // (scan de porta interna / confusão de host): imagem legítima não usa.
      parsed.username === "" &&
      parsed.password === "" &&
      (parsed.port === "" || parsed.port === "443") &&
      !isBlockedImageHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Imagem gerada pelo Replicate: só o host de entrega dele (e subdomínios).
 * Qualquer outro host — inclusive storage nosso ou CDN qualquer — é recusado,
 * porque quem controla essa URL é a resposta do provedor, não o usuário.
 */
export function isAllowedReplicateImageReference(value: string): boolean {
  if (!isAllowedImageReference(value) || value.startsWith("data:")) return false;

  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/\.$/, "");
    return hostname === REPLICATE_IMAGE_HOST || hostname.endsWith(`.${REPLICATE_IMAGE_HOST}`);
  } catch {
    return false;
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Prazo padrão de cada salto do fetch com redirect revalidado: 30s, o mesmo
 * teto da chamada ao Replicate no tryon-generate. Existe por construção —
 * o chamador pode declarar outro prazo válido, mas nunca fica sem prazo:
 * upstream que aceita a conexão e nunca responde não pendura a function.
 */
export const ALLOWED_REDIRECT_FETCH_TIMEOUT_MS = 30_000;

function resolveRedirectFetchTimeoutMs(timeoutMs: number | undefined): number {
  if (timeoutMs === undefined) return ALLOWED_REDIRECT_FETCH_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("timeoutMs do fetch com redirect deve ser positivo.");
  }
  return timeoutMs;
}

/**
 * Fetch GET que NÃO segue redirect automaticamente: cada salto é resolvido e
 * revalidado pela allowlist antes de ser buscado. Sem isso, uma URL allowlisted
 * (ex.: storage) podia responder 302 para endereço interno/metadata e o fetch
 * padrão seguiria sem nenhuma checagem — SSRF por redirect. Cada salto tem
 * prazo próprio (o signal do chamador combinado com o timeout via
 * AbortSignal.any, mesmo desenho do fetchWithoutRedirect do _shared).
 */
export async function fetchFollowingAllowedRedirects(
  url: string,
  isAllowed: (candidate: string) => boolean,
  init: RequestInit = {},
  fetchFn: typeof fetch = fetch,
  maxRedirects = 3,
  options: { timeoutMs?: number } = {},
): Promise<Response> {
  const timeoutMs = resolveRedirectFetchTimeoutMs(options.timeoutMs);
  let current = url;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isAllowed(current)) {
      throw new Error("URL fora da allowlist recusada antes do fetch.");
    }

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = init.signal
      ? AbortSignal.any([init.signal, timeoutSignal])
      : timeoutSignal;
    const response = await fetchFn(current, { ...init, redirect: "manual", signal });
    if (!REDIRECT_STATUSES.has(response.status)) return response;

    const location = response.headers.get("location");
    if (!location) throw new Error("Redirect sem Location recusado.");
    if (hop === maxRedirects) throw new Error("Redirects demais recusados.");

    // Location pode ser relativa: resolve contra a URL atual e o próximo
    // giro do loop revalida o destino absoluto contra a allowlist.
    current = new URL(location, current).toString();
  }

  throw new Error("Redirects demais recusados.");
}

export function isAllowedTryOnProductImageReference(
  value: string,
  userId: string,
  supabaseUrl: string,
): boolean {
  if (!isAllowedImageReference(value) || value.startsWith("data:")) return false;

  try {
    const parsed = new URL(value);
    const supabaseOrigin = new URL(supabaseUrl).origin;
    const expectedPathPrefix = `/storage/v1/object/public/tryon/${userId}/inputs/`;

    return parsed.origin === supabaseOrigin &&
      parsed.search === "" &&
      parsed.hash === "" &&
      parsed.pathname.startsWith(expectedPathPrefix) &&
      parsed.pathname.length > expectedPathPrefix.length &&
      !parsed.pathname.includes("..");
  } catch {
    return false;
  }
}

export function dataUrlToImageBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const match = dataUrl.match(ALLOWED_DATA_IMAGE_PATTERN);
  if (!match) throw new Error("data URL de imagem invalida");

  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const binary = atob(match[2].replace(/\s/g, ""));
  return {
    bytes: Uint8Array.from(binary, (char) => char.charCodeAt(0)),
    mime,
  };
}

export function hasAllowedTextMessages(messages: unknown[]): boolean {
  return messages.every((message) => {
    if (!message || typeof message !== "object") return false;
    const record = message as Record<string, unknown>;
    return typeof record.role === "string" &&
      ALLOWED_TEXT_MESSAGE_ROLES.has(record.role) &&
      record.content !== undefined;
  });
}

export function hasAllowedToolSchema(schema: unknown): boolean {
  if (schema === undefined) return true;
  if (!schema || typeof schema !== "object") return false;

  const record = schema as Record<string, unknown>;
  return typeof record.name === "string" &&
    TOOL_NAME_PATTERN.test(record.name) &&
    (record.description === undefined || typeof record.description === "string") &&
    !!record.parameters &&
    typeof record.parameters === "object" &&
    !Array.isArray(record.parameters);
}

function isBlockedImageHost(hostname: string): boolean {
  // Ponto final ("localhost.") resolve igual ao nome sem ponto.
  const normalized = hostname.toLowerCase().replace(/\.$/, "");
  if (normalized === "localhost") return true;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => normalized.endsWith(suffix))) return true;

  // IP literal (v4 ou v6) nunca é referência de imagem legítima aqui — CDN e
  // storage têm hostname. Bloquear todo literal fecha de uma vez loopback,
  // privado, link-local/metadata (169.254.169.254), CGNAT, IPv6 ULA/link-local
  // e IPv4-mapeado ([::ffff:7f00:1]), sem depender de tabela de faixas.
  // Formas exóticas (decimal/hex/octal) o parser de URL já normaliza p/ v4.
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(normalized)) return true;
  if (normalized.includes(":")) return true; // IPv6 literal (hostname vem sem [])

  return false;
}
