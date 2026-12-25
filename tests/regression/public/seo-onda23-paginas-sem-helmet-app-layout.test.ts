import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 23: varredura de TODAS as paginas (*Page.tsx, 175 arquivos) por
// "sem Helmet/SEO proprio E sem ancestral com gate de robots".
// Ancestrais que ja cobrem por construcao (auditados, sem toque):
// - ProtectedRoute (onda 15): conta, notificacoes, mensagens, cadastro
//   de empresa — NotificationsPage/MessagingInboxPage/EmpresasCadastro
//   nao precisam de Helmet proprio.
// - AdminLayout (onda 16): paginas admin (motoristas, identidade,
//   verificacoes, banners, locais, pontos turisticos).
// - CentralLayout + CentralAccessGuard (ondas 15/16): arvore da Central
//   (dashboard de empresa, educacao/gastronomia de gestao, hub).
// - TerritorialLayout/TerritorialSEO (policy): arvore territorial
//   (comunidade, grupos, home territorial, modulos territoriais).
// O buraco real estava no AppLayoutRoutes FORA dessas arvores: seis
// paginas publicas ativas do MVP (busca, buscar, mapa, perto-de-mim e
// as landings de estado e de pais) sem Helmet nenhum — herdavam o
// titulo/robots de fallback da raiz. E a EmailLogsPage, orfa como a
// pagina da onda 22 (nenhuma rota a referencia), privada por natureza.
describe("SEO onda 23 — paginas publicas do AppLayout sem Helmet e orfa privada", () => {
  it("landing de estado tem SEO proprio com o nome real e canonical da rota", () => {
    const source = read("src/core/routing/components/StateLandingPage.tsx");
    expect(source).toContain(
      "import { SEO } from '@/shared/components/seo/SEO';",
    );
    expect(source).toContain(
      "title={stateData?.full_name || stateData?.name || stateCode}",
    );
    expect(source).toContain("url={state ? `/${state}` : undefined}");
  });

  it("landing de estado: nao-encontrado proprio e noindex; componente injetado intocado", () => {
    const source = read("src/core/routing/components/StateLandingPage.tsx");
    expect(source).toContain('<SEO title="Estado não encontrado" noIndex />');
    const notFoundBranch = source.slice(
      source.indexOf("if (notFound)"),
      source.indexOf("const stateCode"),
    );
    const injected = notFoundBranch.indexOf("<NotFoundComponent />");
    const ownSeo = notFoundBranch.indexOf("Estado não encontrado");
    expect(injected).toBeGreaterThan(-1);
    expect(ownSeo).toBeGreaterThan(injected);
  });

  it("landing do pais tem SEO com canonical /br nos retornos de loading e principal", () => {
    const source = read("src/core/routing/components/CountryLandingPage.tsx");
    expect(source).toContain(
      "import { SEO } from '@/shared/components/seo/SEO';",
    );
    const usages = source.split("<SEO").length - 1;
    expect(usages).toBe(2);
    expect(source).toContain('url="/br"');
    expect(source).toContain("title={countryData?.name || 'Brasil'}");
  });

  it("BuscaPage emite SEO so fora do portal territorial (embedded nao duplica)", () => {
    const source = read("src/app/pages/BuscaPage.tsx");
    expect(source).toContain("if (embedded) return content;");
    expect(source).toContain('title="Busca"');
    expect(source).toContain(
      "url={buildAppModulePath(APP_MODULE_SLUGS.search)}",
    );
  });

  it("BuscarPage emite SEO com canonical do caminho real, sem a query", () => {
    const source = read("src/app/pages/BuscarPage.tsx");
    expect(source).toContain('title="Procurar no bairro"');
    expect(source).toContain("url={location.pathname}");
    expect(source).not.toContain("url={location.pathname + location.search}");
  });

  it("MapaPage emite SEO nos retornos de loading e principal, canonical do mapa", () => {
    const source = read("src/app/pages/MapaPage.tsx");
    const usages = source.split("<SEO").length - 1;
    expect(usages).toBe(2);
    expect(source).toContain("url={buildAppModulePath(APP_MODULE_SLUGS.map)}");
  });

  it("NearbyPage (app) emite SEO com canonical de perto-de-mim", () => {
    const source = read("src/app/pages/NearbyPage.tsx");
    expect(source).toContain('title="Perto de mim"');
    expect(source).toContain(
      "url={buildAppModulePath(APP_MODULE_SLUGS.nearby)}",
    );
  });

  it("EmailLogsPage orfa usa o noindex operacional fixo, sem gate nem canonical", () => {
    const source = read("src/app/pages/EmailLogsPage.tsx");
    expect(source).toContain(
      'import { OperationalSeo } from "@/shared/components/seo/OperationalSeo";',
    );
    const usages = source.split("<OperationalSeo").length - 1;
    expect(usages).toBe(1);
    expect(source).toContain('<OperationalSeo title="Registros de e-mail" />');
    expect(source).not.toContain("moduleSeoRobots");
    expect(source).not.toContain('rel="canonical"');
  });

  it("nenhuma das paginas publicas corrigidas usa noindex (sao superficies indexaveis)", () => {
    for (const file of [
      "src/core/routing/components/CountryLandingPage.tsx",
      "src/app/pages/BuscaPage.tsx",
      "src/app/pages/BuscarPage.tsx",
      "src/app/pages/MapaPage.tsx",
      "src/app/pages/NearbyPage.tsx",
    ]) {
      expect(read(file)).not.toContain("noIndex");
    }
  });
});
