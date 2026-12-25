import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("production sitemap release boundary", () => {
  it("routes Vercel builds through the canonical release runner", () => {
    const vercel = JSON.parse(read("vercel.json")) as { buildCommand?: string };

    expect(vercel.buildCommand).toBe(
      "node tools/release/run-vercel-production-build.mjs",
    );
  });

  it("validates the committed sitemap snapshot before and after the build, without generating it", () => {
    const runner = read("tools/release/run-vercel-production-build.mjs");
    const manifest = JSON.parse(read("tools/release/sitemap-snapshot.json")) as {
      source?: string;
      urlCount?: number;
      files?: Array<{ path: string; sha256: string }>;
    };

    // Decoupled from the territorial data plane (#305): generation happens
    // outside the build via refresh:sitemap-snapshot; the build only
    // validates the versioned snapshot it is about to publish.
    expect(runner).not.toContain('"generate:sitemap"');
    expect(runner).not.toContain('"refresh:sitemap-snapshot"');
    expect(manifest.source).toBe("remote");
    expect(manifest.urlCount).toBeGreaterThan(0);
    expect(manifest.files?.[0]?.path).toBe("public/sitemap.xml");
    expect(manifest.files?.[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);

    const validatePublic = runner.indexOf(
      '["node", ["tools/release/validate-production-sitemap.mjs", "public"]]',
    );
    const build = runner.indexOf('["npm", ["run", "build:vercel"]]');
    const releaseIdentity = runner.indexOf(
      '["node", ["tools/release/generate-release-identity.mjs"]]',
    );
    const validateDist = runner.indexOf(
      '["node", ["tools/release/validate-production-sitemap.mjs", "dist"]]',
    );

    expect(validatePublic).toBeGreaterThanOrEqual(0);
    expect(build).toBeGreaterThan(validatePublic);
    expect(releaseIdentity).toBeGreaterThan(build);
    expect(validateDist).toBeGreaterThan(releaseIdentity);
  });

  it("publishes an uncached Git-backed runtime identity and waits for deployment convergence", () => {
    const releaseIdentity = read("tools/release/release-identity.mjs");
    const generator = read("tools/release/generate-release-identity.mjs");
    const deploymentStatusCheck = read(
      "tools/release/check-production-deployment-status.mjs",
    );
    const waiter = read("tools/release/wait-for-production-release.mjs");
    const workflow = read(".github/workflows/ssot-tests.yml");
    const securityConfig = read("src/shared/config/security.config.ts");
    const vercel = read("vercel.json");

    expect(releaseIdentity).toContain('isSkippableVercelPath');
    expect(releaseIdentity).toContain('["ls-files", "--stage", "-z"]');
    expect(releaseIdentity).toContain('deployFingerprint');
    expect(releaseIdentity).toContain('"exact" : "equivalent"');
    expect(generator).toContain('"dist", "release.json"');
    expect(deploymentStatusCheck).toContain("RELEASE_DEPLOYMENT_STATUS_CONTEXT");
    expect(deploymentStatusCheck).toContain('statusContext =');
    expect(deploymentStatusCheck).toContain('state === "failure" || state === "error"');
    expect(deploymentStatusCheck).toContain('/commits/" + sha + "/status');
    expect(waiter).toContain("classifyReleaseIdentityMatch");
    expect(waiter).toContain('cache: "no-store"');
    expect(workflow).toContain("Check production deployment status");
    expect(workflow).toContain(
      "node tools/release/check-production-deployment-status.mjs",
    );
    expect(workflow).toContain("GITHUB_TOKEN: ${{ github.token }}");
    expect(workflow).toContain("RELEASE_DEPLOYMENT_STATUS_CONTEXT: Vercel");
    expect(workflow).toContain("Wait for deployed runtime identity");
    const deploymentStatusStep = workflow.indexOf(
      "Check production deployment status",
    );
    const releaseIdentityStep = workflow.indexOf(
      "Wait for deployed runtime identity",
    );
    expect(releaseIdentityStep).toBeGreaterThanOrEqual(0);
    expect(deploymentStatusStep).toBeGreaterThan(releaseIdentityStep);
    const providerStep =
      workflow.match(
        /- name: Check production deployment status[\s\S]*?(?=\n      - name:)/,
      )?.[0] ?? "";
    expect(providerStep).toContain(
      "if: steps.release_identity.outputs.mode == 'exact'",
    );
    const normalizedWorkflow = workflow.replace(/\r\n/g, "\n");
    const pushBlock =
      normalizedWorkflow.match(/\n  push:\n[\s\S]*?(?=\n  pull_request:|\nconcurrency:)/)?.[0] ?? "";
    expect(pushBlock).toContain("branches: [main]");
    expect(pushBlock).toContain("paths-ignore:");
    expect(pushBlock).toContain('- "docs/**"');
    expect(pushBlock).toContain('- "**/*.md"');
    expect(workflow).toContain("node tools/release/wait-for-production-release.mjs");
    expect(securityConfig).toContain("RELEASE_IDENTITY");
    expect(securityConfig).toContain("pattern: '/release.json'");
    expect(vercel).toContain('"source": "/release.json"');
    expect(vercel).toContain('"no-cache, no-store, must-revalidate"');
  });

  it("keeps snapshot refresh bounded, remote-only and alarmed outside the build", () => {
    const refresh = read("tools/release/generate-sitemap.ts");
    const generator = read("src/core/routing/seo/generateSitemap.ts");
    const pkg = JSON.parse(read("package.json")) as {
      scripts?: Record<string, string>;
    };

    expect(pkg.scripts?.["refresh:sitemap-snapshot"]).toContain(
      "tools/release/generate-sitemap.ts",
    );
    expect(refresh).toContain("MAX_ATTEMPTS = 3");
    expect(refresh).toContain("requireRemoteSource: !allowFallback");
    expect(refresh).toContain("::error title=Sitemap snapshot refresh::");
    expect(refresh).not.toContain('process.env.VERCEL === "1"');
    expect(generator).toContain("requireRemoteSource");
    expect(generator).toContain("Committed snapshot left untouched");
  });

  it("keeps canonical CI release build aligned with Vercel transient sitemap resilience", () => {
    const workflow = read(".github/workflows/security-check.yml");
    const generator = read("src/core/routing/seo/generateSitemap.ts");

    const preflightStart = workflow.indexOf("release-build-preflight:");
    const preflightEnd = workflow.indexOf(
      "\n  maps-architecture-enforcement:",
      preflightStart,
    );
    const preflight = workflow.slice(preflightStart, preflightEnd);

    expect(preflightStart).toBeGreaterThanOrEqual(0);
    expect(preflightEnd).toBeGreaterThan(preflightStart);
    expect(preflight).toContain("VERCEL_ENV: preview");
    expect(preflight).toContain(
      'SITEMAP_ALLOW_TRANSIENT_SOURCE_FALLBACK: "1"',
    );

    expect(generator).toContain("isTransientSitemapSourceError(error)");
    expect(generator).toContain("!options.allowTransientSourceFallback");
    expect(generator).toContain("throw error");
  });

  it("keeps robots pointing at the same production sitemap origin", () => {
    const robots = read("public/robots.txt");
    const generator = read("tools/release/generate-sitemap.ts");
    const ssot = read("tools/release/non-indexable-routes.mjs");
    const validator = read("tools/release/validate-production-sitemap.mjs");

    // SSOT unica: robots gerado dela, validador importa dela; sem lista
    // divergente nem grupo especifico anulando os Disallow do `*`.
    expect(ssot).toContain('CANONICAL_ORIGIN = "https://acheguese.com.br"');
    expect(robots).toContain("Sitemap: https://acheguese.com.br/sitemap.xml");
    expect(robots).not.toContain("User-agent: Googlebot");
    expect(robots).not.toContain("User-agent: Bingbot");
    expect(validator).toContain('from "./non-indexable-routes.mjs"');
    expect(generator).toContain(
      'const PRODUCTION_SITEMAP_BASE_URL = "https://acheguese.com.br";',
    );
  });

  it("reuses canonical legal paths instead of redefining them in the sitemap", () => {
    const sitemap = read("src/core/routing/seo/generateSitemap.ts");
    const legal = read("src/shared/constants/legal.ts");

    expect(legal).toContain('TERMS_OF_SERVICE_PATH = "/termos"');
    expect(legal).toContain('PRIVACY_POLICY_PATH = "/privacidade"');
    expect(legal).toContain('SUPPORT_PATH = "/contato"');

    expect(sitemap).toContain("TERMS_OF_SERVICE_PATH");
    expect(sitemap).toContain("PRIVACY_POLICY_PATH");
    expect(sitemap).toContain("SUPPORT_PATH");
    expect(sitemap).not.toContain("{ path: '/termos'");
    expect(sitemap).not.toContain("{ path: '/privacidade'");
    expect(sitemap).not.toContain("{ path: '/contato'");
  });

  it("indexes only lifecycle-enabled product surfaces and keeps lifecycle outside core routing", () => {
    const releaseSitemap = read("src/core/routing/seo/generateSitemap.ts");
    const releaseScript = read("tools/release/generate-sitemap.ts");

    expect(releaseSitemap).not.toContain("@/app/config");
    expect(releaseSitemap).not.toContain("isLaunchSurfaceEnabled");
    expect(releaseSitemap).not.toContain("GenerateAndSaveSitemapOptions = {}");
    expect(releaseSitemap).toContain("isSurfaceEnabled(module.surface)");
    expect(releaseSitemap).toContain("isSurfaceEnabled('nearby')");
    expect(releaseSitemap).toContain("APP_MODULE_SLUGS.nearby");

    expect(releaseScript).toContain('import("@/shared/config/lifecycleRegistry")');
    expect(releaseScript).toContain("SitemapSurfaceKey");
    expect(releaseScript).toContain('isProductModuleEnabled(surface)');
    expect(releaseScript).toContain('isPlatformCapabilityEnabled(surface)');
    expect(releaseScript).toContain("isSurfaceEnabled,");

    expect(releaseSitemap).not.toContain("{ path: '/inicio'");
  });

  it("keeps the public Edge endpoint as a thin compatibility redirect to the canonical sitemap", () => {
    const edgeSitemap = read("supabase/functions/sitemap/index.ts");

    expect(edgeSitemap).toContain("new URL('/sitemap.xml'");
    expect(edgeSitemap).toContain("status: 308");
    expect(edgeSitemap).toContain("Location: canonicalSitemapUrl");
    expect(edgeSitemap).toContain("rateLimitMiddleware(req");
    expect(edgeSitemap).not.toContain("createClient");
    expect(edgeSitemap).not.toContain(".from(");
    expect(edgeSitemap).not.toContain("community_public_aliases");
    expect(edgeSitemap).not.toContain("events");
    expect(edgeSitemap).not.toContain("classifieds");
    expect(edgeSitemap).not.toContain("gastronomia");
    expect(edgeSitemap).not.toContain("servicos");
  });
});
