function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isLowercaseLetter(code: number): boolean {
  return code >= 97 && code <= 122;
}

function isUppercaseLetter(code: number): boolean {
  return code >= 65 && code <= 90;
}

export function isSafePublicUrlSegment(value: string): boolean {
  if (!value || value[0] === '-' || value[value.length - 1] === '-') return false;

  let previousWasHyphen = false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    const isHyphen = code === 45;

    if (isHyphen) {
      if (previousWasHyphen) return false;
      previousWasHyphen = true;
      continue;
    }

    if (!isLowercaseLetter(code) && !isDigit(code)) return false;
    previousWasHyphen = false;
  }

  return true;
}

export function isSafePublicId(value: string): boolean {
  if (!value) return false;

  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    const isSafeSeparator = code === 45 || code === 95;

    if (!isLowercaseLetter(code) && !isUppercaseLetter(code) && !isDigit(code) && !isSafeSeparator) {
      return false;
    }
  }

  return true;
}

export function isCountryCode(value: string): boolean {
  if (value.length !== 2) return false;
  return isLowercaseLetter(value.charCodeAt(0)) && isLowercaseLetter(value.charCodeAt(1));
}

export function isCommaSeparatedCountryCodes(value: string): boolean {
  const codes = value.split(',');
  return codes.length > 0 && codes.every(isCountryCode);
}

export function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) {
    end -= 1;
  }

  return value.slice(0, end);
}

const BLOCKED_PUBLIC_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.lan',
  '.corp',
];

/**
 * Host que nunca é upstream público legítimo: loopback, sufixos só de rede
 * interna e IP literal (v4/v6, incl. privado/link-local/metadata e formas
 * exóticas que o parser de URL normaliza para v4). Upstream de verdade tem
 * hostname público.
 */
export function isBlockedPublicHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/, '');
  if (!normalized || normalized === 'localhost') return true;
  if (BLOCKED_PUBLIC_HOST_SUFFIXES.some((suffix) => normalized.endsWith(suffix))) return true;
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(normalized)) return true;
  if (normalized.includes(':')) return true; // IPv6 literal (hostname sem [])
  return false;
}

/**
 * Base de upstream vinda de env (Nominatim, roteamento comercial): fail-closed.
 * Só HTTPS público, sem credencial embutida, sem porta fora da padrão (vetor
 * de scan interno), sem query/fragmento e sem host interno/IP literal. Erro
 * de configuração vira falha explícita, nunca fetch para dentro da rede.
 */
export function requirePublicHttpsBaseUrl(value: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid URL`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} must use https`);
  }
  if (parsed.username || parsed.password || parsed.hash || parsed.search) {
    throw new Error(`${label} must not contain credentials, query or fragments`);
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    throw new Error(`${label} must not use a non-standard port`);
  }
  if (isBlockedPublicHost(parsed.hostname)) {
    throw new Error(`${label} must point to a public hostname`);
  }

  return trimTrailingSlashes(`${parsed.origin}${parsed.pathname}`);
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Fetch para upstream fixo que NÃO segue redirect: API pública legítima
 * responde direto; 3xx aqui é misconfiguração ou tentativa de empurrar o
 * fetch para outro host (SSRF por redirect) e falha fechado.
 */
export async function fetchWithoutRedirect(
  url: string,
  init: RequestInit = {},
  fetchFn: typeof fetch = fetch,
  options: { timeoutMs?: number } = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs;
  const signal = timeoutMs === undefined
    ? init.signal
    : init.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs);
  const response = await fetchFn(url, { ...init, redirect: 'manual', signal });
  if (REDIRECT_STATUSES.has(response.status)) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('Upstream redirect refused');
  }
  return response;
}

/**
 * Lê o corpo de upstream fixo com teto de bytes (fail-closed): resposta
 * gigante/comprometida não vira OOM da edge function. Estourou o teto,
 * cancela o stream e lança — nunca devolve corpo truncado como se fosse
 * válido.
 */
export async function readResponseBytesWithLimit(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('Upstream response too large');
  }
  if (!response.body) return new Uint8Array(0);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error('Upstream response too large');
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number,
): Promise<string> {
  return new TextDecoder().decode(
    await readResponseBytesWithLimit(response, maxBytes),
  );
}

export async function readResponseJsonWithLimit<T = unknown>(
  response: Response,
  maxBytes: number,
): Promise<T> {
  return JSON.parse(await readResponseTextWithLimit(response, maxBytes)) as T;
}
