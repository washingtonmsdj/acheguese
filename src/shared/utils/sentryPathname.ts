/**
 * Sanitização de pathname/URL antes de qualquer envio ao Sentry.
 *
 * Rotas podem carregar token ou id sensível no path (reset de senha,
 * convite, compartilhamento, id de pedido/usuário). O pathname cru nunca
 * deve ir para breadcrumb, mensagem, logger ou evento do SDK: segmentos
 * que parecem token/id viram `:token`/`:id`, query e hash são descartados
 * e slugs comuns de rota (`/ba/salvador/empresas`) são preservados para
 * manter a visibilidade agregada de links quebrados.
 */

const MAX_SEGMENTS = 12;
const MAX_SEGMENT_LENGTH = 64;

/** Segmento anterior que anuncia segredo: o seguinte é sempre redigido. */
const SECRET_INTRODUCERS = new Set([
  "token",
  "access-token",
  "refresh-token",
  "reset",
  "password-reset",
  "redefinir-senha",
  "invite",
  "convite",
  "share",
  "compartilhamento",
  "confirm",
  "confirmacao",
  "verify",
  "verificacao",
  "magic-link",
  "otp",
  "secret",
  "segredo",
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_RE = /^[0-9a-f]+$/i;
const DIGITS_RE = /^\d+$/;
const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function looksLikeToken(segment: string): boolean {
  if (JWT_RE.test(segment) && segment.length >= 24) return true;
  if (segment.includes("@")) return true; // e-mail no path
  if (segment.length > MAX_SEGMENT_LENGTH) return true;
  if (HEX_RE.test(segment) && segment.length >= 16) return true;
  // Base64url longo com mistura de caixa/dígito: token opaco, não slug.
  if (
    segment.length >= 24 &&
    BASE64URL_RE.test(segment) &&
    /[a-z]/.test(segment) &&
    /[A-Z]/.test(segment) &&
    /\d/.test(segment)
  ) {
    return true;
  }
  if (segment.length >= 32 && BASE64URL_RE.test(segment) && /\d/.test(segment)) {
    return true;
  }
  return false;
}

function sanitizeSegment(segment: string, previous: string | undefined): string {
  const decoded = decodeSegment(segment);
  if (previous !== undefined && SECRET_INTRODUCERS.has(previous.toLowerCase())) {
    return ":token";
  }
  if (UUID_RE.test(decoded)) return ":id";
  if (DIGITS_RE.test(decoded)) return ":id";
  if (looksLikeToken(decoded)) return ":token";
  return decoded;
}

/**
 * Normaliza um pathname (ou URL completa) para forma segura de telemetria.
 * Query string e hash são sempre descartados.
 */
export function sanitizePathnameForSentry(input: unknown): string {
  if (typeof input !== "string" || input.trim() === "") return "/";

  let pathname = input.trim();
  try {
    pathname = new URL(pathname).pathname;
  } catch {
    pathname = pathname.split(/[?#]/, 1)[0] ?? "/";
  }

  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return "/";

  const kept = segments.slice(0, MAX_SEGMENTS);
  const sanitized = kept.map((segment, index) =>
    sanitizeSegment(segment, kept[index - 1]),
  );
  if (segments.length > MAX_SEGMENTS) sanitized.push(":more");
  return `/${sanitized.join("/")}`;
}

/** URL segura: origem + pathname sanitizado, sem query/hash. */
export function sanitizeUrlForSentry(input: unknown): string {
  if (typeof input !== "string" || input.trim() === "") return "/";
  try {
    const url = new URL(input.trim());
    return `${url.origin}${sanitizePathnameForSentry(url.pathname)}`;
  } catch {
    return sanitizePathnameForSentry(input);
  }
}

type SentryEventLike = {
  request?: { url?: unknown } & Record<string, unknown>;
  transaction?: unknown;
  breadcrumbs?: Array<{
    message?: unknown;
    data?: Record<string, unknown>;
  }>;
  extra?: Record<string, unknown>;
};

/**
 * Defesa em profundidade no `beforeSend`: o SDK captura URL da requisição,
 * breadcrumbs de navegação (from/to) e nome da transação automaticamente,
 * fora do nosso controle de chamador. Redige tudo que pareça URL/path.
 */
export function scrubSentryEventUrls<T extends SentryEventLike>(event: T): T {
  if (event.request && typeof event.request.url === "string") {
    event.request.url = sanitizeUrlForSentry(event.request.url);
  }
  if (typeof event.transaction === "string" && /^https?:\/\//.test(event.transaction)) {
    event.transaction = sanitizeUrlForSentry(event.transaction);
  } else if (typeof event.transaction === "string" && event.transaction.startsWith("/")) {
    event.transaction = sanitizePathnameForSentry(event.transaction);
  }
  for (const breadcrumb of event.breadcrumbs ?? []) {
    const data = breadcrumb.data;
    if (!data) continue;
    for (const key of ["url", "from", "to", "pathname"] as const) {
      const value = data[key];
      if (typeof value !== "string") continue;
      data[key] = /^https?:\/\//.test(value)
        ? sanitizeUrlForSentry(value)
        : sanitizePathnameForSentry(value);
    }
  }
  if (event.extra && typeof event.extra.pathname === "string") {
    event.extra.pathname = sanitizePathnameForSentry(event.extra.pathname);
  }
  return event;
}
