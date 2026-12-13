import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("anonymous root bootstrap performance", () => {
  it("keeps anonymous consent local without statically importing Supabase", () => {
    const source = read("src/core/privacy/services/ConsentService.ts");

    expect(source).not.toContain(
      'import { supabase } from "@/integrations/supabase"',
    );
    expect(source).not.toContain(
      'import { PrivacyRpcService } from "./PrivacyRpcService"',
    );
    expect(source).toContain('await import("@/integrations/supabase")');
    expect(source).toContain('await import("./PrivacyRpcService")');
    expect(source).toContain("if (!userId) return null");
    expect(source).toContain("if (!input.userId) return");
  });

  it("reads consent identity from SessionState without auth or query runtimes", () => {
    const banner = read("src/app/components/privacy/ConsentBannerContent.tsx");
    const selector = read("src/core/session/hooks/useSessionUserId.ts");

    expect(banner).toContain("useSessionUserId");
    expect(banner).toContain("ConsentService.getExistingConsents");
    expect(banner).toContain("ConsentService.saveConsentPreferences");
    expect(banner).not.toContain("useAuth");
    expect(banner).not.toContain("@tanstack/react-query");
    expect(banner).not.toContain("useToast");
    expect(selector).toContain("SessionState.subscribe");
    expect(selector).toContain("SessionState.getState().user?.id");
    expect(selector).not.toMatch(/^\s*import\s+.*(?:AuthService|SessionService)/m);
  });

  it("loads advanced consent controls only when personalization is requested", () => {
    const banner = read("src/app/components/privacy/ConsentBannerContent.tsx");
    const details = read("src/app/components/privacy/ConsentPreferencesDialog.tsx");

    expect(banner).toContain('import("./ConsentPreferencesDialog")');
    expect(banner).toContain("lazy(loadConsentPreferencesDialog)");
    expect(banner).toContain("showDetails ?");
    expect(banner).not.toContain('from "@/shared/components/ui/dialog"');
    expect(banner).not.toContain('from "@/shared/components/ui/switch"');
    expect(details).toContain('from "@/shared/components/ui/dialog"');
    expect(details).toContain('from "@/shared/components/ui/switch"');
  });

  it("defers last-territory storage hydration until the store is consumed", () => {
    const store = read("src/core/routing/stores/LastTerritoryStore.ts");

    expect(store).toContain("private hydrated = false");
    expect(store).toContain("private hydrate(): void");
    expect(store).toContain("get(): LastTerritory | null {\n    this.hydrate();");
    expect(store).toContain("subscribe(listener: () => void): () => void {\n    this.hydrate();");
    expect(store).not.toContain("constructor()");
  });

  it("renders every route through the unified routed runtime", () => {
    // Merge PC x VM (13/12/2026): a raiz publica enxuta fora do Router foi
    // removida (o portal do Nordeste usa Link/useNavigate). AppRuntime so
    // monta o runtime roteado; providers vivem no FullAppRuntimeShell.
    const runtime = read("src/app/components/AppRuntime.tsx");
    const routedRuntime = read("src/app/components/RoutedAppRuntime.tsx");
    const rootPage = read("src/app/pages/TerritoryEntryPage.tsx");
    const fullShell = read("src/app/components/FullAppRuntimeShell.tsx");

    expect(runtime).toContain('import("@/app/components/RoutedAppRuntime")');
    expect(runtime).toContain("<RoutedAppRuntime />");
    expect(runtime).not.toContain("RootRouteEntry");
    expect(runtime).not.toContain("LeanPublicRoot");
    expect(runtime).not.toContain("PublicRootOverlays");
    expect(runtime).not.toContain("shouldUseLeanPublicRoot");
    expect(runtime).not.toContain('from "react-router-dom"');
    expect(runtime).not.toContain("BrowserRouter");
    expect(runtime).not.toContain("QueryClientProvider");
    expect(runtime).not.toContain("HelmetProvider");
    expect(runtime).not.toContain("AccessibilityProvider");
    expect(runtime).not.toContain('import { AppRoutes }');
    expect(runtime).not.toContain("FullScreenLoader");
    expect(runtime).not.toContain('import { ErrorBoundary }');

    // TerritoryEntryPage permanece no repo (sem ser roteada) e segue sem
    // depender do runtime roteado nem de mapas.
    expect(rootPage).not.toContain('from "react-router-dom"');
    expect(rootPage).not.toContain("<Link");
    expect(rootPage).toContain("const launchBusinessUrl = LAUNCH_URLS.business");
    expect(rootPage).toContain("const launchMapUrl = LAUNCH_URLS.map");
    expect(rootPage).toContain("const launchNearbyUrl = LAUNCH_URLS.nearby");
    expect(rootPage).toContain("const launchSearchUrl = LAUNCH_URLS.search");
    expect(rootPage).not.toContain('href={LAUNCH_URLS.community}');

    expect(routedRuntime).toContain('from "react-router-dom"');
    expect(routedRuntime).toContain("<BrowserRouter>");
    expect(routedRuntime).toContain("<FullAppRuntimeShell");

    expect(fullShell).toContain("QueryClientProvider");
    expect(fullShell).toContain("HelmetProvider");
    expect(fullShell).toContain("AccessibilityProvider");
    expect(fullShell).toContain(
      'from "@/shared/components/errors/ErrorBoundary"',
    );
    expect(fullShell).toContain(
      '<ErrorBoundary onReset={() => window.location.reload()}>',
    );
  });

  it("preserves saved accessibility preferences through the shared provider owner", () => {
    // Merge PC x VM (13/12/2026): quem aplica as preferencias salvas e o
    // AccessibilityProvider (dentro do FullAppRuntimeShell), nao mais a raiz
    // enxuta removida. O modulo de preferencias segue sendo o dono unico.
    const provider = read("src/shared/components/accessibility/AccessibilityProvider.tsx");
    const preferences = read("src/shared/accessibility/preferences.ts");

    expect(provider).toContain("applyAccessibilityPreferences(");
    expect(provider).toContain(
      'from "@/shared/accessibility/preferences"',
    );
    expect(provider).not.toContain("localStorage.getItem");
    expect(provider).not.toContain('"accessibility-high-contrast"');
    expect(provider).not.toContain('"accessibility-font-size"');

    expect(preferences).toContain(
      'highContrast: "accessibility-high-contrast"',
    );
    expect(preferences).toContain('fontSize: "accessibility-font-size"');
    expect(preferences).toContain("export function readAccessibilityPreferences");
    expect(preferences).toContain("export function applyAccessibilityPreferences");
  });

  it("mounts public overlays inside the routed runtime, not the root", () => {
    // Merge PC x VM (13/12/2026): PublicRootOverlays ficou orfao com a
    // remocao da raiz enxuta (arquivo mantido ate decisao de remocao);
    // overlays fluem pelo FullAppRuntimeShell/GlobalOverlays e o banner
    // roteado usa ConsentBannerContent sem duplicar conteudo.
    const runtime = read("src/app/components/AppRuntime.tsx");
    const fullShell = read("src/app/components/FullAppRuntimeShell.tsx");
    const overlays = read("src/app/components/PublicRootOverlays.tsx");
    const routedBanner = read("src/app/components/privacy/ConsentBanner.tsx");
    const bannerContent = read("src/app/components/privacy/ConsentBannerContent.tsx");

    expect(runtime).not.toContain("PublicRootOverlays");
    expect(runtime).not.toContain("shouldMountOverlays");
    expect(fullShell).toContain("GlobalOverlays");

    expect(overlays).toContain("<ConsentBannerContent pathname={pathname} />");
    expect(overlays).not.toContain("BrowserRouter");
    expect(overlays).not.toContain("react-router-dom");
    expect(overlays).not.toContain("<ConsentBanner />");
    expect(overlays).not.toContain("QueryClientProvider");
    expect(overlays).not.toContain("queryClient");
    expect(overlays).not.toContain("<Toaster />");
    expect(overlays).not.toContain("GlobalOverlays");
    expect(overlays).not.toContain("OfflineIndicator");
    expect(overlays).not.toContain("Sonner");

    expect(routedBanner).toContain('from "react-router-dom"');
    expect(routedBanner).toContain("useLocation()");
    expect(routedBanner).toContain("<ConsentBannerContent pathname={pathname} />");
    expect(bannerContent).not.toContain("react-router-dom");
    expect(bannerContent).not.toContain("useLocation");
  });

  it("keeps optional font networking after load and map networking off the shared root", () => {
    const html = read("index.html");
    const main = read("src/main.tsx");

    expect(html).toContain("data-public-font-stylesheet");
    expect(html).toContain("display=optional");
    expect(html).not.toContain('fetchpriority="low"');
    expect(html).not.toContain('rel="preconnect" href="https://fonts.googleapis.com"');
    expect(html).not.toContain('rel="preconnect" href="https://fonts.gstatic.com"');
    expect(html).not.toContain("font-bootstrap.js");
    expect(main).toContain('meta[data-public-font-stylesheet]');
    expect(main).toContain('stylesheet.rel = "stylesheet"');
    expect(main).toContain("deferLoad(loadOptionalFontStylesheet)");
    expect(main).not.toContain("scheduleAfterPublicRootMap(loadOptionalFontStylesheet");
    expect(fs.existsSync(path.join(ROOT, "public/font-bootstrap.js"))).toBe(false);
    expect(html).not.toContain("tiles.openfreemap.org");
    expect(main).not.toContain("DEFAULT_TILE_STYLE");
    expect(main).not.toContain("OPENFREEMAP_TILEJSON_URL");
  });

  it("keeps router, query and state libraries in separate vendor chunks", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain('return "vendor-router"');
    expect(vite).toContain('return "vendor-query"');
    expect(vite).toContain('return "vendor-state"');
    expect(vite).toContain('return "vendor-ui-utils"');
    expect(vite).not.toContain('return "vendor-runtime"');
  });

  it("keeps AdSense slot-driven and entirely off the public bootstrap", () => {
    const html = read("index.html");
    const main = read("src/main.tsx");
    const adsense = read("src/shared/components/advertising/AdSense.tsx");

    expect(html).not.toContain("adsense-bootstrap.js");
    expect(fs.existsSync(path.join(ROOT, "public/adsense-bootstrap.js"))).toBe(false);
    expect(main).not.toContain("adsbygoogle.js");
    expect(main).not.toContain("data-acheguese-adsense");
    expect(main).not.toContain("VITE_ADSENSE_CLIENT_ID");
    expect(main).not.toMatch(/ca-pub-\d{6,}/);

    expect(adsense).toContain("const adsenseScriptPromises = new Map<string, Promise<void>>();");
    expect(adsense).toContain("client = import.meta.env.VITE_ADSENSE_CLIENT_ID");
    expect(adsense).toContain('script.addEventListener("load", handleLoad, { once: true })');
    expect(adsense).toContain("document.head.appendChild(script)");
    expect(adsense).toContain("window.adsbygoogle.push({});");
    expect(adsense).not.toContain("setTimeout(initAd, 100)");
    expect(adsense).not.toMatch(/ca-pub-\d{6,}/);
  });

  it("keeps Web Vitals measurement lightweight and attaches Sentry later", () => {
    const main = read("src/main.tsx");
    const vitals = read("src/shared/utils/webVitals.ts");
    const reporter = read("src/shared/utils/webVitalsSentryReporter.ts");

    expect(vitals).toContain("setWebVitalsReporter");
    expect(vitals).toContain("pendingReports");
    expect(vitals).not.toContain("@/shared/config/sentry.config");
    expect(vitals).not.toContain("@/shared/utils/logger");
    expect(reporter).toContain("addSentryBreadcrumb");
    expect(reporter).toContain("setWebVitalsReporter");
    expect(main).toContain("initializeObservability");
    expect(main).toContain("installWebVitalsSentryReporter");
    expect(main).toContain("deferLoad(initializeObservability)");
    expect(main).not.toContain("scheduleAfterPublicRootMap(initializeObservability");
  });

  it("does not run the obsolete service-worker bootstrap before React", () => {
    const html = read("index.html");

    expect(html).not.toContain("service-worker-bootstrap.js");
    expect(
      fs.existsSync(path.join(ROOT, "public/service-worker-bootstrap.js")),
    ).toBe(false);
  });

  it("keeps MapLibre and full-route services out of the public bootstrap", () => {
    const main = read("src/main.tsx");
    const fullShell = read("src/app/components/FullAppRuntimeShell.tsx");
    const adapterOwner = read("src/core/maps/components/v3/MapLibreAdapter.tsx");
    const passiveRuntime = read("src/core/maps/components/v3/MapLibrePassiveRuntime.tsx");
    const runtimeLoader = read("src/core/maps/runtime/loadMapLibreRuntime.ts");
    const workerRuntime = read("src/core/maps/config/maplibreWorkerRuntime.ts");

    expect(main).not.toContain('from "maplibre-gl"');
    expect(main).not.toContain("CapabilityPreviewService");
    expect(main).not.toContain("setupDefaultProviders");
    expect(main).not.toContain("maplibreWorkerRuntime");

    expect(fullShell).toContain("CapabilityPreviewService");
    expect(fullShell).toContain("setupDefaultProviders");
    expect(fullShell).not.toContain("maplibreWorkerRuntime");
    expect(fullShell).not.toContain("ensureMapLibreWorkerConfigured");

    expect(adapterOwner).toContain("canUsePassiveRuntime");
    expect(adapterOwner).toContain("LazyPassiveMapLibreRuntime");
    expect(adapterOwner).toContain('import("./MapLibrePassiveRuntime")');
    expect(adapterOwner).toContain('import("./MapLibreAdapterRuntime")');
    expect(passiveRuntime).not.toContain("useRobustGeolocation");
    expect(passiveRuntime).not.toContain("useMapClustering");
    expect(runtimeLoader).toContain('import("maplibre-gl")');
    expect(runtimeLoader).toContain("ensureMapLibreWorkerConfigured(runtime.setWorkerUrl)");
    expect(workerRuntime).not.toContain('from "maplibre-gl"');
    expect(workerRuntime).toContain("maplibre-gl-worker.mjs?worker&url");
    expect(workerRuntime).toContain("workerConfigured");
  });
});
