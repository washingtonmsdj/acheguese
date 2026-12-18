import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 17: (1) GastronomyDetailSeo emitia Restaurant/Menu/BreadcrumbList
// sem gate — modulo pausado (robots noindex) saia com JSON-LD completo,
// divergindo das demais entidades (ondas 11/16). (2) As listas e o
// detalhe premium de gastronomia nao tinham BreadcrumbList; a lista de
// eventos tinha breadcrumb visual sem o estruturado; a lista de vagas
// nao tinha nem o gate de robots que o detalhe ganhou na onda 11.
// (3) Rotas orfas: VagasListingPage (legada, nao roteada) foi removida
// na onda 288B (a lista canonica e a VagasPublicPage) e /admin/* sem
// catch-all (painel vazio em vez de 404; Central ja tinha).
describe("SEO breadcrumb gastronomia/listas + rotas orfas (onda 17)", () => {
  it("GastronomyDetailSeo so emite JSON-LD com robots indexavel", () => {
    const seo = read(
      "src/modules/business/gastronomy/pages/GastronomyDetailSeo.tsx",
    );
    expect(seo).toContain(
      'const seoIndexable = robotsContent.startsWith("index");',
    );
    expect(seo).toContain("{seoIndexable ? (");
    expect(seo).toContain("{seoIndexable && menuSchema ? (");
    // Breadcrumb com acento, padrao das demais trilhas
    expect(seo).toContain('name: "Início"');
    expect(seo).not.toContain('name: "Inicio"');
  });

  it("detalhe premium de gastronomia emite BreadcrumbList atras do gate", () => {
    const premium = read(
      "src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx",
    );
    expect(premium).toMatch(
      /const gastronomyRobots = moduleSeoRobots\(\s*'gastronomy'/,
    );
    expect(premium).toContain(
      '<meta name="robots" content={gastronomyRobots} />',
    );
    expect(premium).toContain(
      "gastronomyRobots.startsWith('index')",
    );
    expect(premium).toContain("generateBreadcrumbSchema([");
    expect(premium).toContain("premiumBreadcrumbSchema");
    // canonical segue do layout territorial (trava da onda 12)
    expect(premium).not.toContain('rel="canonical"');
  });

  it("landing de gastronomia emite BreadcrumbList atras do gate, sem canonical", () => {
    const landing = read(
      "src/modules/business/gastronomy/pages/GastronomyLandingPage.tsx",
    );
    expect(landing).toContain(
      "moduleSeoRobots('gastronomy').startsWith('index')",
    );
    expect(landing).toContain("generateBreadcrumbSchema([");
    expect(landing).not.toContain('rel="canonical"');
  });

  it("lista de eventos emite BreadcrumbList junto do breadcrumb visual", () => {
    const list = read(
      "src/modules/community-events/pages/EventsListPage.tsx",
    );
    expect(list).toContain(
      "moduleSeoRobots('events').startsWith('index')",
    );
    expect(list).toContain("generateBreadcrumbSchema([");
    expect(list).toContain(
      "url: buildPublicAbsoluteUrl(eventUrls.events)",
    );
  });

  it("lista de vagas ganha o gate de robots e o BreadcrumbList no layout", () => {
    const layout = read(
      "src/modules/classifieds/jobs/pages/VagasPublicLayout.tsx",
    );
    expect(layout).toContain(
      'const jobsRobots = moduleSeoRobots("jobs");',
    );
    expect(layout).toContain("robots={jobsRobots}");
    expect(layout).toContain(
      'jobsRobots.startsWith("index") && pageUrl',
    );
    expect(layout).toContain("structuredData={breadcrumbSchema}");
  });

  it("VagasListingPage legada nao existe mais (removida na onda 288B)", () => {
    expect(
      existsSync("src/modules/classifieds/jobs/pages/VagasListingPage.tsx"),
    ).toBe(false);
    expect(
      existsSync("src/modules/classifieds/jobs/pages/VagasPublicPage.tsx"),
    ).toBe(true);
  });

  it("AdminRoutes tem catch-all NotFound sob o layout, igual a Central", () => {
    const admin = read("src/app/routes/sections/AdminRoutes.tsx");
    expect(admin).toContain(
      '<Route path="*" element={<P.NotFound />} />',
    );
    const lazy = read("src/app/routes/adminLazyImports.ts");
    expect(lazy).toContain(
      'export const NotFound = lazy(() => import("@/app/pages/NotFound"));',
    );
    const central = read("src/app/routes/sections/CentralRoutes.tsx");
    expect(central).toContain(
      '<Route path="*" element={<P.NotFound />} />',
    );
  });
});
