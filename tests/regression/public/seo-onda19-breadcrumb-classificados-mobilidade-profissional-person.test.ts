import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 19: (1) a lista de classificados e a landing de mobilidade
// nao emitiam SEO nenhum — herdavam titulo/robots/canonical do
// fallback da raiz e nao tinham BreadcrumbList (detalhe/vendedor de
// classificados ganharam nas ondas 9/10/16; listas irmaos nas ondas
// 16/17). (2) O perfil publico do profissional tinha BreadcrumbList
// (onda 18) mas nenhum schema de entidade Person/ProfilePage — o
// vendedor de classificados ganhou o dele na onda 10.
describe("SEO breadcrumb classificados/mobilidade + Person profissional (onda 19)", () => {
  it("lista de classificados emite SEO com gate do modulo e canonical real", () => {
    const page = read("src/modules/classifieds/pages/ClassificadosPage.tsx");
    expect(page).toContain(
      'const classifiedsRobots = moduleSeoRobots("classifieds");',
    );
    expect(page).toContain("robots={classifiedsRobots}");
    expect(page).toContain("url={classifiedUrls.list}");
    expect(page).toContain("useClassifiedUrls(resolved)");
    expect(page).toContain("title={`Classificados em ${territoryName}`}");
  });

  it("BreadcrumbList da lista de classificados so sai com o modulo indexavel", () => {
    const page = read("src/modules/classifieds/pages/ClassificadosPage.tsx");
    expect(page).toContain(
      'classifiedsRobots.startsWith("index")',
    );
    expect(page).toContain("generateBreadcrumbSchema([");
    expect(page).toContain('name: "Classificados"');
    expect(page).toContain(
      "url: buildPublicAbsoluteUrl(classifiedUrls.list)",
    );
    expect(page).toContain("structuredData={classifiedsBreadcrumbSchema}");
  });

  it("landing de mobilidade emite SEO com gate do modulo e canonical real", () => {
    const page = read("src/modules/mobility/pages/MobilidadeLandingPage.tsx");
    expect(page).toContain(
      'const mobilityRobots = moduleSeoRobots("mobility");',
    );
    expect(page).toContain("robots={mobilityRobots}");
    expect(page).toContain("url={mobilityUrls.home}");
    expect(page).toContain("title={`Mobilidade em ${territoryName}`}");
  });

  it("BreadcrumbList da mobilidade so sai com o modulo indexavel", () => {
    const page = read("src/modules/mobility/pages/MobilidadeLandingPage.tsx");
    expect(page).toContain('mobilityRobots.startsWith("index")');
    expect(page).toContain("generateBreadcrumbSchema([");
    expect(page).toContain('name: "Mobilidade"');
    expect(page).toContain(
      "url: buildPublicAbsoluteUrl(mobilityUrls.home)",
    );
    expect(page).toContain("structuredData={mobilityBreadcrumbSchema}");
  });

  it("perfil do profissional emite ProfilePage/Person so com campos reais", () => {
    const page = read(
      "src/modules/professionals/pages/ProfissionalPublicPage.tsx",
    );
    expect(page).toContain("professionalProfileSchema");
    expect(page).toContain('"@type": "ProfilePage"');
    expect(page).toContain('"@type": "Person"');
    expect(page).toContain("name: profile.professional_name");
    expect(page).toContain("url: professionalCanonicalUrl");
    // oficio vem da subcategoria/categoria reais do perfil
    expect(page).toContain(
      "profile.service_subcategory ?? profile.service_category",
    );
    expect(page).toContain("jobTitle: professionalJobTitle");
    // foto real (avatar ou logo) e endereco so com cidade/UF reais
    expect(page).toContain("profile.avatar_url ?? profile.logo_url");
    expect(page).toContain('"@type": "PostalAddress"');
    expect(page).toContain("addressLocality: profile.city");
    expect(page).toContain("addressRegion: profile.state");
  });

  it("Person do profissional nao inventa avaliacao e segue o gate de index", () => {
    const page = read(
      "src/modules/professionals/pages/ProfissionalPublicPage.tsx",
    );
    // a pagina nao expoe avaliacao agregada real: nada de rating fake
    expect(page).not.toContain("aggregateRating");
    // ProfilePage sai no mesmo bloco gated do BreadcrumbList
    expect(page).toContain(
      'professionalRobots.startsWith("index")',
    );
    expect(page).toContain("JSON.stringify(professionalProfileSchema)");
  });
});
