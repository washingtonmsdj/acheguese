import { isProductModuleEnabled } from "@/app/config/lifecycleRegistry";
import type { ProductModuleKey } from "@/app/config/productModuleRegistry";
import {
  APP_MODULE_SLUGS,
  getAppModuleSlugFromPath,
  type AppModuleSlug,
} from "@/shared/config/moduleSlugs";

export interface TerritorialSeoPolicy {
  canonicalPath: string;
  robots: string;
}

const PUBLIC_ROBOTS =
  "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
const PAUSED_MODULE_ROBOTS = "noindex, follow";
const OPERATIONAL_ROBOTS = "noindex, nofollow";

/**
 * Subsuperficies operacionais da mobilidade (painel do passageiro, do
 * motorista e do motoboy, busca em andamento, historico pessoal e contatos
 * de emergencia). Sao telas logadas com dados pessoais/operacionais: nunca
 * indexam, nem quando o dono ativar o modulo — a landing publica do modulo
 * segue o gate de lifecycle, estas nao. Vale para qualquer segmento que
 * apareca depois do slug do modulo no caminho.
 */
const MOBILITY_OPERATIONAL_SEGMENTS: ReadonlySet<string> = new Set([
  "passageiro",
  "motorista",
  "motoboy",
  "buscando",
  "historico",
  "contatos-emergencia",
]);

function hasMobilityOperationalSegment(canonicalPath: string): boolean {
  const segments = canonicalPath.split("/").filter(Boolean);
  const moduleIndex = segments.indexOf(APP_MODULE_SLUGS.mobility);
  if (moduleIndex < 0) return false;
  return segments
    .slice(moduleIndex + 1)
    .some((segment) => MOBILITY_OPERATIONAL_SEGMENTS.has(segment));
}

/**
 * Slug territorial -> módulo de produto dono da superfície. Slugs sem dono
 * aqui (mapa, perto-de-mim, busca, ranking) são capacidades horizontais
 * ativas e seguem indexáveis. Subsuperfícies da comunidade herdam o módulo
 * comunidade.
 */
const MODULE_SLUG_TO_PRODUCT_MODULE: Partial<
  Record<AppModuleSlug, ProductModuleKey>
> = {
  [APP_MODULE_SLUGS.community]: "community",
  [APP_MODULE_SLUGS.communityAlerts]: "communityAlerts",
  [APP_MODULE_SLUGS.communityIssues]: "communityIssues",
  [APP_MODULE_SLUGS.communityGroups]: "community",
  [APP_MODULE_SLUGS.communityRecommendations]: "community",
  [APP_MODULE_SLUGS.communityLostFound]: "communityLostFound",
  [APP_MODULE_SLUGS.business]: "business",
  [APP_MODULE_SLUGS.services]: "services",
  [APP_MODULE_SLUGS.classifieds]: "classifieds",
  [APP_MODULE_SLUGS.events]: "events",
  [APP_MODULE_SLUGS.jobs]: "jobs",
  [APP_MODULE_SLUGS.gastronomy]: "gastronomy",
  [APP_MODULE_SLUGS.touristPoints]: "touristPoints",
  [APP_MODULE_SLUGS.mobility]: "mobility",
  [APP_MODULE_SLUGS.education]: "education",
};

/**
 * Robots for standalone module pages (detail/list outside the territorial
 * layout): same lifecycle gate as sitemap/territorial policy. Paused module
 * or entity-level noindex (ended event, inactive listing) wins; activating
 * the module in the registry restores index without an SEO edit.
 */
export function moduleSeoRobots(
  module: ProductModuleKey,
  entityNoIndex = false,
  activeRobots?: string,
): string {
  return entityNoIndex || !isProductModuleEnabled(module)
    ? PAUSED_MODULE_ROBOTS
    : (activeRobots ?? PUBLIC_ROBOTS);
}

function normalizePathname(pathname: string): string {
  const clean = pathname.split(/[?#]/, 1)[0] ?? "/";
  if (clean === "/") return "/";
  return clean.replace(/\/+$/, "") || "/";
}

/**
 * SEO follows the same territory-first routing contract as the runtime.
 *
 * Public territory/module/entity pages are self-canonical. Robots follow
 * the same lifecycle gate as the sitemap: a paused product module is
 * noindex (banner/placeholder inside the territorial layout must not be
 * indexed as if launched) and becomes indexable automatically when the
 * owner activates it in the registry — no SEO edit needed at launch.
 * Community stays covered by this rule while paused. Retired
 * module-first URLs are not canonicalized here: they are outside the active
 * route graph and must fall through to 404. Mobility operational
 * sub-surfaces (passageiro/motorista/motoboy/buscando/historico/
 * contatos-emergencia) are the exception to the lifecycle gate: they are
 * logged-in personal surfaces and stay noindex, nofollow even after the
 * module is activated.
 */
export function resolveSeoPolicy(pathname: string): TerritorialSeoPolicy {
  const canonicalPath = normalizePathname(pathname);
  if (hasMobilityOperationalSegment(canonicalPath)) {
    return { canonicalPath, robots: OPERATIONAL_ROBOTS };
  }
  const moduleSlug = getAppModuleSlugFromPath(canonicalPath);

  const productModule = moduleSlug
    ? MODULE_SLUG_TO_PRODUCT_MODULE[moduleSlug]
    : undefined;
  return {
    canonicalPath,
    robots: productModule ? moduleSeoRobots(productModule) : PUBLIC_ROBOTS,
  };
}
