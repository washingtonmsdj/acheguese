/**
 * Route prefetch helper
 *
 * Carrega apenas chunks alcançáveis pelo runtime ativo sob demanda
 * (hover/focus/touch), reduzindo latência percebida no primeiro clique.
 *
 * Lifecycle é resolvido neste boundary de app; loaders não conhecem
 * launchScope nem decidem estado de domínio/capability por conta própria.
 */
import {
  APP_MODULE_SLUGS,
  buildAppModulePath,
  isAppModulePath,
  type AppModuleSlug,
} from "@/shared/config/moduleSlugs";
import {
  isPlatformCapabilityEnabled,
  isProductModuleEnabled,
} from "@/shared/config/lifecycleRegistry";

type PrefetchLifecycleGate = () => boolean;

interface PrefetchEntry {
  slug: AppModuleSlug;
  test: (path: string) => boolean;
  load: () => Promise<unknown>;
  enabled: PrefetchLifecycleGate;
}

const PREFETCHERS: PrefetchEntry[] = [
  {
    slug: APP_MODULE_SLUGS.business,
    test: (path) => isAppModulePath(path, APP_MODULE_SLUGS.business),
    load: () => import("@/app/pages/EmpresasLandingPage"),
    enabled: () => isProductModuleEnabled("business"),
  },
  {
    slug: APP_MODULE_SLUGS.map,
    test: (path) => isAppModulePath(path, APP_MODULE_SLUGS.map),
    load: () => import("@/app/pages/MapaPage"),
    enabled: () => isPlatformCapabilityEnabled("map"),
  },
  {
    slug: APP_MODULE_SLUGS.nearby,
    test: (path) => isAppModulePath(path, APP_MODULE_SLUGS.nearby),
    load: () => import("@/app/pages/NearbyPage"),
    enabled: () => isPlatformCapabilityEnabled("nearby"),
  },
  {
    slug: APP_MODULE_SLUGS.search,
    test: (path) => isAppModulePath(path, APP_MODULE_SLUGS.search),
    load: () => import("@/app/pages/BuscaPage"),
    enabled: () => isPlatformCapabilityEnabled("search"),
  },
];

// Dedupe pela superfície, não pela grafia do href: /empresas,
// /empresas/#lista e a variante territorial apontam para o mesmo chunk.
const prefetchedSurfaces = new Set<AppModuleSlug>();
let idleWarmupScheduled = false;

const IDLE_WARMUP_ROUTES: Array<{
  href: string;
  enabled: PrefetchLifecycleGate;
}> = [
  {
    href: buildAppModulePath(APP_MODULE_SLUGS.business),
    enabled: () => isProductModuleEnabled("business"),
  },
  {
    href: buildAppModulePath(APP_MODULE_SLUGS.map),
    enabled: () => isPlatformCapabilityEnabled("map"),
  },
  {
    href: buildAppModulePath(APP_MODULE_SLUGS.nearby),
    enabled: () => isPlatformCapabilityEnabled("nearby"),
  },
  {
    href: buildAppModulePath(APP_MODULE_SLUGS.search),
    enabled: () => isPlatformCapabilityEnabled("search"),
  },
];

export function getActiveWarmupHrefs(): string[] {
  return IDLE_WARMUP_ROUTES.filter((entry) => entry.enabled()).map(
    (entry) => entry.href,
  );
}

/** Query e hash não fazem parte da rota: /empresas#lista é /empresas. */
export function normalizePrefetchPath(href: string): string {
  return href.trim().split(/[?#]/, 1)[0].trim();
}

export function getPrefetchSurfaceForHref(
  href: string,
): AppModuleSlug | null {
  const path = normalizePrefetchPath(href);
  if (!path) return null;

  const candidate = PREFETCHERS.find(
    (entry) => entry.test(path) && entry.enabled(),
  );
  return candidate?.slug ?? null;
}

export function prefetchRouteByHref(href: string): void {
  const surface = getPrefetchSurfaceForHref(href);
  if (!surface || prefetchedSurfaces.has(surface)) return;

  const candidate = PREFETCHERS.find((entry) => entry.slug === surface);
  if (!candidate) return;

  prefetchedSurfaces.add(surface);
  void candidate.load().catch(() => {
    prefetchedSurfaces.delete(surface);
  });
}

function runIdle(callback: () => void): void {
  if (typeof window === "undefined") return;

  if ("requestIdleCallback" in window) {
    (
      window as Window & {
        requestIdleCallback: (
          cb: () => void,
          opts?: { timeout: number },
        ) => number;
      }
    ).requestIdleCallback(callback, { timeout: 1200 });
    return;
  }

  globalThis.setTimeout(callback, 350);
}

/**
 * Aquece em idle somente as superfícies do MVP ativo.
 * Deve rodar uma única vez por sessão.
 */
export function scheduleIdleRouteWarmup(): void {
  if (idleWarmupScheduled) return;
  idleWarmupScheduled = true;

  runIdle(() => {
    getActiveWarmupHrefs().forEach((href) => prefetchRouteByHref(href));
  });
}
