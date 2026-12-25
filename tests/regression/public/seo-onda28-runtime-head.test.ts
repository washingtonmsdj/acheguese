import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 28: trava estatica da prova de runtime da view de BUSCA dentro
// do territorio (a ultima superficie do portal sem prova de runtime).
// A prova vive em tests/e2e/seo-onda28-runtime-head.spec.ts; esta trava
// garante que (1) o rotulo do SSOT buildTerritorialMetadata segue o que
// a spec espera em runtime, (2) o slug busca segue SEM dono de modulo
// na policy (indexavel por desenho), (3) a rota territorial da busca
// segue servida pelo portal sob o TerritorialLayout e (4) a spec cobre
// a superficie (com e sem ?q=) reusando o helper.
describe("SEO onda 28 — rotulo da busca no SSOT territorial", () => {
  const builder = readFileSync(
    "src/core/routing/seo/buildTerritorialMetadata.ts",
    "utf8",
  );

  it("rotulo da busca no SSOT e 'Busca'", () => {
    expect(builder).toContain("busca: {");
    expect(builder).toContain("label: 'Busca'");
  });

  it("formato com modulo segue 'Achegue-se <Nome> | <Rotulo> em <Cidade>'", () => {
    expect(builder).toContain(
      "`${BRAND} ${group.name} | ${copy.label} em ${cityName}`",
    );
  });
});

describe("SEO onda 28 — busca sem dono de modulo na policy", () => {
  // territorialSeoPolicy: slugs sem dono em MODULE_SLUG_TO_PRODUCT_MODULE
  // (mapa, perto-de-mim, busca, ranking) sao capacidades horizontais
  // ativas e seguem PUBLIC_ROBOTS — indexaveis mesmo com os modulos de
  // produto pausados. Se um dono for declarado pro slug busca, o robots
  // muda e a prova de runtime precisa ser revista junto.
  const policy = readFileSync(
    "src/core/routing/seo/territorialSeoPolicy.ts",
    "utf8",
  );

  it("policy nao declara dono pro slug busca", () => {
    const ownerMap = policy.slice(
      policy.indexOf("MODULE_SLUG_TO_PRODUCT_MODULE"),
      policy.indexOf("};", policy.indexOf("MODULE_SLUG_TO_PRODUCT_MODULE")),
    );
    expect(ownerMap).not.toContain("APP_MODULE_SLUGS.search]");
  });

  it("policy documenta os slugs horizontais como indexaveis", () => {
    expect(policy).toContain("mapa, perto-de-mim, busca, ranking");
  });
});

describe("SEO onda 28 — rota territorial da busca serve o portal no layout", () => {
  it("rotas declaram o modulo territorial de busca com a pagina do portal", () => {
    const routes = readFileSync(
      "src/app/routes/sections/AppLayoutRoutes.tsx",
      "utf8",
    );
    expect(routes).toContain(
      "buildTerritorialModuleRoutePath(APP_MODULE_SLUGS.search)",
    );
    expect(routes).toContain("<P.TerritorialSearchPortalPage />");
  });

  it("pagina do portal e o TerritoryHomePage na view search", () => {
    const pages = readFileSync(
      "src/app/routes/territorial/ActiveTerritorialModulePages.tsx",
      "utf8",
    );
    expect(pages).toContain('<TerritoryHomePage activeView="search" />');
  });

  it("o ramo :portalView tambem resolve o slug busca pra view search", () => {
    const home = readFileSync("src/app/pages/TerritoryHomePage.tsx", "utf8");
    expect(home).toContain('if (value === MODULE_SLUGS.search) return "search";');
  });

  it("layout territorial renderiza o TerritorialSEO no ramo principal", () => {
    const layout = readFileSync(
      "src/core/routing/components/TerritorialLayout.tsx",
      "utf8",
    );
    expect(layout).toContain(
      "<TerritorialSEO resolved={resolved} baseUrl={baseUrl} />",
    );
  });

  it("busca NAO esta em moduleKeysBySlug: sem fixture de rollout na spec", () => {
    // So mapa e perto-de-mim tem chaves de rollout no layout; a
    // disponibilidade do grupo nao e consultada pra view de busca —
    // por isso a spec da onda 28 declara so a resolucao territorial,
    // diferente da onda 27.
    const pages = readFileSync(
      "src/app/routes/territorial/ActiveTerritorialModulePages.tsx",
      "utf8",
    );
    expect(pages).toContain("[MODULE_SLUGS.map]:");
    expect(pages).toContain("[MODULE_SLUGS.nearby]:");
    expect(pages).not.toContain("[MODULE_SLUGS.search]:");
  });
});

describe("SEO onda 28 — experiencia embutida nao emite head standalone", () => {
  // A BuscaPage e a pagina standalone /busca E a experiencia embutida
  // do portal. O contrato `embedded` (pre-existente, precedente das
  // ondas 24/27) suprime o <SEO> standalone — sem ele, o chunk lazy
  // montaria por ultimo e a superficie territorial declararia o
  // canonical /busca, a classe dos defeitos das ondas 24-27.
  const busca = readFileSync("src/app/pages/BuscaPage.tsx", "utf8");
  const portal = readFileSync("src/app/pages/TerritoryPortalPage.tsx", "utf8");

  it("BuscaPage aceita `embedded` e so emite o <SEO> fora do portal", () => {
    expect(busca).toContain("embedded = false");
    expect(busca).toContain("if (embedded) return content;");
    expect(busca).toContain('title="Busca"');
  });

  it("portal passa `embedded` pra experiencia de busca", () => {
    expect(portal).toContain("<TerritorySearchExperience embedded />");
  });

  it("portal nao tem Helmet proprio: o head e do TerritorialSEO do layout", () => {
    expect(portal).not.toContain('from "react-helmet-async"');
    expect(portal).not.toMatch(/^\s*<Helmet>$/m);
  });
});

describe("SEO onda 28 — spec de runtime cobre a busca no territorio", () => {
  const spec = readFileSync(
    "tests/e2e/seo-onda28-runtime-head.spec.ts",
    "utf8",
  );

  it("spec importa o helper compartilhado", () => {
    expect(spec).toContain('from "./seo-runtime-head-helper"');
  });

  it("spec cobre a busca no grupo, com e sem ?q=, com o titulo do SSOT", () => {
    for (const expected of [
      "`${GROUP_PATH}/busca`",
      '"Achegue-se Complexo do Nordeste de Amaralina | Busca em Salvador"',
      "`${SEARCH_PATH}?q=acaraje`",
    ]) {
      expect(spec).toContain(expected);
    }
  });

  it("spec NAO declara fixture de rollout (busca nao consulta disponibilidade)", () => {
    // Mira o codigo da fixture (a rota mockada), nao a palavra em prosa:
    // o cabecalho da spec menciona o endpoint pra explicar a ausencia.
    expect(spec).not.toContain("rest/v1/module_rollouts*");
    expect(spec).not.toContain("mockGroupRollouts");
  });
});
