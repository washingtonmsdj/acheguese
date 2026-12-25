import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

const PUBLIC_PAGES: ReadonlyArray<readonly [string, string]> = [
  ["src/app/pages/AboutPage.tsx", "/sobre"],
  ["src/app/pages/ComoFuncionaPage.tsx", "/como-funciona"],
  ["src/app/pages/ContactPage.tsx", "/contato"],
  ["src/app/pages/DPOContactPage.tsx", "/dpo"],
  ["src/app/pages/PrivacidadePage.tsx", "/privacidade"],
  ["src/app/pages/TermosPage.tsx", "/termos"],
];

const NOINDEX_PAGES = [
  "src/app/pages/NotFound.tsx",
  "src/app/pages/ResetPasswordPage.tsx",
  "src/app/pages/NotificationPreferencesPage.tsx",
  "src/app/pages/PrivacySettingsPage.tsx",
  "src/app/pages/ProfileSettingsPage.tsx",
];

describe("SEO do portal na raiz", () => {
  it("início, áreas e estabelecimento emitem canonical próprio", () => {
    expect(read("src/app/pages/NordesteHomePage.tsx")).toContain(
      "url={NORDESTE_HOME}",
    );
    expect(read("src/app/pages/NordesteAreaPage.tsx")).toContain(
      "url={areaPath(meta.slug)}",
    );
    expect(read("src/app/pages/NordesteRestaurant.tsx")).toContain(
      "url={placePath(place)}",
    );
  });
});

describe("SEO superfícies registry + canonical + noindex (onda 7)", () => {
  it("index.html não tem canonical estático vazando pra toda rota SPA", () => {
    expect(read("index.html")).not.toContain('rel="canonical"');
  });

  it("página pública institucional emite canonical próprio via SEO url", () => {
    for (const [page, url] of PUBLIC_PAGES) {
      expect(read(page), page).toContain(`url="${url}"`);
    }
  });

  it("página privada/auth/404 é noindex", () => {
    for (const page of NOINDEX_PAGES) {
      expect(read(page), page).toContain(
        '<meta name="robots" content="noindex, nofollow" />',
      );
    }
  });

  it("superfícies do sitemap existem no registry e são resolvidas no release", () => {
    const gen = read("src/core/routing/seo/generateSitemap.ts");
    const typeBlock = gen.match(/export type SitemapSurfaceKey =([\s\S]*?);/)?.[1] ?? "";
    const surfaces = [...typeBlock.matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]);
    expect(surfaces.length).toBeGreaterThan(0);

    const productRegistry = read("src/shared/config/productModuleRegistry.ts");
    const capabilityRegistry = read("src/shared/config/platformCapabilityRegistry.ts");
    const release = read("tools/release/generate-sitemap.ts");

    for (const surface of surfaces) {
      const inRegistry =
        new RegExp(`^  ${surface}: \\{`, "m").test(productRegistry) ||
        new RegExp(`^  ${surface}: \\{`, "m").test(capabilityRegistry);
      expect(inRegistry, `superfície ${surface} fora do registry`).toBe(true);
      expect(release, `superfície ${surface} sem case no release`).toContain(
        `case "${surface}":`,
      );
    }
  });
});
