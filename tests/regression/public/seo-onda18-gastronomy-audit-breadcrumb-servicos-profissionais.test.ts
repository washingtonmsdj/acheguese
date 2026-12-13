import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 18: (1) GastronomySeoAudit.spec tinha 2 asserts defasados das
// ondas 12/13/17 — o robots do detalhe nao e mais ternario inline
// (passa pelo moduleSeoRobots) e o noindex do checkout mora na
// superficie real, nao no wrapper. (2) Auditoria de BreadcrumbList nas
// superficies standalone de servicos/profissionais fora do
// TerritorialLayout: a vitrine de servicos emitia JSON-LD Service sem
// a trilha, e o perfil publico do profissional nao tinha Helmet
// nenhum (herdava titulo/robots da raiz) com breadcrumb so visual.
describe("SEO gastronomy audit + breadcrumb servicos/profissionais (onda 18)", () => {
  it("spec do detalhe de gastronomia trava o desenho moduleSeoRobots atual", () => {
    const spec = read(
      "src/modules/business/gastronomy/__tests__/GastronomySeoAudit.spec.ts",
    );
    expect(spec).toContain("moduleSeoRobots(");
    expect(spec).toContain("snapshot?.seo.shouldNoIndex");
    expect(spec).toContain(
      'const seoIndexable = robotsContent.startsWith("index");',
    );
    expect(spec).not.toContain('expect(source).toContain(\'? "noindex, follow"\')');
  });

  it("spec do checkout le o noindex na superficie real, nao no wrapper", () => {
    const spec = read(
      "src/modules/business/gastronomy/__tests__/GastronomySeoAudit.spec.ts",
    );
    expect(spec).toContain("GastronomyCheckoutSurface.tsx");
    expect(spec).toContain(
      'expect(checkoutSurfaceSource).toContain("noindex, nofollow")',
    );
    const surface = read(
      "src/modules/business/gastronomy/pages/GastronomyCheckoutSurface.tsx",
    );
    expect(surface).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );
  });

  it("vitrine de servicos emite BreadcrumbList atras do gate, junto do Service", () => {
    const landing = read(
      "src/modules/professionals/services/pages/ServicosLandingPage.tsx",
    );
    expect(landing).toContain(
      "moduleSeoRobots('services').startsWith('index')",
    );
    expect(landing).toContain("generateBreadcrumbSchema([");
    expect(landing).toContain(
      "url: buildPublicAbsoluteUrl(appUrls.services.list)",
    );
    expect(landing).toContain("name: 'Serviços'");
    // JSON-LD Service pre-existente segue atras do gate do registry
    expect(landing).toContain('isProductModuleEnabled("services")');
    expect(landing).toContain('"@type": "Service"');
  });

  it("perfil publico do profissional ganha Helmet, canonical e BreadcrumbList gated", () => {
    const page = read(
      "src/modules/professionals/pages/ProfissionalPublicPage.tsx",
    );
    expect(page).toContain(
      'const professionalRobots = moduleSeoRobots("services");',
    );
    expect(page).toContain(
      '<meta name="robots" content={professionalRobots} />',
    );
    expect(page).toContain(
      '<link rel="canonical" href={professionalCanonicalUrl} />',
    );
    expect(page).toContain("professionalPublicRoutes.detail({");
    expect(page).toContain(
      'professionalRobots.startsWith("index")',
    );
    expect(page).toContain("professionalBreadcrumbSchema");
    expect(page).toContain("generateBreadcrumbSchema([");
    // trilha estruturada espelha o breadcrumb visual da pagina
    expect(page).toContain('name: "Serviços"');
    expect(page).toContain(
      "name: profile.professional_name, url: professionalCanonicalUrl",
    );
  });

  it("profissional nao encontrado nasce noindex, nao o fallback da raiz", () => {
    const page = read(
      "src/modules/professionals/pages/ProfissionalPublicPage.tsx",
    );
    expect(page).toContain(
      "<title>Profissional não encontrado | Achegue-se</title>",
    );
    expect(page).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );
  });
});
