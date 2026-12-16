import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 29: trava estatica da prova de runtime do JSON-LD territorial
// (Place/BreadcrumbList/WebSite com SearchAction). A prova vive em
// tests/e2e/seo-onda29-runtime-head.spec.ts; esta trava garante que
// (1) o TerritorialSEO segue emitindo os 3 schemas com os portoes
// certos (breadcrumb so em indexavel, WebSite so na landing), (2) os
// rotulos de modulo do SSOT seguem os que a spec espera no
// breadcrumb e (3) a spec cobre as superficies declaradas reusando o
// helper e parseando o JSON-LD do DOM.
describe("SEO onda 29 — TerritorialSEO emite os 3 schemas com portoes", () => {
  const seo = readFileSync("src/core/routing/seo/TerritorialSEO.tsx", "utf8");

  it("emite Place, BreadcrumbList e WebSite como scripts ld+json", () => {
    expect(seo).toContain("'@type': 'Place'");
    expect(seo).toContain("'@type': 'BreadcrumbList'");
    expect(seo).toContain("'@type': 'WebSite'");
    expect(seo.match(/application\/ld\+json/g)).toHaveLength(3);
  });

  it("BreadcrumbList so nasce em superficie indexavel", () => {
    expect(seo).toContain("indexable && resolved");
    expect(seo).toContain("seoPolicy.robots.startsWith('index')");
  });

  it("WebSite so nasce na landing (sem modulo) e traz o SearchAction", () => {
    expect(seo).toContain("const websiteSchema = !module ? {");
    expect(seo).toContain("'@type': 'SearchAction'");
    expect(seo).toContain(
      "urlTemplate: `${baseUrl}/busca?q={search_term_string}`",
    );
    expect(seo).toContain("'query-input': 'required name=search_term_string'");
  });

  it("Place usa nome/descricao do territorio resolvido e url canonica", () => {
    expect(seo).toContain("resolved.group.name");
    expect(seo).toContain("resolved.location.name");
    expect(seo).toContain("url: `${baseUrl}${canonicalUrl}`");
    expect(seo).toContain("addressCountry: 'BR'");
  });

  it("breadcrumb nasce do builder SSOT com nomes reais", () => {
    expect(seo).toContain("buildTerritorialBreadcrumbItems(resolved, canonicalUrl, module)");
    // O rotulo do modulo e resolvido dentro do builder SSOT
    // (territorialBreadcrumb.ts), nao no TerritorialSEO — ler a fonte
    // certa, senao a trava fica stale apontando para texto ausente.
    const breadcrumb = readFileSync(
      "src/core/routing/seo/territorialBreadcrumb.ts",
      "utf8",
    );
    expect(breadcrumb).toContain("getTerritorialModuleLabel(module)");
  });

  it("geo do Place so com coordenadas finitas do metadata", () => {
    expect(seo).toContain("finiteCoordinate(resolved.location.metadata?.latitude)");
    expect(seo).toContain("finiteCoordinate(resolved.location.metadata?.longitude)");
  });
});

describe("SEO onda 29 — rotulos do breadcrumb no SSOT", () => {
  const builder = readFileSync(
    "src/core/routing/seo/buildTerritorialMetadata.ts",
    "utf8",
  );

  it("rotulos de empresas, mapa e busca seguem os da spec", () => {
    expect(builder).toContain("label: 'Empresas'");
    expect(builder).toContain("label: 'Mapa'");
    expect(builder).toContain("label: 'Busca'");
  });
});

describe("SEO onda 29 — spec de runtime cobre o JSON-LD territorial", () => {
  const spec = readFileSync(
    "tests/e2e/seo-onda29-runtime-head.spec.ts",
    "utf8",
  );

  it("spec importa o helper compartilhado e parseia o ld+json do DOM", () => {
    expect(spec).toContain('from "./seo-runtime-head-helper"');
    expect(spec).toContain('script[type="application/ld+json"]');
    expect(spec).toContain("JSON.parse(text)");
  });

  it("spec cobre hub do grupo, hub de bairro, empresas, mapa e busca", () => {
    for (const expected of [
      "hub do grupo emite Place, BreadcrumbList e WebSite com SearchAction",
      "hub de bairro emite Place com geo, BreadcrumbList e WebSite",
      "empresas no grupo emite Place e BreadcrumbList com o modulo, sem WebSite",
      "mapa no grupo emite Place e BreadcrumbList com o modulo, sem WebSite",
      "busca no grupo emite Place e BreadcrumbList com o modulo, sem WebSite",
    ]) {
      expect(spec).toContain(expected);
    }
  });

  it("spec trava os portoes: pausado sem breadcrumb/website e cidade sem JSON-LD", () => {
    expect(spec).toContain(
      "modulo pausado (gastronomia) nao emite BreadcrumbList nem WebSite",
    );
    expect(spec).toContain(
      "hub da cidade nao emite JSON-LD territorial (controle negativo)",
    );
    expect(spec).toContain("urlTemplate: `${ORIGIN}/busca?q={search_term_string}`");
  });

  it("spec declara a fixture de rollout do mapa (module_rollouts)", () => {
    expect(spec).toContain("rest/v1/module_rollouts*");
    expect(spec).toContain("mockGroupRollouts");
  });
});
