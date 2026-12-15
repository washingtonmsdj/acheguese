import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("public root production bundle analysis", () => {
  it("emits a Vite manifest only when bundle analysis is requested", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain("const shouldAnalyzeBundle");
    expect(vite).toContain("manifest: shouldAnalyzeBundle");
    expect(vite).toContain("rollup-plugin-visualizer");
    // Analise e artefato interno: stats fora do dist publicavel e build
    // de analise isolado em .bundle-analysis/dist (nunca dist/stats.html,
    // que a Vercel serviria em /stats.html).
    expect(vite).toContain('filename: "./.bundle-analysis/stats.html"');
    expect(vite).not.toContain('"./dist/stats.html"');
    expect(vite).toContain(
      'outDir: shouldAnalyzeBundle ? ".bundle-analysis/dist" : "dist"',
    );
    expect(vite).toContain('process.env.VERCEL === "1"');
  });

  it("reports landing bootstrap and every deferred heavy runtime separately", () => {
    const reporter = read("tools/performance/report-root-bundle.mjs");

    expect(reporter).toContain('path.join(ROOT, ".bundle-analysis")');
    expect(reporter).toContain('path.join(DIST, ".vite", "manifest.json")');
    expect(reporter).toContain("gzipSync");
    expect(reporter).toContain("brotliCompressSync");
    expect(reporter).toContain('"initial-bootstrap"');
    expect(reporter).toContain('"routed-app-runtime"');
    expect(reporter).toContain('"territory-map-runtime"');
    expect(reporter).toContain('"passive-map-runtime"');
    expect(reporter).toContain('"maplibre-engine"');
    expect(reporter).toContain('"official-boundary"');
    expect(reporter).toContain("root-bundle-report.json");
    expect(reporter).toContain("GITHUB_STEP_SUMMARY");
  });

  it("fails analysis if routed, map, boundary or Sentry runtimes leak into landing bootstrap", () => {
    const reporter = read("tools/performance/report-root-bundle.mjs");

    expect(reporter).toContain("routedAppRuntimeDeferredFromLandingBootstrap");
    expect(reporter).toContain("mapRuntimeDeferredFromLandingBootstrap");
    expect(reporter).toContain("passiveMapDeferredFromLandingBootstrap");
    expect(reporter).toContain("fullMapRuntimeDeferredFromLandingBootstrap");
    expect(reporter).toContain("mapLibreDeferredFromLandingBootstrap");
    expect(reporter).toContain("officialBoundaryDeferredFromLandingBootstrap");
    expect(reporter).toContain("sentryDeferredFromLandingBootstrap");
    expect(reporter).toContain("initialManifestKeys");
    expect(reporter).toContain("failedInvariants");
    expect(reporter).toContain("process.exitCode = 1");
  });

  it("keeps root source free of eager map and routed runtimes", () => {
    const entry = read("src/app/pages/TerritoryEntryPage.tsx");
    const runtime = read("src/app/components/AppRuntime.tsx");
    const main = read("src/main.tsx");

    expect(entry).not.toContain("<TerritoryEntryMap");
    expect(entry).not.toContain("maplibre-gl");
    expect(runtime).toContain('import("@/app/components/RoutedAppRuntime")');
    expect(runtime).not.toContain("scheduleAfterPublicRootMap");
    expect(main).not.toContain("DEFAULT_TILE_STYLE");
    expect(main).not.toContain("OPENFREEMAP_TILEJSON_URL");
    expect(main).not.toContain("data-entry-map-style-preload");
    expect(main).not.toContain("data-entry-map-tilejson-preload");
  });

  it("runs production build analysis inside exact-SHA heavy certification", () => {
    const workflow = read(".github/workflows/certify-heavy.yml");

    expect(workflow).toContain("Build production bundle with analysis manifest");
    expect(workflow).toContain('ANALYZE_BUNDLE: "true"');
    expect(workflow).toContain("run: npm run build");
    expect(workflow).toContain("Report public root bundle sizes");
    expect(workflow).toContain("node tools/performance/report-root-bundle.mjs");
    expect(workflow).toContain(".bundle-analysis/root-bundle-report.json");
    expect(workflow).toContain(".bundle-analysis/stats.html");
    expect(workflow).not.toContain("dist/stats.html");
  });
});
