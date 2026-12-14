import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { messagingRoutes } from "@/core/messaging/routes/messagingRoutes";

const AUTH_REQUIRED_RUNTIME_PREFIXES = [
  ACCOUNT_PATHS.home,
  messagingRoutes.inbox(),
  "/central",
] as const;

const AUTH_REQUIRED_RUNTIME_EXACT_PATHS = new Set<string>([
  "/notificacoes",
  "/settings/email-logs",
  "/empresas/cadastrar",
]);

function normalizePathname(pathname: string): string {
  if (pathname === "/") return pathname;
  return pathname.replace(/\/+$/, "");
}

function isSameOrDescendantPath(pathname: string, basePath: string): boolean {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

/**
 * Bootstrap hint for routes that are already protected by their canonical
 * route guards.
 *
 * This is not an authorization boundary. ProtectedRoute/CentralAccessGuard
 * remain the final authority. The sole purpose of this matcher is to let an
 * anonymous browser resolve to Login before downloading profile/territory
 * runtime that cannot be used without an authenticated session.
 *
 * A missing entry here degrades only startup performance: the canonical guard
 * still runs later and remains fail-closed.
 */
export function requiresPreContextAuthentication(pathname: string): boolean {
  const normalized = normalizePathname(pathname);

  if (AUTH_REQUIRED_RUNTIME_EXACT_PATHS.has(normalized)) {
    return true;
  }

  return AUTH_REQUIRED_RUNTIME_PREFIXES.some((basePath) =>
    isSameOrDescendantPath(normalized, basePath),
  );
}

const PUBLIC_RUNTIME_EXACT_PATHS = new Set<string>([
  "/",
  "/como-funciona",
  "/sobre",
  "/contato",
  "/termos",
  "/privacidade",
  "/dpo",
  "/status",
  "/servicos",
  "/comercio",
  "/gastronomia",
  "/agenda",
  "/cultura",
  "/populacao",
  "/oportunidades",
  "/home-nordeste",
]);

/**
 * Pagina de um estabelecimento do portal: `/gastronomia/:slug`, com UM
 * segmento depois da area. E o unico descendente publico da gastronomia —
 * qualquer caminho mais fundo nao e rota do portal.
 */
function isPortalRestaurantPath(normalized: string): boolean {
  if (!normalized.startsWith("/gastronomia/")) return false;
  const slug = normalized.slice("/gastronomia/".length);
  return slug.length > 0 && !slug.includes("/");
}

/**
 * Superficies publicas que nao consomem perfil/territorio contextual.
 * A home do Complexo e as institucionais so leem sessao sob demanda
 * (useIsAuthenticated); faze-las esperar o chunk de perfil/territorio
 * deixava a raiz em fallback vazio (onda 175). Areas espelham AREAS em
 * pages/nordeste/areas.ts (importar de la inverteria routing -> pages).
 *
 * Os descendentes aceitos sao apenas os que o portal realmente roteia:
 * `/gastronomia/:slug` (um segmento) e o prefixo legado `/home-nordeste/*`,
 * que o AppRoutes sempre redireciona antes de qualquer arvore de layout.
 * Um prefixo aberto em `/gastronomia/` classificava a URL aposentada
 * module-first `/gastronomia/:state/:city` como superficie enxuta: ela nao
 * casa com a rota do portal, cai na arvore AppLayout — que exige sessao
 * (BottomNav -> useSessionContext) — e quebrava no ErrorBoundary em vez de
 * responder o 404 canonico das demais URLs aposentadas.
 */
export function isPublicRuntimeRoute(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  if (PUBLIC_RUNTIME_EXACT_PATHS.has(normalized)) return true;
  return (
    isPortalRestaurantPath(normalized) ||
    normalized.startsWith("/home-nordeste/")
  );
}
